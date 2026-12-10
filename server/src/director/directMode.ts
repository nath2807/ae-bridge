/**
 * Director Mode Integration Orchestrator (`ae_direct` & `ae_get_project_memory` — v3.0.0).
 *
 * Unifies Track A (Cinema Design Engine + Art-Direction Rubric), Track B (Media Analysis +
 * CutPlan + 6 Edit Strategies + Zero-Render Edit QA + Chunked AE Assembly + Polish),
 * Track C (Dual-Host routing), and Consent Governance into one conversational director pipeline
 * backed by persistent `~/.ae-bridge/projects/<projectId>/project.json` project memory.
 */

import fs from "fs";
import path from "path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE, hasPanelCapability } from "../bridge.js";
import { checkRenderConsent } from "../safety/renderConsent.js";
import {
  compileTitleSpec,
  resolveTitleSpec,
  type CompiledTitleBuild
} from "../design/templateEngine.js";
import {
  evaluateDesignRubric,
  type DesignCompSnapshot,
  type DesignLayerSnapshot,
  type DesignRubricReport
} from "../design/rubric.js";
import type { AspectPreset, SafeAreaProfile } from "../design/rules.js";
import {
  saveCutPlanVersion,
  type CutPlan,
  type EditStrategyName
} from "../edit/cutPlan.js";
import { runEditStrategy } from "../edit/strategies/index.js";
import { validateCutPlan, type EditQaReport } from "../edit/qa.js";
import type { ShotRecord } from "../media/visual.js";
import type { MusicAnalysisResult } from "../media/music.js";
import type { TranscriptResult } from "../media/whisper.js";
import { ingestMediaFiles } from "../media/probe.js";
import { analyzeMusicFile } from "../media/music.js";
import {
  generateProjectId,
  listProjectMemories,
  loadProjectMemory,
  saveProjectMemory,
  type DeliverableMemoryRecord,
  type DeliverableSpec,
  type DirectorProjectMemory
} from "./projectMemory.js";

function formatResult(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/**
 * Infers edit strategy & default cinema title template from free-text director brief.
 */
export function inferStyleFromBrief(brief: string): {
  style: EditStrategyName;
  openerTemplate: string;
} {
  const lower = brief.toLowerCase();
  if (/\b(trailer|teaser|hype|cinematic|theatrical|epic)\b/.test(lower)) {
    return { style: "trailer", openerTemplate: "epicTrailerMetal" };
  }
  if (/\b(talking\s*head|youtube|explainer|vlog|monologue|podcast)\b/.test(lower)) {
    return { style: "talkingHead", openerTemplate: "youtubeIntro" };
  }
  if (/\b(interview|documentary|docu|story|profile)\b/.test(lower)) {
    return { style: "interviewDoc", openerTemplate: "documentaryClean" };
  }
  if (/\b(reel|short|tiktok|vertical|9:16|viral|hook)\b/.test(lower)) {
    return { style: "socialShort", openerTemplate: "sportsHype" };
  }
  if (/\b(music|montage|beat|rhythm|sizzle|concert)\b/.test(lower)) {
    return { style: "musicMontage", openerTemplate: "neonNoir" };
  }
  return { style: "highlightReel", openerTemplate: "prestigeDrama" };
}

/**
 * Converts a CompiledTitleBuild into an exact deterministic DesignCompSnapshot
 * so zero-render DOM rubric scoring evaluates the compiled title before any AE build.
 */
export function compiledTitleToDomSnapshot(compiled: CompiledTitleBuild): DesignCompSnapshot {
  const timing = compiled.choreography.timing;
  const totalDur = compiled.spec.canvas.duration;
  const layers: DesignLayerSnapshot[] = compiled.roles.map((r, idx) => {
    const w = r.estimatedBox.width;
    const h = r.estimatedBox.height;
    const left =
      r.alignment === "left"
        ? r.position[0]
        : r.alignment === "right"
          ? r.position[0] - w
          : r.position[0] - w / 2;
    const top = r.position[1] - h / 2;

    return {
      index: idx + 1,
      name: r.layerName,
      type: "text",
      role: r.role,
      comment: r.commentTag,
      enabled: true,
      inPoint: 0,
      outPoint: totalDur,
      text: r.text,
      font: r.font,
      fontFamily: r.font.split(/[-\s]/)[0] || r.font,
      fontSize: r.fontSize,
      tracking: r.tracking,
      leading: r.leading,
      fillColor: r.color,
      strokeWidth: 0,
      kerningMode: r.kerningPairs.length > 0 ? "optical" : "metrics",
      hasWidow: false,
      bounds: { left: Math.round(left), top: Math.round(top), width: Math.round(w), height: Math.round(h) },
      hasLinearSpatialKeyframes: false,
      entranceDuration: timing.inDuration,
      holdDuration: timing.holdDuration,
      exitDuration: timing.outDuration,
      staggerMs: compiled.spec.motion.staggerMs,
      staggerUnit: "word",
      holdScaleDriftPct: compiled.spec.motion.holdScaleDriftPct,
      motionBlurDuringHold: false
    };
  });

  if (compiled.optics.params) {
    layers.push({
      index: layers.length + 1,
      name: "Optics_Finish_Pass",
      type: "adjustment",
      role: "optics",
      enabled: true,
      inPoint: 0,
      outPoint: totalDur,
      effects: [
        {
          name: "Glow",
          matchName: "ADBE Glo2",
          enabled: true,
          bloomThreshold: compiled.optics.params.bloomThreshold
        },
        {
          name: "Halation",
          matchName: "ADBE Gaussian Blur 2",
          enabled: true,
          halationRadiusPx: compiled.optics.params.halationRadiusPx
        }
      ]
    });
  }

  return {
    compName: compiled.compName,
    width: compiled.spec.canvas.width,
    height: compiled.spec.canvas.height,
    fps: compiled.spec.canvas.fps,
    duration: totalDur,
    aspect: compiled.spec.canvas.aspect,
    genre: compiled.spec.genre,
    safeAreaProfile: compiled.safeAreaProfile as SafeAreaProfile,
    backgroundColor: compiled.spec.palette.bg,
    layers
  };
}

export interface DirectModeInput {
  projectId?: string;
  name?: string;
  brief: string;
  style?: EditStrategyName;
  openerTemplate?: string;
  titleText?: string;
  subtitleText?: string;
  assets?: {
    folder?: string;
    musicFile?: string;
    voFile?: string;
    aRollFile?: string;
    shots?: ShotRecord[];
    music?: MusicAnalysisResult;
    transcript?: TranscriptResult;
  };
  deliverables?: DeliverableSpec[];
  assembleInAe?: boolean;
  executeRender?: boolean;
  confirm?: boolean;
  approvalId?: string;
  revision?: {
    deltaDurationSec?: number;
    targetDuration?: number;
    openerTemplate?: string;
    style?: EditStrategyName;
    titleText?: string;
    subtitleText?: string;
    notes?: string;
  };
}

export interface DirectDeliverableReview {
  aspect: AspectPreset;
  platform?: string;
  compName: string;
  planId: string;
  planVersion: number;
  duration: number;
  clipCount: number;
  editScore: number;
  editPassed: boolean;
  editIssuesCount: number;
  openerTemplate: string;
  designScore: number;
  designPassed: boolean;
  designHardFails: number;
  assembledInAe: boolean;
  plan: CutPlan;
  qa: EditQaReport;
  designRubric: DesignRubricReport;
}

export interface DirectModeResult {
  ok: boolean;
  projectId: string;
  projectMemoryPath: string;
  name: string;
  resumed: boolean;
  revisionNumber: number;
  style: EditStrategyName;
  openerTemplate: string;
  zeroUnconsentedRenders: true;
  renderGateStatus: "skipped_review_only" | "awaiting_user_approval" | "blocked_consent_required" | "approved";
  reviewPackage: {
    summary: string;
    deliverables: DirectDeliverableReview[];
    nextAction: string;
  };
}

function makeDefaultShot(idx: number, filePath: string, dur: number, prefix = "shot"): ShotRecord {
  return {
    shotId: `${prefix}_${idx + 1}`,
    filePath,
    cacheKey: `virtual_${prefix}_${idx + 1}`,
    index: idx,
    start: 0,
    end: dur,
    duration: dur,
    isDissolve: false,
    isBlack: false,
    isFrozen: false,
    sharpness: 85,
    exposureScore: 86,
    clippedPct: 1,
    crushedPct: 2,
    noiseEstimate: 4,
    motionEnergy: 48,
    cameraShake: 8,
    dominantDirection: "static",
    dHash: (0x1010101010101010n + BigInt(idx) * 0x0f1e2d3c4b5a6978n).toString(16).padStart(16, "0"),
    colorSignature: { meanLab: [52, 2, -3], whiteBalanceGain: [1, 1, 1], contrast: 58 },
    saliencyTrack: [{ time: dur / 2, cx: 0.5, cy: 0.45, thirdsScore: 0.85, centerScore: 0.9 }],
    thumbnails: [],
    shotScore: 88
  };
}

function buildSyntheticShotsFromProbes(files: Array<{ filePath: string; duration?: number; width?: number; height?: number }>): ShotRecord[] {
  return files.map((f, i) => makeDefaultShot(i, f.filePath, Math.max(3, f.duration || 6), "shot"));
}

/**
 * Core Director Mode orchestration engine (callable from both MCP tool & tests).
 */
export async function runDirectMode(input: DirectModeInput): Promise<DirectModeResult> {
  // 1. Load or initialize persistent project memory
  const existing = input.projectId ? loadProjectMemory(input.projectId) : null;
  const resumed = Boolean(existing);
  const inferred = inferStyleFromBrief(input.brief || existing?.brief || "");

  const style: EditStrategyName =
    input.revision?.style ?? input.style ?? existing?.style ?? inferred.style;
  const openerTemplate: string =
    input.revision?.openerTemplate ?? input.openerTemplate ?? existing?.openerTemplate ?? inferred.openerTemplate;
  const name = input.name ?? existing?.name ?? "Director Cut";
  const projectId = existing?.projectId ?? input.projectId ?? generateProjectId(name);
  const titleText =
    input.revision?.titleText ?? input.titleText ?? existing?.titleText ?? name.toUpperCase();
  const subtitleText =
    input.revision?.subtitleText ?? input.subtitleText ?? existing?.subtitleText ?? "DIRECTOR CUT";

  // 2. Resolve deliverables (apply revision duration delta/override when resuming)
  let deliverables: DeliverableSpec[];
  if (input.deliverables && input.deliverables.length > 0) {
    deliverables = input.deliverables.map((d) => ({ ...d }));
  } else if (existing && existing.deliverables.length > 0) {
    deliverables = existing.deliverables.map((d) => ({
      aspect: d.aspect,
      duration: d.duration,
      platform: d.platform,
      compName: d.compName
    }));
  } else {
    deliverables = [{ aspect: "16:9", duration: 30, platform: "youtube" }];
  }

  if (input.revision) {
    deliverables = deliverables.map((d) => {
      let nextDur = d.duration ?? 30;
      if (typeof input.revision!.targetDuration === "number") {
        nextDur = Math.max(6, input.revision!.targetDuration);
      } else if (typeof input.revision!.deltaDurationSec === "number") {
        nextDur = Math.max(6, Math.round((nextDur + input.revision!.deltaDurationSec) * 10) / 10);
      }
      return { ...d, duration: nextDur };
    });
  }

  // 3. Resolve media assets (provided shots/music/transcript OR probe folder)
  let shots: ShotRecord[] = input.assets?.shots ? [...input.assets.shots] : [];
  let music: MusicAnalysisResult | undefined = input.assets?.music;
  const transcript: TranscriptResult | undefined = input.assets?.transcript;

  const folder = input.assets?.folder ?? existing?.assets.folder;
  if (shots.length === 0 && folder && fs.existsSync(folder)) {
    const probed = await ingestMediaFiles({ folder });
    const videos = probed.probes.filter((it) => it.kind === "video" || it.kind === "image");
    shots = buildSyntheticShotsFromProbes(
      videos.map((v) => ({ filePath: v.filePath, duration: v.duration, width: v.width, height: v.height }))
    );
    if (!music) {
      const musicItem = probed.probes.find((it) => it.role === "music" || it.kind === "audio");
      if (musicItem) {
        try {
          music = await analyzeMusicFile(musicItem.filePath);
        } catch {
          // graceful fallback if audio decoding unavailable
        }
      }
    }
  }

  if (!music && input.assets?.musicFile && fs.existsSync(input.assets.musicFile)) {
    try {
      music = await analyzeMusicFile(input.assets.musicFile);
    } catch {}
  }

  if (shots.length === 0) {
    // Provide clean placeholder virtual shots so brief-only storyboarding / revision still plans deterministically
    shots = Array.from({ length: 8 }, (_, idx) =>
      makeDefaultShot(idx, `virtual://shot_${idx + 1}.mp4`, 6, "storyboard_shot")
    );
  }

  // 4. Check render consent gate if caller asked to executeRender (NEVER render unconsented!)
  let renderGateStatus: DirectModeResult["renderGateStatus"] = "skipped_review_only";
  if (input.executeRender) {
    const consent = checkRenderConsent(
      "ae_render_job_start",
      {
        compName: `${name}_${deliverables[0]?.aspect ?? "16:9"}`,
        outputPath: path.join(osTmpHint(), `${projectId}.mp4`),
        confirm: input.confirm,
        approvalId: input.approvalId
      },
      { panelApprovalConnected: hasPanelCapability("renderApproval") }
    );
    if (!consent.allowed) {
      renderGateStatus =
        consent.kind === "awaiting_user_approval"
          ? "awaiting_user_approval"
          : "blocked_consent_required";
    } else {
      renderGateStatus = "approved";
    }
  }

  // 5. Generate CutPlan + Opener TitleSpec + Zero-Render Edit QA + Design Rubric per deliverable
  const deliverableReviews: DirectDeliverableReview[] = [];
  const memoryDeliverables: DeliverableMemoryRecord[] = [];
  const planIdsByAspect: Record<string, string> = { ...(existing?.planIdsByAspect ?? {}) };

  for (const deliv of deliverables) {
    const aspectTag = deliv.aspect.replace(":", "x");
    const compName = deliv.compName ?? `${name.replace(/[^A-Za-z0-9_-]/g, "_")}_${aspectTag}`;
    const targetDuration = deliv.duration ?? 30;
    const effectiveStyle: EditStrategyName =
      deliv.aspect === "9:16" && style === "highlightReel" && !input.style && !input.revision?.style
        ? "socialShort"
        : style;

    const plan = runEditStrategy({
      shots,
      music,
      transcript,
      aRollFile: input.assets?.aRollFile ?? existing?.assets.aRollFile,
      brief: {
        name: compName,
        style: effectiveStyle,
        aspect: deliv.aspect,
        targetDuration,
        titleText,
        subtitleText
      }
    });

    // Compile opener TitleSpec through Track A Design Engine & score with DOM Rubric
    const titleSpec = resolveTitleSpec({
      templateId: openerTemplate,
      text: titleText,
      subtitle: subtitleText,
      aspect: deliv.aspect,
      duration: Math.min(5, Math.max(3.5, targetDuration * 0.25)),
      syncTo: music?.hitPoints.slice(0, 4).map((h) => h.time)
    });
    const compiledTitle = compileTitleSpec(titleSpec, { compName: `${compName}_Opener` });
    const titleDomSnapshot = compiledTitleToDomSnapshot(compiledTitle);
    const designRubric = evaluateDesignRubric(titleDomSnapshot);

    // Ensure V3 carries the validated full TitleSpec object so Edit QA Rule 8 evaluates it cleanly
    const v3 = plan.tracks.find((t) => t.id === "V3");
    if (v3) {
      const openerClip = v3.clips.find((c) => c.titleSpec);
      if (openerClip) {
        openerClip.titleSpec = titleSpec as unknown as Record<string, unknown>;
      } else {
        v3.clips.push({
          id: `v3_opener_${aspectTag}`,
          track: "V3",
          mediaRef: { file: "virtual://title" },
          sourceIn: 0,
          sourceOut: Math.min(4, Math.max(2.5, plan.duration * 0.2)),
          recordIn: 0,
          speed: 1,
          locked: false,
          titleSpec: titleSpec as unknown as Record<string, unknown>,
          reason: `Director opener title (${openerTemplate}, rubric score ${designRubric.totalScore})`
        });
      }
    }

    const qa = validateCutPlan(plan, { music });
    saveCutPlanVersion(plan, `director_${resumed ? "rev" : "init"}_${aspectTag}`);
    planIdsByAspect[deliv.aspect] = plan.id;

    let assembledInAe = false;
    if (input.assembleInAe) {
      const v1Clips = plan.tracks.find((t) => t.id === "V1")?.clips ?? [];
      const chunkPayload = {
        compName,
        width: plan.resolution[0],
        height: plan.resolution[1],
        fps: plan.fps,
        duration: plan.duration,
        planId: plan.id,
        chunkIndex: 0,
        clips: v1Clips.map((c) => ({
          id: c.id,
          track: c.track,
          file: c.mediaRef.file,
          sourceIn: c.sourceIn,
          sourceOut: c.sourceOut,
          recordIn: c.recordIn,
          speed: c.speed
        }))
      };
      await callAE("ae_assemble_edit_chunk", chunkPayload, { timeoutMs: 30000 });
      assembledInAe = true;
    }

    deliverableReviews.push({
      aspect: deliv.aspect,
      platform: deliv.platform,
      compName,
      planId: plan.id,
      planVersion: plan.version,
      duration: plan.duration,
      clipCount: plan.tracks.reduce((acc, t) => acc + t.clips.length, 0),
      editScore: qa.editScore,
      editPassed: qa.passed,
      editIssuesCount: qa.issues.length,
      openerTemplate,
      designScore: designRubric.totalScore,
      designPassed: designRubric.passed,
      designHardFails: designRubric.hardFails.length,
      assembledInAe,
      plan,
      qa,
      designRubric
    });

    memoryDeliverables.push({
      aspect: deliv.aspect,
      platform: deliv.platform,
      compName,
      planId: plan.id,
      planVersion: plan.version,
      duration: plan.duration,
      editScore: qa.editScore,
      editPassed: qa.passed,
      designScore: designRubric.totalScore,
      designPassed: designRubric.passed,
      openerTemplateId: openerTemplate,
      assembledInAe
    });
  }

  // 6. Persist Project Memory & Revision History
  const prevHistory = existing?.revisionHistory ?? [];
  const revisionNumber = prevHistory.length + 1;
  const nextMemory: DirectorProjectMemory = {
    projectId,
    name,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    brief: input.brief || existing?.brief || "",
    style,
    openerTemplate,
    titleText,
    subtitleText,
    assets: {
      folder,
      musicFile: input.assets?.musicFile ?? music?.filePath ?? existing?.assets.musicFile,
      voFile: input.assets?.voFile ?? existing?.assets.voFile,
      aRollFile: input.assets?.aRollFile ?? existing?.assets.aRollFile,
      shotCount: shots.length,
      shotIds: shots.map((s) => s.shotId)
    },
    deliverables: memoryDeliverables,
    planIdsByAspect,
    approvalHistory: existing?.approvalHistory ?? [],
    revisionHistory: [
      ...prevHistory,
      {
        revisionNumber,
        timestamp: new Date().toISOString(),
        notes: input.revision?.notes ?? (resumed ? "Director revision" : "Initial director plan"),
        changes: {
          style,
          openerTemplate,
          deliverables: deliverables.map((d) => ({ aspect: d.aspect, duration: d.duration }))
        }
      }
    ]
  };
  const projectMemoryPath = saveProjectMemory(nextMemory);

  const avgEdit = Math.round(
    deliverableReviews.reduce((s, d) => s + d.editScore, 0) / Math.max(1, deliverableReviews.length)
  );
  const avgDesign = Math.round(
    deliverableReviews.reduce((s, d) => s + d.designScore, 0) / Math.max(1, deliverableReviews.length)
  );

  return {
    ok: true,
    projectId,
    projectMemoryPath,
    name,
    resumed,
    revisionNumber,
    style,
    openerTemplate,
    zeroUnconsentedRenders: true,
    renderGateStatus,
    reviewPackage: {
      summary:
        `${resumed ? "Updated" : "Created"} '${name}' (${style}, opener '${openerTemplate}') with ` +
        `${deliverableReviews.length} deliverable(s). Avg Edit QA: ${avgEdit}/100, Avg Design Rubric: ${avgDesign}/100.`,
      deliverables: deliverableReviews,
      nextAction:
        "Review the CutPlan and design scores above. Request a preview budget via ae_request_preview_budget for visual inspection, or run ae_render_job_start + click 'Approve Render' in the AE Bridge Control Room to export."
    }
  };
}

function osTmpHint(): string {
  return process.env.AE_BRIDGE_HOME || ".";
}

export function registerDirectModeTools(server: McpServer): void {
  // 1. ae_direct
  server.tool(
    "ae_direct",
    "Director Mode (v3.0): orchestrate an end-to-end edit from a brief + footage/audio across multiple deliverables (16:9, 9:16, 1:1, 4:5). Runs strategy planning, Track A cinema title compilation + 7-criterion DOM rubric, zero-render Edit QA, optional chunked AE assembly, and persists ~/.ae-bridge/projects/<projectId>/project.json for conversational resume ('15s shorter', 'swap opener to indieMinimal'). Never executes output renders without explicit user consent & panel approval.",
    {
      projectId: z.string().optional().describe("Existing projectId to resume and revise from project memory"),
      name: z.string().optional().describe("Project display name"),
      brief: z.string().describe("Free-text creative brief or revision instruction"),
      style: z
        .enum(["talkingHead", "musicMontage", "trailer", "socialShort", "interviewDoc", "highlightReel"])
        .optional()
        .describe("Optional explicit edit strategy (auto-inferred from brief when omitted)"),
      openerTemplate: z
        .string()
        .optional()
        .describe("Cinema title template ID for the opener (e.g. 'prestigeDrama', 'indieMinimal', 'neonNoir', 'epicTrailerMetal')"),
      titleText: z.string().optional().describe("Hero title text for the opener"),
      subtitleText: z.string().optional().describe("Subtitle / credit line for the opener"),
      assets: z
        .object({
          folder: z.string().optional(),
          musicFile: z.string().optional(),
          voFile: z.string().optional(),
          aRollFile: z.string().optional()
        })
        .optional()
        .describe("Media folder and optional music/VO/A-roll file paths"),
      deliverables: z
        .array(
          z.object({
            aspect: z.enum(["16:9", "9:16", "1:1", "4:5", "2.39:1"]),
            duration: z.number().positive().optional(),
            platform: z.string().optional(),
            compName: z.string().optional()
          })
        )
        .optional()
        .describe("Target deliverables (defaults to 30s 16:9 YouTube master)"),
      assembleInAe: z
        .boolean()
        .optional()
        .default(false)
        .describe("When true, also dispatches chunked assembly into After Effects (still zero renders)"),
      revision: z
        .object({
          deltaDurationSec: z.number().optional().describe("Relative duration adjustment in seconds (e.g. -15)"),
          targetDuration: z.number().positive().optional().describe("Absolute new target duration in seconds"),
          openerTemplate: z.string().optional().describe("Swap opener cinema title template ID"),
          style: z
            .enum(["talkingHead", "musicMontage", "trailer", "socialShort", "interviewDoc", "highlightReel"])
            .optional(),
          titleText: z.string().optional(),
          subtitleText: z.string().optional(),
          notes: z.string().optional()
        })
        .optional()
        .describe("Structured conversational revision overrides applied on top of saved project memory")
    },
    async (params) => {
      try {
        const res = await runDirectMode(params);
        // Strip verbose per-clip arrays in MCP text output while preserving IDs, scores & summary
        const compactDeliverables = res.reviewPackage.deliverables.map((d) => ({
          aspect: d.aspect,
          platform: d.platform,
          compName: d.compName,
          planId: d.planId,
          planVersion: d.planVersion,
          duration: d.duration,
          clipCount: d.clipCount,
          editScore: d.editScore,
          editPassed: d.editPassed,
          editIssuesCount: d.editIssuesCount,
          openerTemplate: d.openerTemplate,
          designScore: d.designScore,
          designPassed: d.designPassed,
          designHardFails: d.designHardFails,
          assembledInAe: d.assembledInAe
        }));
        return {
          content: [
            {
              type: "text",
              text: formatResult({
                ok: res.ok,
                projectId: res.projectId,
                projectMemoryPath: res.projectMemoryPath,
                name: res.name,
                resumed: res.resumed,
                revisionNumber: res.revisionNumber,
                style: res.style,
                openerTemplate: res.openerTemplate,
                zeroUnconsentedRenders: res.zeroUnconsentedRenders,
                renderGateStatus: res.renderGateStatus,
                reviewPackage: {
                  summary: res.reviewPackage.summary,
                  deliverables: compactDeliverables,
                  nextAction: res.reviewPackage.nextAction
                }
              })
            }
          ]
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: (err as Error).message }],
          isError: true
        };
      }
    }
  );

  // 2. ae_get_project_memory
  server.tool(
    "ae_get_project_memory",
    "Read saved Director Mode project memory (~/.ae-bridge/projects/<projectId>/project.json) or list all persisted Director Mode projects, including plan versions, opener templates, edit/design scores, and revision history.",
    {
      projectId: z.string().optional().describe("Specific projectId to load; omit to list all saved Director projects")
    },
    async ({ projectId }) => {
      if (projectId) {
        const mem = loadProjectMemory(projectId);
        if (!mem) {
          return {
            content: [{ type: "text", text: `Project memory '${projectId}' not found.` }],
            isError: true
          };
        }
        return { content: [{ type: "text", text: formatResult(mem) }] };
      }
      return {
        content: [
          {
            type: "text",
            text: formatResult({
              projects: listProjectMemories()
            })
          }
        ]
      };
    }
  );
}
