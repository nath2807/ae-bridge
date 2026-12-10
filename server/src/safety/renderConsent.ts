import fs from "fs";
import path from "path";
import crypto from "crypto";
import { z } from "zod";
import { getAeBridgeHome } from "../utils/paths.js";

export type RenderConsentMode = "required" | "previews-allowed" | "off";
export type AnalysisConsentMode = "session" | "allow" | "always";
export type RenderTier = "output" | "preview" | "analysis" | "none";
export type ApprovalStatus = "pending" | "approved" | "denied" | "expired" | "consumed";
export type ApprovalKind = "render" | "preview_budget" | "analysis";

export interface PreviewBudgetMeta {
  compName?: string;
  compId?: number;
  maxFrames: number;
  expiresInMinutes: number;
  purpose: string;
}

export interface PreviewBudget {
  budgetId: string;
  approvalId?: string;
  compName?: string;
  compId?: number;
  maxFrames: number;
  remainingFrames: number;
  purpose: string;
  createdAt: string;
  expiresAt: string;
  approvedBy: "panel_user" | "agent_confirm";
}

export interface AnalysisSessionLease {
  sessionId: string;
  createdAt: string;
  expiresAt: string;
  approvedBy: string;
}

export interface RenderClassification {
  tier: RenderTier;
  reason: string;
  summary: string;
  compName?: string;
  compId?: number;
  outputPath?: string;
  preset?: string;
  frames?: string;
  frameCost?: number;
}

export interface PendingRenderApproval {
  approvalId: string;
  tool: string;
  tier: RenderTier;
  approvalKind?: ApprovalKind;
  status: ApprovalStatus;
  summary: string;
  compName?: string;
  outputPath?: string;
  preset?: string;
  frames?: string;
  budgetMeta?: PreviewBudgetMeta;
  budgetId?: string;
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
      approvedBy:
        | "bypass_off"
        | "previews_allowed"
        | "agent_confirm"
        | "panel_user"
        | "preview_budget"
        | "analysis_allowed"
        | "analysis_session"
        | "not_rendering";
      approvalId?: string;
      budgetId?: string;
      remainingFrames?: number;
      sessionId?: string;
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
  "ae_batch_csv_replace",
  "ae_direct"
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
  "ae_art_direct_score",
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
  "ae_analyze_assets",
  "ae_art_direct_iterate",
  "ae_title_variants",
  "ae_host_selftest",
  "ae_direct"
]);

/** Analysis-tier tools (FFmpeg/ffprobe/whisper reading source files into ~/.ae-bridge/media-index cache). */
export const ANALYSIS_TIER_TOOLS: ReadonlySet<string> = new Set([
  "media_ingest",
  "media_analyze_shots",
  "media_transcribe",
  "media_analyze_music",
  "media_loudness",
  "media_contact_sheet"
]);

/** Raw script & batch entry points scanned for hidden render calls. */
export const HIDDEN_PATH_TOOLS: ReadonlySet<string> = new Set([
  "ae_execute_extendscript",
  "executeScript",
  "ae_eval_script",
  "ae_batch",
  "batch"
]);

/** All tools whose schema should accept `confirm` (and `approvalId` / `budgetId` where applicable). */
export function isPotentiallyRenderGatedTool(toolName: string): boolean {
  return (
    TIER_A_RENDER_TOOLS.has(toolName) ||
    CONDITIONAL_TIER_A_TOOLS.has(toolName) ||
    TIER_B_PREVIEW_TOOLS.has(toolName) ||
    CONDITIONAL_TIER_B_TOOLS.has(toolName) ||
    ANALYSIS_TIER_TOOLS.has(toolName) ||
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

export function canTriggerTierB(toolName: string): boolean {
  return (
    TIER_B_PREVIEW_TOOLS.has(toolName) ||
    CONDITIONAL_TIER_B_TOOLS.has(toolName) ||
    HIDDEN_PATH_TOOLS.has(toolName)
  );
}

/**
 * Resolves the active analysis consent mode from AE_BRIDGE_ANALYSIS_CONSENT.
 * Defaults to "session" (one confirmation per ingest/analysis session, logged).
 */
export function resolveAnalysisConsentMode(
  env: NodeJS.ProcessEnv = process.env
): AnalysisConsentMode {
  const raw = (env.AE_BRIDGE_ANALYSIS_CONSENT || "").trim().toLowerCase();
  if (raw === "allow" || raw === "allowed" || raw === "off" || raw === "auto") {
    return "allow";
  }
  if (raw === "always" || raw === "required" || raw === "strict") {
    return "always";
  }
  return "session";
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

function extractCompId(args: Record<string, any> | undefined): number | undefined {
  if (!args || typeof args !== "object") return undefined;
  if (typeof args.compId === "number" && Number.isFinite(args.compId)) return args.compId;
  if (args.compRef && typeof args.compRef === "object" && typeof args.compRef.compId === "number") {
    return args.compRef.compId;
  }
  return undefined;
}

export function estimatePreviewFrameCount(
  toolName: string,
  args: Record<string, any> = {}
): number {
  if (toolName === "ae_contact_sheet" || toolName === "ae_preview_clip") {
    const n = Number(args.count ?? args.frameCount ?? 6);
    return Number.isFinite(n) && n > 0 ? Math.min(60, Math.round(n)) : 6;
  }
  if (toolName === "ae_measure_comp") {
    const n = Number(args.sampleCount ?? 5);
    return Number.isFinite(n) && n > 0 ? Math.min(60, Math.round(n)) : 5;
  }
  if (toolName === "ae_compare_frames") {
    return 2;
  }
  if (toolName === "ae_art_direct_score") {
    const n = Number(args.sampleFrames ?? (Array.isArray(args.times) ? args.times.length : 3));
    return Number.isFinite(n) && n > 0 ? Math.min(12, Math.round(n)) : 3;
  }
  if (toolName === "ae_art_direct_iterate") {
    const perIter = Number(args.sampleFrames ?? 3);
    const iters = Number(args.maxIterations ?? 4);
    const total = (Number.isFinite(perIter) && perIter > 0 ? perIter : 3) * (Number.isFinite(iters) && iters > 0 ? iters : 1);
    // Reserve upfront only 1 iteration's worth if budget is smaller; caller may pass single-pass cost
    return Math.max(1, Math.min(total, Number.isFinite(perIter) && perIter > 0 ? Math.round(perIter) : 3));
  }
  if (toolName === "ae_title_variants") {
    const n = Number(args.count ?? (Array.isArray(args.templateIds) ? args.templateIds.length : 4));
    return Number.isFinite(n) && n > 0 ? Math.min(12, Math.round(n)) : 4;
  }
  if (toolName === "ae_auto_expose_3d") {
    const n = Number(args.maxIterations ?? 2);
    return Number.isFinite(n) && n > 0 ? Math.min(10, Math.round(n)) : 2;
  }
  return 1;
}

/**
 * Classifies any MCP tool call, batch payload, or raw ExtendScript into Tier A ("output"),
 * Tier B ("preview"), Tier C ("analysis"), or "none".
 */
export function classifyRenderCall(
  toolName: string,
  args: Record<string, any> = {}
): RenderClassification {
  const compName = extractCompLabel(args);
  const compId = extractCompId(args);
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

  if (toolName === "ae_direct") {
    if (args.mode === "render") {
      return {
        tier: "output",
        reason: "ae_direct with mode='render' starts final deliverable renders",
        summary: `ae_direct (mode=render)${compName ? ` [${compName}]` : ""}`,
        compName,
        compId,
        outputPath,
        preset
      };
    }
    if (args.includeContactSheet === true || (typeof args.budgetId === "string" && args.budgetId.trim().length > 0)) {
      const frameCost = estimatePreviewFrameCount("ae_contact_sheet", args);
      return {
        tier: "preview",
        reason: "ae_direct review contact sheet captures preview frames",
        summary: `ae_direct (review contact sheet)${compName ? ` [${compName}]` : ""}`,
        compName,
        compId,
        frames: `${frameCost} frames`,
        frameCost
      };
    }
    if (args.assets && typeof args.assets === "object" && args.skipAnalysis !== true) {
      return {
        tier: "analysis",
        reason: "ae_direct probes/analyzes source media assets into local cache",
        summary: "ae_direct (media analysis)",
        compName,
        compId
      };
    }
    return { tier: "none", reason: "ae_direct plan/assembly without uncached media analysis or rendering", summary: toolName };
  }

  // 5. Unconditional Tier B
  if (TIER_B_PREVIEW_TOOLS.has(toolName)) {
    const frameCost = estimatePreviewFrameCount(toolName, args);
    return {
      tier: "preview",
      reason: `Tool '${toolName}' captures preview frame(s)`,
      summary: `${toolName}${compName ? ` [${compName}]` : ""}${frames ? ` (${frames})` : ""}`,
      compName,
      compId,
      outputPath,
      preset,
      frames: frames ?? `${frameCost} frame${frameCost === 1 ? "" : "s"}`,
      frameCost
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
      compId,
      frames,
      frameCost: 1
    };
  }

  if (toolName === "ae_qa_check") {
    if (args.includePreview === true) {
      return {
        tier: "preview",
        reason: "ae_qa_check with includePreview=true captures a preview frame",
        summary: `ae_qa_check (includePreview=true)${compName ? ` [${compName}]` : ""}`,
        compName,
        compId,
        frames,
        frameCost: 1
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
      compName,
      compId,
      frameCost: 1
    };
  }

  if (toolName === "ae_art_direct_iterate") {
    const wantsPixels =
      args.usePixels === true ||
      (typeof args.budgetId === "string" && args.budgetId.trim().length > 0);
    if (args.domOnly === true || !wantsPixels) {
      return { tier: "none", reason: "DOM-only art-direction iteration (0 frames captured)", summary: toolName };
    }
    const frameCost = estimatePreviewFrameCount(toolName, args);
    return {
      tier: "preview",
      reason: "ae_art_direct_iterate captures preview frames for pixel rubric scoring",
      summary: `ae_art_direct_iterate${compName ? ` [${compName}]` : ""} (${frameCost} frames/pass)`,
      compName,
      compId,
      frames: `${frameCost} frames`,
      frameCost
    };
  }

  if (toolName === "ae_title_variants") {
    if (args.contactSheet === true) {
      const frameCost = estimatePreviewFrameCount(toolName, args);
      return {
        tier: "preview",
        reason: "ae_title_variants with contactSheet=true captures hold frames for each variant",
        summary: `ae_title_variants (contactSheet, ${frameCost} frames)`,
        compName,
        compId,
        frames: `${frameCost} frames`,
        frameCost
      };
    }
    return { tier: "none", reason: "Title variant DOM build & audit without preview capture", summary: toolName };
  }

  if (toolName === "ae_host_selftest") {
    if (args.includeCapture === true) {
      return {
        tier: "preview",
        reason: "ae_host_selftest with includeCapture=true performs a preview frame capture check",
        summary: "ae_host_selftest (includeCapture=true)",
        compName,
        compId,
        frames: "1 frame",
        frameCost: 1
      };
    }
    return { tier: "none", reason: "Non-rendering host conformance selftest", summary: toolName };
  }

  // 7. Analysis tier (read-only media inspection writing only to ~/.ae-bridge/media-index/)
  if (ANALYSIS_TIER_TOOLS.has(toolName)) {
    return {
      tier: "analysis",
      reason: `Tool '${toolName}' reads source media and writes only to local analysis cache`,
      summary: `${toolName}${args.folder ? ` [${args.folder}]` : args.file ? ` [${args.file}]` : ""}`,
      compName,
      compId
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
  budgetId?: string;
  remainingFrames?: number;
  sessionId?: string;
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
const previewBudgets = new Map<string, PreviewBudget>();
let activeAnalysisSession: AnalysisSessionLease | null = null;
const ANALYSIS_SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

type ApprovalEventListener = (event: "requested" | "decided" | "consumed", approval: PendingRenderApproval) => void;
const approvalListeners = new Set<ApprovalEventListener>();
type BudgetEventListener = (event: "created" | "consumed" | "expired", budget: PreviewBudget) => void;
const budgetListeners = new Set<BudgetEventListener>();

export function onRenderApprovalEvent(listener: ApprovalEventListener): () => void {
  approvalListeners.add(listener);
  return () => approvalListeners.delete(listener);
}

export function onPreviewBudgetEvent(listener: BudgetEventListener): () => void {
  budgetListeners.add(listener);
  return () => budgetListeners.delete(listener);
}

function notifyBudgetListeners(
  event: "created" | "consumed" | "expired",
  budget: PreviewBudget
): void {
  for (const fn of budgetListeners) {
    try {
      fn(event, budget);
    } catch {
      // Ignore listener errors
    }
  }
}

export function listActivePreviewBudgets(nowMs = Date.now()): PreviewBudget[] {
  const result: PreviewBudget[] = [];
  for (const b of previewBudgets.values()) {
    if (nowMs <= Date.parse(b.expiresAt) && b.remainingFrames > 0) {
      result.push({ ...b });
    }
  }
  return result.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function getPreviewBudget(budgetId: string): PreviewBudget | null {
  const b = previewBudgets.get(budgetId);
  return b ? { ...b } : null;
}

export function getPreviewBudgetByApprovalId(approvalId: string): PreviewBudget | null {
  for (const b of previewBudgets.values()) {
    if (b.approvalId === approvalId) {
      return { ...b };
    }
  }
  return null;
}

export function createActivePreviewBudget(
  meta: PreviewBudgetMeta,
  approvedBy: "panel_user" | "agent_confirm",
  approvalId?: string,
  nowMs = Date.now()
): PreviewBudget {
  const maxFrames = Math.max(1, Math.min(60, Math.round(meta.maxFrames)));
  const expiresInMinutes = Math.max(5, Math.min(60, Math.round(meta.expiresInMinutes)));
  const budgetId = `bgt_${nowMs}_${crypto.randomBytes(4).toString("hex")}`;
  const budget: PreviewBudget = {
    budgetId,
    approvalId,
    compName: meta.compName,
    compId: meta.compId,
    maxFrames,
    remainingFrames: maxFrames,
    purpose: meta.purpose,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + expiresInMinutes * 60 * 1000).toISOString(),
    approvedBy
  };
  previewBudgets.set(budgetId, budget);
  appendRenderConsentLog({
    decision: "approved",
    tier: "preview",
    tool: "ae_request_preview_budget",
    comp: meta.compName ?? (meta.compId !== undefined ? `compId:${meta.compId}` : undefined),
    approvedBy,
    approvalId,
    budgetId,
    remainingFrames: maxFrames,
    mode: resolveRenderConsentMode(),
    reason: `Preview budget (${maxFrames} frames, ${expiresInMinutes}m): ${meta.purpose}`
  });
  notifyBudgetListeners("created", budget);
  return { ...budget };
}

export function requestPreviewBudget(
  params: {
    compName?: string;
    compId?: number;
    maxFrames?: number;
    expiresInMinutes?: number;
    purpose: string;
    confirm?: boolean;
    approvalId?: string;
  },
  ctx?: RenderConsentCheckContext,
  nowMs = Date.now()
):
  | { status: "active"; budget: PreviewBudget }
  | { status: "awaiting_user_approval"; approval: PendingRenderApproval; message: string }
  | { status: "consent_required"; error: string } {
  const maxFrames = Math.max(1, Math.min(60, Math.round(params.maxFrames ?? 12)));
  const expiresInMinutes = Math.max(5, Math.min(60, Math.round(params.expiresInMinutes ?? 20)));
  const compLabel =
    params.compName ?? (params.compId !== undefined ? `compId:${params.compId}` : "active comp");
  const meta: PreviewBudgetMeta = {
    compName: params.compName,
    compId: params.compId,
    maxFrames,
    expiresInMinutes,
    purpose: params.purpose
  };

  const env = ctx?.env ?? process.env;
  const mode = resolveRenderConsentMode(env);

  if (mode === "off" || mode === "previews-allowed") {
    const budget = createActivePreviewBudget(meta, "agent_confirm", undefined, nowMs);
    return { status: "active", budget };
  }

  // If caller passes an approvalId created by a previous panel prompt
  if (params.approvalId) {
    const existingBudget = getPreviewBudgetByApprovalId(params.approvalId);
    if (existingBudget) {
      return { status: "active", budget: existingBudget };
    }
    const pending = getPendingApproval(params.approvalId);
    if (!pending) {
      return { status: "consent_required", error: `PREVIEW_BUDGET_INVALID: Unknown approvalId '${params.approvalId}'.` };
    }
    if (pending.status === "denied") {
      return { status: "consent_required", error: `PREVIEW_BUDGET_DENIED: Preview budget '${params.approvalId}' was denied by the user.` };
    }
    if (pending.status === "expired") {
      return { status: "consent_required", error: `PREVIEW_BUDGET_EXPIRED: Approval '${params.approvalId}' expired.` };
    }
    if (pending.status === "pending") {
      return {
        status: "awaiting_user_approval",
        approval: pending,
        message: `Waiting for user to click 'Approve Budget' in the AE Bridge panel (approvalId: '${pending.approvalId}').`
      };
    }
    const budget = createActivePreviewBudget(meta, "panel_user", params.approvalId, nowMs);
    return { status: "active", budget };
  }

  // If panel approval is connected, create a preview_budget approval banner in the panel
  if (isPanelApprovalRequired(ctx)) {
    const approval = createPendingApproval(
      "ae_request_preview_budget",
      {
        tier: "preview",
        reason: `Preview budget: ${maxFrames} frames for ${compLabel} (${params.purpose})`,
        summary: `Approve ${maxFrames} preview frames for ${compLabel} (${params.purpose})`,
        compName: compLabel,
        compId: params.compId,
        frames: `${maxFrames} frames (${expiresInMinutes}m)`
      },
      nowMs,
      "preview_budget",
      meta
    );
    return {
      status: "awaiting_user_approval",
      approval,
      message:
        `Pending preview budget approval in the AE Bridge panel (approvalId: '${approval.approvalId}'). ` +
        `Ask the user to click 'Approve Budget' in After Effects, then call ae_request_preview_budget with approvalId: '${approval.approvalId}'.`
    };
  }

  if (params.confirm !== true) {
    return {
      status: "consent_required",
      error:
        `RENDER_CONSENT_REQUIRED: Requesting a preview budget of ${maxFrames} frames for ${compLabel} (${params.purpose}) ` +
        `requires the user's explicit consent. Ask the user, then retry with confirm: true.`
    };
  }

  const budget = createActivePreviewBudget(meta, "agent_confirm", undefined, nowMs);
  return { status: "active", budget };
}

export function consumePreviewBudgetFrames(
  budgetId: string,
  frameCount: number,
  compName?: string,
  compId?: number,
  nowMs = Date.now()
): { ok: true; budget: PreviewBudget } | { ok: false; error: string } {
  const entry = previewBudgets.get(budgetId);
  if (!entry) {
    return { ok: false, error: `Unknown preview budgetId '${budgetId}'. Request a budget via ae_request_preview_budget.` };
  }
  if (nowMs > Date.parse(entry.expiresAt)) {
    notifyBudgetListeners("expired", entry);
    return { ok: false, error: `Preview budget '${budgetId}' expired at ${entry.expiresAt}. Request a fresh budget.` };
  }
  // Scope verification: if budget was pinned to a comp, enforce comp match when caller provides a comp
  if (entry.compId !== undefined && compId !== undefined && entry.compId !== compId) {
    return {
      ok: false,
      error: `Preview budget '${budgetId}' is scoped to compId:${entry.compId}, not compId:${compId}.`
    };
  }
  if (
    entry.compName &&
    entry.compName !== "*" &&
    entry.compName !== "active comp" &&
    compName &&
    !compName.startsWith("compId:") &&
    entry.compName.toLowerCase() !== compName.toLowerCase()
  ) {
    return {
      ok: false,
      error: `Preview budget '${budgetId}' is scoped to comp '${entry.compName}', not '${compName}'.`
    };
  }
  const cost = Math.max(1, Math.round(frameCount));
  if (entry.remainingFrames < cost) {
    return {
      ok: false,
      error: `Preview budget '${budgetId}' exhausted (${entry.remainingFrames} frame(s) remaining, need ${cost}). Request a new preview budget.`
    };
  }

  entry.remainingFrames -= cost;
  notifyBudgetListeners("consumed", entry);
  return { ok: true, budget: { ...entry } };
}

export function getActiveAnalysisSession(nowMs = Date.now()): AnalysisSessionLease | null {
  if (!activeAnalysisSession) return null;
  if (nowMs > Date.parse(activeAnalysisSession.expiresAt)) {
    activeAnalysisSession = null;
    return null;
  }
  return { ...activeAnalysisSession };
}

export function grantAnalysisSessionConsent(
  approvedBy = "agent_confirm",
  nowMs = Date.now()
): AnalysisSessionLease {
  const sessionId = `asl_${nowMs}_${crypto.randomBytes(4).toString("hex")}`;
  activeAnalysisSession = {
    sessionId,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + ANALYSIS_SESSION_TTL_MS).toISOString(),
    approvedBy
  };
  return { ...activeAnalysisSession };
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
  nowMs = Date.now(),
  kind: ApprovalKind = "render",
  budgetMeta?: PreviewBudgetMeta
): PendingRenderApproval {
  expireStaleApprovals(nowMs);
  const approvalId = `apr_${nowMs}_${crypto.randomBytes(4).toString("hex")}`;
  const approval: PendingRenderApproval = {
    approvalId,
    tool,
    tier: classification.tier,
    approvalKind: kind,
    status: "pending",
    summary: classification.summary,
    compName: classification.compName,
    outputPath: classification.outputPath,
    preset: classification.preset,
    frames: classification.frames,
    budgetMeta,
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

  // Materialize preview budget immediately upon panel approval so budgetId is ready
  if (decision === "approved" && entry.approvalKind === "preview_budget" && entry.budgetMeta) {
    const budget = createActivePreviewBudget(entry.budgetMeta, "panel_user", approvalId);
    entry.budgetId = budget.budgetId;
  }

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

/** Test utility to clear in-memory approval, budget, and analysis-session stores cleanly between unit tests. */
export function clearPendingApprovalsForTests(): void {
  approvals.clear();
  previewBudgets.clear();
  activeAnalysisSession = null;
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

  // Analysis tier (Decision D2: read-only FFmpeg/ffprobe/whisper writing only to cache)
  if (classification.tier === "analysis") {
    const analysisMode = resolveAnalysisConsentMode(env);
    if (analysisMode === "allow") {
      appendRenderConsentLog({
        decision: "executed",
        tier: "analysis",
        tool: toolName,
        comp: classification.compName,
        approvedBy: "analysis_allowed",
        mode,
        reason: classification.reason
      });
      return { allowed: true, tier: "analysis", mode, approvedBy: "analysis_allowed" };
    }

    if (analysisMode === "session") {
      const existingLease = getActiveAnalysisSession();
      if (existingLease) {
        appendRenderConsentLog({
          decision: "executed",
          tier: "analysis",
          tool: toolName,
          comp: classification.compName,
          approvedBy: "analysis_session",
          sessionId: existingLease.sessionId,
          mode,
          reason: classification.reason
        });
        return {
          allowed: true,
          tier: "analysis",
          mode,
          approvedBy: "analysis_session",
          sessionId: existingLease.sessionId
        };
      }
    }

    if (args?.confirm !== true) {
      appendRenderConsentLog({
        decision: "blocked",
        tier: "analysis",
        tool: toolName,
        comp: classification.compName,
        approvedBy: "none",
        mode,
        reason: classification.reason
      });
      return {
        allowed: false,
        kind: "consent_required",
        tier: "analysis",
        mode,
        error:
          `ANALYSIS_CONSENT_REQUIRED: Media analysis via '${toolName}' (${classification.reason}) requires one-time session approval. ` +
          `Ask the user once for media analysis consent, then retry with confirm: true.`
      };
    }

    if (analysisMode === "session") {
      const lease = grantAnalysisSessionConsent("agent_confirm");
      appendRenderConsentLog({
        decision: "executed",
        tier: "analysis",
        tool: toolName,
        comp: classification.compName,
        approvedBy: "analysis_session",
        sessionId: lease.sessionId,
        mode,
        reason: classification.reason
      });
      return {
        allowed: true,
        tier: "analysis",
        mode,
        approvedBy: "analysis_session",
        sessionId: lease.sessionId
      };
    }

    appendRenderConsentLog({
      decision: "executed",
      tier: "analysis",
      tool: toolName,
      comp: classification.compName,
      approvedBy: "agent_confirm",
      mode,
      reason: classification.reason
    });
    return { allowed: true, tier: "analysis", mode, approvedBy: "agent_confirm" };
  }

  // Tier B previews allowed when mode === "previews-allowed"
  if (classification.tier === "preview" && mode === "previews-allowed") {
    return { allowed: true, tier: "preview", mode, approvedBy: "previews_allowed" };
  }

  // Tier B preview budget check (allows iterative capture without re-prompting while frames remain)
  const providedBudgetId =
    typeof args?.budgetId === "string" && args.budgetId.trim().length > 0
      ? args.budgetId.trim()
      : undefined;

  if (classification.tier === "preview" && providedBudgetId) {
    const cost = classification.frameCost ?? estimatePreviewFrameCount(toolName, args);
    const consumed = consumePreviewBudgetFrames(
      providedBudgetId,
      cost,
      classification.compName,
      classification.compId
    );
    if (consumed.ok) {
      appendRenderConsentLog({
        decision: "executed",
        tier: "preview",
        tool: toolName,
        comp: classification.compName ?? consumed.budget.compName,
        approvedBy: "preview_budget",
        budgetId: consumed.budget.budgetId,
        remainingFrames: consumed.budget.remainingFrames,
        mode,
        reason: `${classification.reason} (-${cost} frame${cost === 1 ? "" : "s"}, ${consumed.budget.remainingFrames} left)`
      });
      return {
        allowed: true,
        tier: "preview",
        mode,
        approvedBy: "preview_budget",
        budgetId: consumed.budget.budgetId,
        remainingFrames: consumed.budget.remainingFrames
      };
    }
    appendRenderConsentLog({
      decision: "blocked",
      tier: "preview",
      tool: toolName,
      comp: classification.compName,
      approvedBy: "none",
      budgetId: providedBudgetId,
      mode,
      reason: consumed.error
    });
    return {
      allowed: false,
      kind: "consent_required",
      tier: "preview",
      mode,
      error: `PREVIEW_BUDGET_INVALID: ${consumed.error}`
    };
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
        (classification.tier === "preview"
          ? `Ask the user for consent (or request a preview budget via ae_request_preview_budget), then retry with confirm: true or budgetId.`
          : `Ask the user for consent, then retry with confirm: true.`)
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
 * Adds optional `confirm` (and `approvalId` / `budgetId` where applicable) to any render/preview/analysis-gated
 * tool's Zod parameter schema without clobbering existing fields.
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
        "Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis."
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

  if (canTriggerTierB(toolName) && !Object.prototype.hasOwnProperty.call(base, "budgetId")) {
    base.budgetId = z
      .string()
      .optional()
      .describe(
        "Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired."
      );
  }

  return base;
}
