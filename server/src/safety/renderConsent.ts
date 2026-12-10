import fs from "fs";
import path from "path";
import crypto from "crypto";
import { z } from "zod";
import { getAeBridgeHome } from "../utils/paths.js";

export type RenderConsentMode = "required" | "previews-allowed" | "off";
export type RenderTier = "output" | "preview" | "none";
export type ApprovalStatus = "pending" | "approved" | "denied" | "expired" | "consumed";

export interface RenderClassification {
  tier: RenderTier;
  reason: string;
  summary: string;
  compName?: string;
  outputPath?: string;
  preset?: string;
  frames?: string;
}

export interface PendingRenderApproval {
  approvalId: string;
  tool: string;
  tier: RenderTier;
  status: ApprovalStatus;
  summary: string;
  compName?: string;
  outputPath?: string;
  preset?: string;
  frames?: string;
  createdAt: string;
  expiresAt: string;
  decidedAt?: string;
  decidedBy?: string;
  consumedAt?: string;
}

export type RenderConsentDecision =
  | {
      allowed: true;
      tier: RenderTier;
      mode: RenderConsentMode;
      approvedBy: "bypass_off" | "previews_allowed" | "agent_confirm" | "panel_user" | "not_rendering";
      approvalId?: string;
    }
  | {
      allowed: false;
      kind: "consent_required";
      tier: RenderTier;
      mode: RenderConsentMode;
      error: string;
    }
  | {
      allowed: false;
      kind: "awaiting_user_approval";
      tier: RenderTier;
      mode: RenderConsentMode;
      approval: PendingRenderApproval;
      message: string;
    };

export interface RenderConsentCheckContext {
  panelApprovalConnected?: boolean;
  env?: NodeJS.ProcessEnv;
}

export const APPROVAL_TTL_MS = 10 * 60 * 1000; // 10 minutes

/** Unconditional Tier A tools (output renders / exports / Blender renders). */
export const TIER_A_RENDER_TOOLS: ReadonlySet<string> = new Set([
  "ae_render",
  "ae_batch_render",
  "ae_render_job_start",
  "ae_export_frame",
  "ae_export_gif",
  "ae_export_mogrt",
  "ae_render_mogrt",
  "ae_preview_motion",
  "blender_render",
  "blender_3d_title",
  "blender_logo_reveal",
  "blender_product_shot",
  "blender_physics_shot",
  // JSX / internal handler aliases
  "renderComp",
  "batchRender",
  "exportFrame",
  "exportGif",
  "exportMogrt"
]);

/** Conditional Tier A tools (only render when specific flags/actions are set). */
export const CONDITIONAL_TIER_A_TOOLS: ReadonlySet<string> = new Set([
  "ae_manage_render_queue",
  "manageRenderQueue",
  "ae_generate_versions",
  "ae_batch_csv_replace"
]);

/** Unconditional Tier B tools (preview / vision frame captures). */
export const TIER_B_PREVIEW_TOOLS: ReadonlySet<string> = new Set([
  "ae_preview_frame",
  "ae_preview_layer_isolated",
  "ae_measure_comp",
  "ae_contact_sheet",
  "ae_compare_frames",
  "ae_auto_expose_3d",
  "ae_preview_clip",
  "blender_preview",
  // JSX / internal handler aliases
  "captureFrame",
  "captureLayerIsolated",
  "ae_sample_asset_frames"
]);

/** Conditional Tier B tools (capture frames depending on parameters). */
export const CONDITIONAL_TIER_B_TOOLS: ReadonlySet<string> = new Set([
  "ae_measure_frame",
  "ae_qa_check",
  "ae_analyze_assets"
]);

/** Raw script & batch entry points scanned for hidden render calls. */
export const HIDDEN_PATH_TOOLS: ReadonlySet<string> = new Set([
  "ae_execute_extendscript",
  "executeScript",
  "ae_eval_script",
  "ae_batch",
  "batch"
]);

/** All tools whose schema should accept `confirm` (and `approvalId` where Tier A applies). */
export function isPotentiallyRenderGatedTool(toolName: string): boolean {
  return (
    TIER_A_RENDER_TOOLS.has(toolName) ||
    CONDITIONAL_TIER_A_TOOLS.has(toolName) ||
    TIER_B_PREVIEW_TOOLS.has(toolName) ||
    CONDITIONAL_TIER_B_TOOLS.has(toolName) ||
    HIDDEN_PATH_TOOLS.has(toolName)
  );
}

export function canTriggerTierA(toolName: string): boolean {
  return (
    TIER_A_RENDER_TOOLS.has(toolName) ||
    CONDITIONAL_TIER_A_TOOLS.has(toolName) ||
    HIDDEN_PATH_TOOLS.has(toolName)
  );
}

/**
 * Resolves the active render consent mode from AE_BRIDGE_RENDER_CONSENT.
 * Defaults strictly to "required" whenever unset or unrecognized.
 */
export function resolveRenderConsentMode(env: NodeJS.ProcessEnv = process.env): RenderConsentMode {
  const raw = (env.AE_BRIDGE_RENDER_CONSENT || "").trim().toLowerCase();
  if (raw === "off" || raw === "disabled" || raw === "false" || raw === "0") {
    return "off";
  }
  if (raw === "previews-allowed" || raw === "previews_allowed" || raw === "outputs-only") {
    return "previews-allowed";
  }
  return "required";
}

/**
 * Determines whether Tier A full renders require a human click in the AE Bridge panel.
 *  - AE_BRIDGE_PANEL_RENDER_APPROVAL="true" / "1" => always required for Tier A
 *  - AE_BRIDGE_PANEL_RENDER_APPROVAL="false" / "0" => disabled (uses confirm: true)
 *  - Unset => active automatically whenever a v2.2 CEP panel with "renderApproval" is connected
 */
export function isPanelApprovalRequired(ctx?: RenderConsentCheckContext): boolean {
  const env = ctx?.env ?? process.env;
  const raw = (env.AE_BRIDGE_PANEL_RENDER_APPROVAL || "").trim().toLowerCase();
  if (raw === "true" || raw === "1" || raw === "required") {
    return true;
  }
  if (raw === "false" || raw === "0" || raw === "off") {
    return false;
  }
  return Boolean(ctx?.panelApprovalConnected);
}

const SCRIPT_TIER_A_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: "renderQueue.render", regex: /renderQueue\s*(?:\.\s*render\b|\[\s*['"]render['"]\s*\])/i },
  { name: "queueInAME", regex: /\bqueueInAME\s*\(/i },
  { name: "aerender", regex: /\baerender(?:\.exe)?\b/i },
  { name: "exportAsMotionGraphicsTemplate", regex: /\bexportAsMotionGraphicsTemplate\s*\(/i }
];

const SCRIPT_TIER_B_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: "saveFrameToPng", regex: /\bsaveFrameToPng\s*\(/i }
];

/**
 * Scans raw ExtendScript source for hidden render/capture invocations.
 */
export function detectHiddenRenderInScript(code: string): {
  tier: RenderTier;
  matches: string[];
} {
  if (!code || typeof code !== "string") {
    return { tier: "none", matches: [] };
  }
  // Strip block and line comments so harmless comments don't cause false positives,
  // while keeping string literals intact (so bracket notation like ["render"] is caught).
  const stripped = code
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1 ");

  const tierAMatches: string[] = [];
  for (const p of SCRIPT_TIER_A_PATTERNS) {
    if (p.regex.test(stripped)) {
      tierAMatches.push(p.name);
    }
  }
  if (tierAMatches.length > 0) {
    return { tier: "output", matches: tierAMatches };
  }

  const tierBMatches: string[] = [];
  for (const p of SCRIPT_TIER_B_PATTERNS) {
    if (p.regex.test(stripped)) {
      tierBMatches.push(p.name);
    }
  }
  if (tierBMatches.length > 0) {
    return { tier: "preview", matches: tierBMatches };
  }

  return { tier: "none", matches: [] };
}

function extractCompLabel(args: Record<string, any> | undefined): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  if (typeof args.compName === "string" && args.compName.trim()) return args.compName.trim();
  if (args.compRef && typeof args.compRef === "object") {
    if (typeof args.compRef.compName === "string" && args.compRef.compName.trim()) {
      return args.compRef.compName.trim();
    }
    if (args.compRef.compId !== undefined) {
      return `compId:${args.compRef.compId}`;
    }
  }
  return undefined;
}

function extractOutputPath(args: Record<string, any> | undefined): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  for (const key of ["outputPath", "outputDir", "fileName", "path"]) {
    if (typeof args[key] === "string" && args[key].trim()) {
      return args[key].trim();
    }
  }
  return undefined;
}

function extractPreset(args: Record<string, any> | undefined): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  if (typeof args.preset === "string" && args.preset.trim()) return args.preset.trim();
  if (typeof args.outputTemplate === "string" && args.outputTemplate.trim()) return args.outputTemplate.trim();
  if (args.render && typeof args.render.preset === "string") return args.render.preset;
  if (typeof args.format === "string") return args.format;
  return undefined;
}

function extractFrames(args: Record<string, any> | undefined): string | undefined {
  if (!args || typeof args !== "object") return undefined;
  if (args.startFrame !== undefined || args.endFrame !== undefined) {
    return `${args.startFrame ?? 0}..${args.endFrame ?? "end"}`;
  }
  if (args.time !== undefined) {
    return `t=${args.time}s`;
  }
  if (args.frameCount !== undefined) {
    return `${args.frameCount} frames`;
  }
  return undefined;
}

/**
 * Classifies any MCP tool call, batch payload, or raw ExtendScript into Tier A ("output"),
 * Tier B ("preview"), or "none".
 */
export function classifyRenderCall(
  toolName: string,
  args: Record<string, any> = {}
): RenderClassification {
  const compName = extractCompLabel(args);
  const outputPath = extractOutputPath(args);
  const preset = extractPreset(args);
  const frames = extractFrames(args);

  // 1. Raw ExtendScript scan
  if (
    toolName === "ae_execute_extendscript" ||
    toolName === "executeScript" ||
    toolName === "ae_eval_script"
  ) {
    const code = typeof args.code === "string" ? args.code : typeof args.script === "string" ? args.script : "";
    const detected = detectHiddenRenderInScript(code);
    if (detected.tier !== "none") {
      return {
        tier: detected.tier,
        reason: `Raw ExtendScript contains ${detected.matches.join(", ")}`,
        summary: `${toolName} (${detected.matches.join(", ")})`,
        compName,
        outputPath,
        preset,
        frames
      };
    }
    return { tier: "none", reason: "No render call in script", summary: toolName };
  }

  // 2. Batch recursive scan
  if (toolName === "ae_batch" || toolName === "batch") {
    const calls = Array.isArray(args.calls) ? args.calls : [];
    let highest: RenderClassification = { tier: "none", reason: "No render call in batch", summary: toolName };
    for (const item of calls) {
      if (!item || typeof item !== "object") continue;
      const subTool = String(item.tool || item.method || "");
      const subArgs = (item.args || item.params || {}) as Record<string, any>;
      const subClass = classifyRenderCall(subTool, subArgs);
      if (subClass.tier === "output") {
        return {
          ...subClass,
          reason: `Batch contains Tier A render call '${subTool}': ${subClass.reason}`,
          summary: `ae_batch -> ${subClass.summary}`
        };
      }
      if (subClass.tier === "preview" && highest.tier === "none") {
        highest = {
          ...subClass,
          reason: `Batch contains Tier B preview capture '${subTool}': ${subClass.reason}`,
          summary: `ae_batch -> ${subClass.summary}`
        };
      }
    }
    return highest;
  }

  // 3. Unconditional Tier A
  if (TIER_A_RENDER_TOOLS.has(toolName)) {
    return {
      tier: "output",
      reason: `Tool '${toolName}' performs a full output render or export`,
      summary: `${toolName}${compName ? ` [${compName}]` : ""}${preset ? ` (${preset})` : ""}`,
      compName,
      outputPath,
      preset,
      frames
    };
  }

  // 4. Conditional Tier A
  if (toolName === "ae_manage_render_queue" || toolName === "manageRenderQueue") {
    const action = String(args.action || "");
    if (action === "render") {
      return {
        tier: "output",
        reason: "ae_manage_render_queue action='render' starts rendering the queue",
        summary: "ae_manage_render_queue (action=render)",
        compName,
        outputPath
      };
    }
    if (action === "queueInAME" && args.renderImmediately === true) {
      return {
        tier: "output",
        reason: "ae_manage_render_queue action='queueInAME' with renderImmediately=true starts rendering in AME",
        summary: "ae_manage_render_queue (queueInAME renderImmediately=true)",
        compName,
        outputPath
      };
    }
    return { tier: "none", reason: "Non-rendering queue management action", summary: toolName };
  }

  if (toolName === "ae_generate_versions" || toolName === "ae_batch_csv_replace") {
    if (args.render && typeof args.render === "object" && args.render.preset) {
      return {
        tier: "output",
        reason: `${toolName} with render.preset='${args.render.preset}' queues output renders`,
        summary: `${toolName} (render=${args.render.preset})`,
        compName,
        outputPath,
        preset: String(args.render.preset)
      };
    }
    return { tier: "none", reason: "Versioning without render option", summary: toolName };
  }

  // 5. Unconditional Tier B
  if (TIER_B_PREVIEW_TOOLS.has(toolName)) {
    return {
      tier: "preview",
      reason: `Tool '${toolName}' captures preview frame(s)`,
      summary: `${toolName}${compName ? ` [${compName}]` : ""}${frames ? ` (${frames})` : ""}`,
      compName,
      outputPath,
      preset,
      frames
    };
  }

  // 6. Conditional Tier B
  if (toolName === "ae_measure_frame") {
    if (typeof args.imagePath === "string" && args.imagePath.trim().length > 0) {
      return { tier: "none", reason: "Analyzing existing imagePath on disk (no AE frame capture)", summary: toolName };
    }
    return {
      tier: "preview",
      reason: "ae_measure_frame captures a frame from After Effects when imagePath is omitted",
      summary: `ae_measure_frame${compName ? ` [${compName}]` : ""}${frames ? ` (${frames})` : ""}`,
      compName,
      frames
    };
  }

  if (toolName === "ae_qa_check") {
    if (args.includePreview === true) {
      return {
        tier: "preview",
        reason: "ae_qa_check with includePreview=true captures a preview frame",
        summary: `ae_qa_check (includePreview=true)${compName ? ` [${compName}]` : ""}`,
        compName,
        frames
      };
    }
    return { tier: "none", reason: "DOM-only QA check without preview capture", summary: toolName };
  }

  if (toolName === "ae_analyze_assets") {
    if (args.includeThumbnails === false) {
      return { tier: "none", reason: "Asset metadata analysis without thumbnail capture", summary: toolName };
    }
    return {
      tier: "preview",
      reason: "ae_analyze_assets captures thumbnail frames unless includeThumbnails=false",
      summary: "ae_analyze_assets (thumbnails)",
      compName
    };
  }

  return { tier: "none", reason: "Not a render or capture tool", summary: toolName };
}

// ---------------------------------------------------------------------------
// Consent Audit Log (~/.ae-bridge/render_consent.log)
// ---------------------------------------------------------------------------

export function getRenderConsentLogPath(): string {
  return path.join(getAeBridgeHome(), "render_consent.log");
}

export function appendRenderConsentLog(entry: {
  decision: "approved" | "denied" | "executed" | "requested" | "blocked";
  tier: RenderTier;
  tool: string;
  comp?: string;
  outputPath?: string;
  preset?: string;
  approvedBy: string;
  approvalId?: string;
  mode: RenderConsentMode;
  reason?: string;
}): void {
  try {
    const logPath = getRenderConsentLogPath();
    const record = {
      timestamp: new Date().toISOString(),
      ...entry
    };
    fs.appendFileSync(logPath, JSON.stringify(record) + "\n", "utf-8");
  } catch {
    // Non-fatal: never crash tool execution on audit log IO errors
  }
}

// ---------------------------------------------------------------------------
// Pending Panel Approval Store (10-minute TTL, persisted + live event hooks)
// ---------------------------------------------------------------------------

const approvals = new Map<string, PendingRenderApproval>();
type ApprovalEventListener = (event: "requested" | "decided" | "consumed", approval: PendingRenderApproval) => void;
const approvalListeners = new Set<ApprovalEventListener>();

export function onRenderApprovalEvent(listener: ApprovalEventListener): () => void {
  approvalListeners.add(listener);
  return () => approvalListeners.delete(listener);
}

function notifyApprovalListeners(
  event: "requested" | "decided" | "consumed",
  approval: PendingRenderApproval
): void {
  for (const fn of approvalListeners) {
    try {
      fn(event, approval);
    } catch {
      // Ignore listener errors
    }
  }
}

function getPendingApprovalsFilePath(): string {
  return path.join(getAeBridgeHome(), "pending_approvals.json");
}

function persistApprovals(): void {
  try {
    const filePath = getPendingApprovalsFilePath();
    const list = Array.from(approvals.values()).slice(-50);
    fs.writeFileSync(filePath, JSON.stringify(list, null, 2), "utf-8");
  } catch {
    // Non-fatal
  }
}

function expireStaleApprovals(nowMs = Date.now()): void {
  let changed = false;
  for (const req of approvals.values()) {
    if (req.status === "pending" && nowMs > Date.parse(req.expiresAt)) {
      req.status = "expired";
      changed = true;
    }
  }
  if (changed) {
    persistApprovals();
  }
}

export function createPendingApproval(
  tool: string,
  classification: RenderClassification,
  nowMs = Date.now()
): PendingRenderApproval {
  expireStaleApprovals(nowMs);
  const approvalId = `apr_${nowMs}_${crypto.randomBytes(4).toString("hex")}`;
  const approval: PendingRenderApproval = {
    approvalId,
    tool,
    tier: classification.tier,
    status: "pending",
    summary: classification.summary,
    compName: classification.compName,
    outputPath: classification.outputPath,
    preset: classification.preset,
    frames: classification.frames,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + APPROVAL_TTL_MS).toISOString()
  };
  approvals.set(approvalId, approval);
  persistApprovals();
  appendRenderConsentLog({
    decision: "requested",
    tier: classification.tier,
    tool,
    comp: classification.compName,
    outputPath: classification.outputPath,
    preset: classification.preset,
    approvedBy: "awaiting_panel_user",
    approvalId,
    mode: resolveRenderConsentMode(),
    reason: classification.reason
  });
  notifyApprovalListeners("requested", approval);
  return { ...approval };
}

export function getPendingApproval(approvalId: string): PendingRenderApproval | null {
  expireStaleApprovals();
  const entry = approvals.get(approvalId);
  return entry ? { ...entry } : null;
}

export function listPendingApprovals(): PendingRenderApproval[] {
  expireStaleApprovals();
  return Array.from(approvals.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((a) => ({ ...a }));
}

export function decidePendingApproval(
  approvalId: string,
  decision: "approved" | "denied",
  decidedBy = "panel_user"
): PendingRenderApproval {
  expireStaleApprovals();
  const entry = approvals.get(approvalId);
  if (!entry) {
    throw new Error(`Render approval '${approvalId}' not found.`);
  }
  if (entry.status === "expired") {
    throw new Error(`Render approval '${approvalId}' has expired (10-minute limit).`);
  }
  if (entry.status !== "pending") {
    throw new Error(`Render approval '${approvalId}' is already '${entry.status}'.`);
  }

  entry.status = decision;
  entry.decidedAt = new Date().toISOString();
  entry.decidedBy = decidedBy;
  persistApprovals();
  appendRenderConsentLog({
    decision,
    tier: entry.tier,
    tool: entry.tool,
    comp: entry.compName,
    outputPath: entry.outputPath,
    preset: entry.preset,
    approvedBy: decidedBy,
    approvalId,
    mode: resolveRenderConsentMode()
  });
  notifyApprovalListeners("decided", entry);
  return { ...entry };
}

export function consumeApprovedRequest(
  approvalId: string,
  expectedTool: string
): { ok: true; approval: PendingRenderApproval } | { ok: false; error: string } {
  expireStaleApprovals();
  const entry = approvals.get(approvalId);
  if (!entry) {
    return { ok: false, error: `Unknown approvalId '${approvalId}'. Request a new approval.` };
  }
  if (entry.tool !== expectedTool) {
    return {
      ok: false,
      error: `approvalId '${approvalId}' was granted for '${entry.tool}', not '${expectedTool}'.`
    };
  }
  if (entry.status === "expired") {
    return { ok: false, error: `approvalId '${approvalId}' expired after 10 minutes. Request a new approval.` };
  }
  if (entry.status === "denied") {
    return { ok: false, error: `Render request '${approvalId}' was explicitly denied by the user.` };
  }
  if (entry.status === "consumed") {
    return { ok: false, error: `approvalId '${approvalId}' was already used. Each render requires fresh consent.` };
  }
  if (entry.status !== "approved") {
    return {
      ok: false,
      error: `approvalId '${approvalId}' is still '${entry.status}'. Wait for the user to click Approve in the AE Bridge panel.`
    };
  }

  entry.status = "consumed";
  entry.consumedAt = new Date().toISOString();
  persistApprovals();
  appendRenderConsentLog({
    decision: "executed",
    tier: entry.tier,
    tool: entry.tool,
    comp: entry.compName,
    outputPath: entry.outputPath,
    preset: entry.preset,
    approvedBy: entry.decidedBy || "panel_user",
    approvalId,
    mode: resolveRenderConsentMode()
  });
  notifyApprovalListeners("consumed", entry);
  return { ok: true, approval: { ...entry } };
}

/** Test utility to clear in-memory approval store cleanly between unit tests. */
export function clearPendingApprovalsForTests(): void {
  approvals.clear();
}

// ---------------------------------------------------------------------------
// Central Gate Evaluation
// ---------------------------------------------------------------------------

export function checkRenderConsent(
  toolName: string,
  args: Record<string, any> = {},
  ctx?: RenderConsentCheckContext
): RenderConsentDecision {
  const env = ctx?.env ?? process.env;
  const mode = resolveRenderConsentMode(env);
  const classification = classifyRenderCall(toolName, args);

  if (classification.tier === "none") {
    return { allowed: true, tier: "none", mode, approvedBy: "not_rendering" };
  }

  if (mode === "off") {
    return { allowed: true, tier: classification.tier, mode, approvedBy: "bypass_off" };
  }

  // Tier B previews allowed when mode === "previews-allowed"
  if (classification.tier === "preview" && mode === "previews-allowed") {
    return { allowed: true, tier: "preview", mode, approvedBy: "previews_allowed" };
  }

  const confirmed = args?.confirm === true;
  const providedApprovalId =
    typeof args?.approvalId === "string" && args.approvalId.trim().length > 0
      ? args.approvalId.trim()
      : undefined;

  // Step 1: Must have explicit confirm: true from agent after asking the user
  if (!confirmed) {
    const tierLabel = classification.tier === "output" ? "Output rendering" : "Preview frame capture";
    appendRenderConsentLog({
      decision: "blocked",
      tier: classification.tier,
      tool: toolName,
      comp: classification.compName,
      outputPath: classification.outputPath,
      preset: classification.preset,
      approvedBy: "none",
      mode,
      reason: classification.reason
    });
    return {
      allowed: false,
      kind: "consent_required",
      tier: classification.tier,
      mode,
      error:
        `RENDER_CONSENT_REQUIRED: ${tierLabel} via '${toolName}' (${classification.reason}) requires the user's explicit approval. ` +
        `Ask the user for consent, then retry with confirm: true.`
    };
  }

  // Step 2: For Tier A output renders, enforce CEP Panel human click approval when active
  if (classification.tier === "output" && isPanelApprovalRequired(ctx)) {
    if (providedApprovalId) {
      const consumed = consumeApprovedRequest(providedApprovalId, toolName);
      if (consumed.ok) {
        return {
          allowed: true,
          tier: "output",
          mode,
          approvedBy: "panel_user",
          approvalId: providedApprovalId
        };
      }
      return {
        allowed: false,
        kind: "consent_required",
        tier: "output",
        mode,
        error: `RENDER_APPROVAL_INVALID: ${consumed.error}`
      };
    }

    const pending = createPendingApproval(toolName, classification);
    return {
      allowed: false,
      kind: "awaiting_user_approval",
      tier: "output",
      mode,
      approval: pending,
      message:
        `Pending user approval in the AE Bridge panel (approvalId: '${pending.approvalId}'). ` +
        `Ask the user to click 'Approve Render' in After Effects, check status via ae_render_job_status(jobId='${pending.approvalId}'), ` +
        `then retry '${toolName}' with confirm: true and approvalId: '${pending.approvalId}'.`
    };
  }

  // Step 3: Approved via confirm: true (Tier B preview or Tier A when panel approval is disabled)
  appendRenderConsentLog({
    decision: "executed",
    tier: classification.tier,
    tool: toolName,
    comp: classification.compName,
    outputPath: classification.outputPath,
    preset: classification.preset,
    approvedBy: "agent_confirm",
    mode,
    reason: classification.reason
  });

  return {
    allowed: true,
    tier: classification.tier,
    mode,
    approvedBy: "agent_confirm"
  };
}

/**
 * Adds optional `confirm` (and `approvalId` for Tier A-capable tools) to any render-gated
 * tool's Zod parameter schema without clobbering existing `confirm` fields.
 */
export function augmentRenderConsentSchema(
  toolName: string,
  schema: Record<string, any> | undefined
): Record<string, any> {
  const base = schema && typeof schema === "object" ? { ...schema } : {};
  if (!isPotentiallyRenderGatedTool(toolName)) {
    return base;
  }

  if (!Object.prototype.hasOwnProperty.call(base, "confirm")) {
    base.confirm = z
      .boolean()
      .optional()
      .describe(
        "Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering or frame capture (controlled by AE_BRIDGE_RENDER_CONSENT, default 'required')."
      );
  }

  if (canTriggerTierA(toolName) && !Object.prototype.hasOwnProperty.call(base, "approvalId")) {
    base.approvalId = z
      .string()
      .optional()
      .describe(
        "One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders."
      );
  }

  return base;
}
