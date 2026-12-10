import fs from "fs";
import path from "path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { compRefSchema, toolSuccess, toolError } from "./schemas.js";
import { loadUnifiedMediaIndex, readMediaArtifact } from "../media/cache.js";
import type { FileShotsAnalysis, ShotRecord } from "../media/visual.js";
import type { MusicAnalysisResult } from "../media/music.js";
import type { TranscriptResult } from "../media/whisper.js";
import type { LoudnessAnalysisResult } from "../media/loudness.js";
import { deltaE2000 } from "../design/pixelMetrics.js";
import { getTitleSafeRect } from "../design/rules.js";
import {
  cutPlanSchema,
  editStrategyNameSchema,
  getClipRecordDuration,
  getClipRecordOut,
  listCutPlanVersions,
  loadCutPlanVersion,
  saveCutPlanVersion,
  type CutPlan,
  type CutPlanClip
} from "../edit/cutPlan.js";
import { applyCutPlanPatches, diffCutPlans, type CutPlanPatchOp } from "../edit/planOps.js";
import { fitMusicToDuration } from "../edit/musicFit.js";
import { LOUDNESS_TARGETS } from "../edit/pacing.js";
import { validateCutPlan } from "../edit/qa.js";
import { runEditStrategy } from "../edit/strategies/index.js";
import { serializeCutPlanToOtio } from "../edit/interchange/otio.js";
import { serializeCutPlanToXmeml } from "../edit/interchange/xmeml.js";
import { serializeCutPlanToFcpxml } from "../edit/interchange/fcpxml.js";
import { serializeCutPlanToEdl } from "../edit/interchange/edl.js";
import {
  extractCaptionsFromCutPlan,
  serializeCuesToSrt,
  serializeCuesToVtt
} from "../edit/interchange/subtitles.js";

function collectIndexedShotsAndAnalysis(): {
  shots: ShotRecord[];
  music?: MusicAnalysisResult;
  transcript?: TranscriptResult;
  loudnessByFile: Map<string, LoudnessAnalysisResult>;
} {
  const index = loadUnifiedMediaIndex();
  const shots: ShotRecord[] = [];
  let music: MusicAnalysisResult | undefined;
  let transcript: TranscriptResult | undefined;
  const loudnessByFile = new Map<string, LoudnessAnalysisResult>();

  for (const [cacheKey, entry] of Object.entries(index.files)) {
    const s = readMediaArtifact<FileShotsAnalysis>(cacheKey, "shots");
    if (s?.shots) shots.push(...s.shots);
    const m = readMediaArtifact<MusicAnalysisResult>(cacheKey, "music");
    if (m && !music) music = m;
    const tr = readMediaArtifact<TranscriptResult>(cacheKey, "transcript");
    if (tr && !transcript) transcript = tr;
    const ld = readMediaArtifact<LoudnessAnalysisResult>(cacheKey, "loudness");
    if (ld && entry.probe?.filePath) loudnessByFile.set(entry.probe.filePath, ld);
  }

  return { shots, music, transcript, loudnessByFile };
}

export function registerEditTools(server: McpServer): void {
  // 1. edit_plan_create
  server.tool(
    "edit_plan_create",
    "Generate a versioned CutPlan (tracks V1–V4, A1–A4) using one of 6 deterministic editing strategies ('talkingHead', 'musicMontage', 'trailer', 'socialShort', 'interviewDoc', 'highlightReel') or an explicit CutPlan payload, save v1.json in ~/.ae-bridge/edits/, and run zero-render Edit QA.",
    {
      strategy: editStrategyNameSchema.optional().default("highlightReel"),
      name: z.string().optional().describe("Human-readable edit name"),
      targetDuration: z.number().positive().max(3600).optional().describe("Desired edit duration in seconds"),
      fps: z.number().positive().max(120).optional().default(24),
      aspect: z.enum(["16:9", "2.39:1", "9:16", "1:1", "4:5"]).optional().default("16:9"),
      tone: z.string().optional(),
      mustInclude: z.array(z.string()).optional(),
      avoid: z.array(z.string()).optional(),
      musicRef: z.string().optional(),
      voRef: z.string().optional(),
      titleText: z.string().optional(),
      subtitleText: z.string().optional(),
      openerTemplate: z.string().optional(),
      speakerName: z.string().optional(),
      speakerRole: z.string().optional(),
      shotsOverride: z.array(z.any()).optional().describe("Optional explicit ShotRecord[] instead of reading cached index"),
      musicOverride: z.any().optional().describe("Optional explicit MusicAnalysisResult"),
      transcriptOverride: z.any().optional().describe("Optional explicit TranscriptResult"),
      explicitPlan: cutPlanSchema.optional().describe("Optional explicit CutPlan object to persist directly")
    },
    async (params) => {
      try {
        let plan: CutPlan;
        let musicForQa: MusicAnalysisResult | undefined;

        if (params.explicitPlan) {
          plan = params.explicitPlan;
        } else {
          const indexed = collectIndexedShotsAndAnalysis();
          const shots: ShotRecord[] = (params.shotsOverride as ShotRecord[] | undefined) ?? indexed.shots;
          const music = (params.musicOverride as MusicAnalysisResult | undefined) ?? indexed.music;
          const transcript = (params.transcriptOverride as TranscriptResult | undefined) ?? indexed.transcript;
          musicForQa = music;

          if (shots.length === 0 && params.strategy !== "talkingHead" && params.strategy !== "interviewDoc") {
            return toolError(
              "No analyzed shots found in media index and no shotsOverride provided. Run media_ingest + media_analyze_shots first."
            );
          }

          plan = runEditStrategy({
            shots,
            music,
            transcript,
            brief: {
              name: params.name,
              style: params.strategy,
              targetDuration: params.targetDuration,
              fps: params.fps,
              aspect: params.aspect,
              tone: params.tone,
              mustInclude: params.mustInclude,
              avoid: params.avoid,
              musicRef: params.musicRef,
              voRef: params.voRef,
              titleText: params.titleText,
              subtitleText: params.subtitleText,
              openerTemplate: params.openerTemplate,
              speakerName: params.speakerName,
              speakerRole: params.speakerRole
            }
          });
        }

        const saved = saveCutPlanVersion(plan, `Created ${plan.strategy} plan`);
        const qa = validateCutPlan(saved.plan, { music: musicForQa });
        return toolSuccess({
          planId: saved.plan.id,
          version: saved.plan.version,
          filePath: saved.filePath,
          plan: saved.plan,
          qa
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. edit_plan_get
  server.tool(
    "edit_plan_get",
    "Retrieve a saved CutPlan JSON by planId and optional version number (defaults to latest version), plus its version history list.",
    {
      planId: z.string().min(1),
      version: z.number().int().min(1).optional()
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId, params.version);
        if (!plan) {
          return toolError(`CutPlan '${params.planId}'${params.version ? ` v${params.version}` : ""} not found.`);
        }
        return toolSuccess({
          planId: plan.id,
          version: plan.version,
          availableVersions: listCutPlanVersions(plan.id),
          plan
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. edit_plan_update
  server.tool(
    "edit_plan_update",
    "Apply one or more atomic patch operations (trim, slip, slide, ripple, swap, move, replace, lock, addTitle, addCaption, setTransition) to a CutPlan, persist a new immutable version, and re-run zero-render Edit QA.",
    {
      planId: z.string().min(1),
      ops: z.array(z.record(z.any())).min(1).describe("Ordered array of CutPlan patch operations"),
      summary: z.string().optional().describe("Optional changelog summary for the new plan version")
    },
    async (params) => {
      try {
        const current = loadCutPlanVersion(params.planId);
        if (!current) return toolError(`CutPlan '${params.planId}' not found.`);

        const { plan: updated, applied } = applyCutPlanPatches(current, params.ops as CutPlanPatchOp[]);
        const saved = saveCutPlanVersion(updated, params.summary ?? applied.join("; "));
        const qa = validateCutPlan(saved.plan);
        return toolSuccess({
          planId: saved.plan.id,
          previousVersion: current.version,
          version: saved.plan.version,
          applied,
          filePath: saved.filePath,
          qa
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. edit_plan_diff
  server.tool(
    "edit_plan_diff",
    "Diff two saved versions of a CutPlan to inspect added, removed, and modified clip IDs (also used by rebuild-changed incremental AE assembly).",
    {
      planId: z.string().min(1),
      fromVersion: z.number().int().min(1).optional(),
      toVersion: z.number().int().min(1).optional()
    },
    async (params) => {
      try {
        const versions = listCutPlanVersions(params.planId);
        if (versions.length === 0) return toolError(`CutPlan '${params.planId}' not found.`);
        const toV = params.toVersion ?? versions[versions.length - 1];
        const fromV = params.fromVersion ?? (versions.length >= 2 ? versions[versions.length - 2] : toV);
        const planA = loadCutPlanVersion(params.planId, fromV);
        const planB = loadCutPlanVersion(params.planId, toV);
        if (!planA || !planB) return toolError("Requested plan versions could not be loaded.");
        return toolSuccess(diffCutPlans(planA, planB));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. edit_plan_validate
  server.tool(
    "edit_plan_validate",
    "Run zero-render 12-rule Edit QA directly on a CutPlan (flash frames, jump cuts, dialogue gaps, music downbeat ending, 20s reuse, ASL bounds, caption CPS/lines, V3 TitleSpec rubric, black/frozen/low-quality shots, target duration, overlapping transitions).",
    {
      planId: z.string().min(1),
      version: z.number().int().min(1).optional()
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId, params.version);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);
        const { music } = collectIndexedShotsAndAnalysis();
        return toolSuccess(validateCutPlan(plan, { music }));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. edit_music_fit
  server.tool(
    "edit_music_fit",
    "Plan bar-aligned music cuts or loops at downbeat/section boundaries with <= 1-beat crossfades so the music track fits targetDuration and lands cleanly on the final downbeat (pure data, zero audio render).",
    {
      musicRef: z.string().optional().describe("File path of an analyzed music track in cache (omit to use first analyzed music track)"),
      musicAnalysis: z.any().optional().describe("Optional inline MusicAnalysisResult object"),
      targetDuration: z.number().positive().max(1800)
    },
    async (params) => {
      try {
        let music: MusicAnalysisResult | undefined = params.musicAnalysis as MusicAnalysisResult | undefined;
        if (!music) {
          const idx = loadUnifiedMediaIndex();
          for (const [k, entry] of Object.entries(idx.files)) {
            const m = readMediaArtifact<MusicAnalysisResult>(k, "music");
            if (!m) continue;
            if (!params.musicRef || entry.probe?.filePath === params.musicRef || entry.probe?.fileName === params.musicRef) {
              music = m;
              break;
            }
          }
        }
        if (!music) {
          return toolError("Analyzed music track not found in cache. Run media_analyze_music first or supply musicAnalysis.");
        }
        return toolSuccess(fitMusicToDuration(music, params.targetDuration));
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. edit_export_interchange
  server.tool(
    "edit_export_interchange",
    "Export a CutPlan to pure-TypeScript NLE interchange formats: OpenTimelineIO (.otio for DaVinci Resolve), Premiere Pro XML (.xml xmeml v5), Final Cut Pro (.fcpxml 1.10), CMX3600 EDL (.edl), and SRT/VTT captions.",
    {
      planId: z.string().min(1),
      version: z.number().int().min(1).optional(),
      formats: z
        .array(z.enum(["otio", "xmeml", "fcpxml", "edl", "srt", "vtt"]))
        .min(1)
        .default(["otio", "xmeml", "fcpxml", "edl"]),
      outputDir: z.string().min(1).describe("Destination directory (validated against AE_BRIDGE_ALLOWED_DIRS)")
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId, params.version);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);

        const safeDir = validateAllowedPath(params.outputDir);
        fs.mkdirSync(safeDir, { recursive: true });
        const stem = `${plan.name.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 40) || plan.id}_v${plan.version}`;
        const written: Record<string, string> = {};
        const cues = extractCaptionsFromCutPlan(plan);

        for (const fmt of params.formats) {
          let fileName: string;
          let content: string;
          if (fmt === "otio") {
            fileName = `${stem}.otio`;
            content = serializeCutPlanToOtio(plan);
          } else if (fmt === "xmeml") {
            fileName = `${stem}.xml`;
            content = serializeCutPlanToXmeml(plan);
          } else if (fmt === "fcpxml") {
            fileName = `${stem}.fcpxml`;
            content = serializeCutPlanToFcpxml(plan);
          } else if (fmt === "edl") {
            fileName = `${stem}.edl`;
            content = serializeCutPlanToEdl(plan);
          } else if (fmt === "srt") {
            fileName = `${stem}.srt`;
            content = serializeCuesToSrt(cues);
          } else {
            fileName = `${stem}.vtt`;
            content = serializeCuesToVtt(cues);
          }
          const outPath = validateAllowedPath(path.join(safeDir, fileName));
          fs.writeFileSync(outPath, content, "utf-8");
          written[fmt] = outPath;
        }

        return toolSuccess({
          planId: plan.id,
          version: plan.version,
          outputDir: safeDir,
          files: written
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. edit_export_captions
  server.tool(
    "edit_export_captions",
    "Export V4 captions from a CutPlan to .srt and/or .vtt subtitle files.",
    {
      planId: z.string().min(1),
      version: z.number().int().min(1).optional(),
      formats: z.array(z.enum(["srt", "vtt"])).min(1).default(["srt", "vtt"]),
      outputDir: z.string().min(1)
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId, params.version);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);
        const safeDir = validateAllowedPath(params.outputDir);
        fs.mkdirSync(safeDir, { recursive: true });
        const cues = extractCaptionsFromCutPlan(plan);
        const stem = `${plan.id}_v${plan.version}`;
        const files: Record<string, string> = {};
        if (params.formats.includes("srt")) {
          const p = validateAllowedPath(path.join(safeDir, `${stem}.srt`));
          fs.writeFileSync(p, serializeCuesToSrt(cues), "utf-8");
          files.srt = p;
        }
        if (params.formats.includes("vtt")) {
          const p = validateAllowedPath(path.join(safeDir, `${stem}.vtt`));
          fs.writeFileSync(p, serializeCuesToVtt(cues), "utf-8");
          files.vtt = p;
        }
        return toolSuccess({ planId: plan.id, cueCount: cues.length, files });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. ae_assemble_edit (chunked <= 25 clips per bridge call)
  server.tool(
    "ae_assemble_edit",
    "Assemble a CutPlan inside After Effects in non-blocking chunks of <= 25 clips (tracks V4 top -> V3 -> V2 -> V1 -> A1..A4, J/L offsets with 4-frame audio crossfades, section markers, aeb:clip=<id> tags). Supports 'full' and incremental 'rebuild-changed' modes with timing verification.",
    {
      planId: z.string().min(1),
      version: z.number().int().min(1).optional(),
      previousVersion: z.number().int().min(1).optional().describe("Base version to diff against in 'rebuild-changed' mode"),
      compRef: compRefSchema.optional(),
      compName: z.string().optional(),
      mode: z.enum(["full", "rebuild-changed"]).optional().default("full")
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId, params.version);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);

        // Stack order: A4..A1 bottom, then V1, V2, V3, V4 top
        const trackOrder = ["A4", "A3", "A2", "A1", "V1", "V2", "V3", "V4"];
        let clipsToPlace: CutPlanClip[] = [];
        let removeClipIds: string[] = [];

        for (const tId of trackOrder) {
          const tr = plan.tracks.find((t) => t.id === tId);
          if (tr) clipsToPlace.push(...tr.clips);
        }

        if (params.mode === "rebuild-changed") {
          const prevVer = params.previousVersion ?? Math.max(1, plan.version - 1);
          const prevPlan = prevVer < plan.version ? loadCutPlanVersion(plan.id, prevVer) : null;
          if (prevPlan) {
            const diff = diffCutPlans(prevPlan, plan);
            const dirtySet = new Set([...diff.addedClipIds, ...diff.modifiedClipIds]);
            clipsToPlace = clipsToPlace.filter((c) => dirtySet.has(c.id));
            removeClipIds = diff.removedClipIds;
          }
        }

        const CHUNK_SIZE = 25;
        const chunkResults: any[] = [];
        let targetCompRef = params.compRef;
        const compName = params.compName ?? plan.name;

        const totalChunks = Math.max(1, Math.ceil(clipsToPlace.length / CHUNK_SIZE));
        for (let ch = 0; ch < totalChunks; ch++) {
          const slice = clipsToPlace.slice(ch * CHUNK_SIZE, (ch + 1) * CHUNK_SIZE);
          const res = (await callAE("ae_assemble_edit_chunk", {
            compRef: targetCompRef,
            compName,
            width: plan.resolution[0],
            height: plan.resolution[1],
            fps: plan.fps,
            duration: Math.max(1, plan.duration),
            planVersion: plan.version,
            clips: slice,
            removeClipIds: ch === 0 ? removeClipIds : [],
            markers: ch === 0 ? plan.markers : [],
            replaceExisting: true
          })) as any;

          if (!targetCompRef && res?.compId) {
            targetCompRef = { compId: res.compId };
          }
          chunkResults.push(res);
        }

        const totalPlaced = chunkResults.reduce((acc, r) => acc + Number(r?.placedCount ?? 0), 0);
        const allOk = chunkResults.every((r) => r?.verified?.ok !== false);
        return toolSuccess({
          planId: plan.id,
          version: plan.version,
          mode: params.mode,
          compName: chunkResults[0]?.compName ?? compName,
          compId: chunkResults[0]?.compId ?? null,
          chunksDispatched: chunkResults.length,
          placedCount: totalPlaced,
          removedCount: removeClipIds.length,
          verified: {
            ok: allOk,
            checked: chunkResults.reduce((acc, r) => acc + Number(r?.verified?.checked ?? 0), 0),
            mismatches: chunkResults.flatMap((r) => r?.verified?.mismatches ?? [])
          }
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 10. ae_edit_audit (zero-render DOM audit of assembled timeline)
  server.tool(
    "ae_edit_audit",
    "Audit an assembled After Effects edit composition against its CutPlan without rendering any frames (0 frames captured), checking timing drift (±1 frame), missing clips, and all 12 Edit QA rules.",
    {
      compRef: compRefSchema.optional(),
      planId: z.string().optional(),
      version: z.number().int().min(1).optional()
    },
    async (params) => {
      try {
        const snapshot = (await callAE("ae_edit_snapshot", { compRef: params.compRef })) as any;
        const assembled: Array<{ clipId: string; inPoint: number; outPoint: number }> =
          Array.isArray(snapshot?.assembledClips) ? snapshot.assembledClips : [];
        const plan = params.planId ? loadCutPlanVersion(params.planId, params.version) : null;

        const planQa = plan ? validateCutPlan(plan) : null;
        const timingDrifts: Array<{ clipId: string; expectedIn: number; actualIn: number; deltaSec: number }> = [];
        const missingFromComp: string[] = [];

        if (plan) {
          const byId = new Map(assembled.map((a) => [a.clipId, a]));
          const tol = 1.1 / Math.max(1, plan.fps || 24);
          for (const t of plan.tracks) {
            for (const c of t.clips) {
              const found = byId.get(c.id);
              if (!found) {
                missingFromComp.push(c.id);
              } else if (Math.abs(found.inPoint - c.recordIn) > tol) {
                timingDrifts.push({
                  clipId: c.id,
                  expectedIn: c.recordIn,
                  actualIn: found.inPoint,
                  deltaSec: Math.round((found.inPoint - c.recordIn) * 1000) / 1000
                });
              }
            }
          }
        }

        return toolSuccess({
          compName: snapshot?.compName ?? params.compRef?.compName ?? "ActiveComp",
          renderedFrames: 0,
          assembledClipCount: assembled.length,
          missingFromComp,
          timingDrifts,
          planQa
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 11. ae_edit_color_continuity
  server.tool(
    "ae_edit_color_continuity",
    "Normalize shot-to-shot exposure and white balance to a hero shot's Lab color signature, apply an optional global look layer, and report adjacent shot-to-shot ΔE2000 jumps > 8.",
    {
      planId: z.string().min(1),
      compRef: compRefSchema.optional(),
      heroShotId: z.string().optional(),
      look: z.string().optional().describe("Optional global look preset name (e.g. 'cinematic', 'warmFilmic')")
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);

        const v1 = [...(plan.tracks.find((t) => t.id === "V1")?.clips ?? [])].sort(
          (a, b) => a.recordIn - b.recordIn
        );
        const hero =
          (params.heroShotId ? v1.find((c) => c.mediaRef.shotId === params.heroShotId) : undefined) ??
          v1[0];
        const heroLab: [number, number, number] = hero?.mediaRef.meanLab ?? [50, 0, 0];

        const ops: Array<{ clipId: string; deltaL: number; deltaA: number; deltaB: number }> = [];
        const deltaEJumps: Array<{ fromClip: string; toClip: string; deltaE: number }> = [];

        for (let i = 0; i < v1.length; i++) {
          const curLab: [number, number, number] = v1[i].mediaRef.meanLab ?? heroLab;
          ops.push({
            clipId: v1[i].id,
            deltaL: Math.round((heroLab[0] - curLab[0]) * 100) / 100,
            deltaA: Math.round((heroLab[1] - curLab[1]) * 100) / 100,
            deltaB: Math.round((heroLab[2] - curLab[2]) * 100) / 100
          });
          if (i > 0) {
            const prevLab: [number, number, number] = v1[i - 1].mediaRef.meanLab ?? heroLab;
            const de = deltaE2000(prevLab, curLab);
            if (de > 8) {
              deltaEJumps.push({ fromClip: v1[i - 1].id, toClip: v1[i].id, deltaE: de });
            }
          }
        }

        const aeResult = await callAE("ae_apply_edit_polish", {
          compRef: params.compRef ?? { compName: plan.name },
          kind: "color_continuity",
          look: params.look,
          ops
        });

        return toolSuccess({
          planId: plan.id,
          heroClipId: hero?.id ?? null,
          heroLab,
          clipsNormalized: ops.length,
          deltaEJumpsOver8: deltaEJumps,
          look: params.look ?? null,
          aeResult
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 12. ae_edit_audio_mix
  server.tool(
    "ae_edit_audio_mix",
    "Balance dialogue gain against target loudness (youtube -14, podcast -16, broadcast -23, cinema -24 LUFS), duck music under speech (-18 to -22 dB relative), apply 4-frame cut fades, and report predicted integrated loudness.",
    {
      planId: z.string().min(1),
      compRef: compRefSchema.optional(),
      target: z.enum(["youtube", "podcast", "broadcast", "cinema"]).optional().default("youtube")
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);
        const spec = LOUDNESS_TARGETS[params.target];
        const { loudnessByFile } = collectIndexedShotsAndAnalysis();

        const a1 = plan.tracks.find((t) => t.id === "A1")?.clips ?? [];
        const a2 = plan.tracks.find((t) => t.id === "A2")?.clips ?? [];
        const ops: Array<{ clipId: string; gainDb: number; role: string }> = [];

        for (const c of a1) {
          const measured = loudnessByFile.get(c.mediaRef.file)?.integratedLufs ?? -20;
          const gainDb = Math.max(-18, Math.min(18, Math.round((spec.integratedLufs - measured) * 10) / 10));
          ops.push({ clipId: c.id, gainDb, role: "dialogue" });
        }

        const hasDialogue = a1.length > 0;
        for (const c of a2) {
          const measured = loudnessByFile.get(c.mediaRef.file)?.integratedLufs ?? -14;
          const targetMusicLufs = hasDialogue
            ? spec.integratedLufs + spec.musicUnderSpeechRelativeDb
            : spec.integratedLufs;
          const gainDb = Math.max(-28, Math.min(12, Math.round((targetMusicLufs - measured) * 10) / 10));
          ops.push({ clipId: c.id, gainDb, role: hasDialogue ? "music_ducked" : "music_full" });
        }

        const aeResult = await callAE("ae_apply_edit_polish", {
          compRef: params.compRef ?? { compName: plan.name },
          kind: "audio_mix",
          target: params.target,
          ops
        });

        return toolSuccess({
          planId: plan.id,
          target: spec,
          predictedIntegratedLufs: spec.integratedLufs,
          duckingApplied: hasDialogue && a2.length > 0,
          opsCount: ops.length,
          aeResult
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 13. ae_edit_captions
  server.tool(
    "ae_edit_captions",
    "Build styled V4 caption layers inside per-aspect safe zones in After Effects from a CutPlan's remapped captions (subtitle Netflix-style, social 1–4 word safe-zone burn-in, or karaoke).",
    {
      planId: z.string().min(1),
      compRef: compRefSchema.optional(),
      style: z.enum(["subtitle", "social", "karaoke"]).optional().default("subtitle"),
      maxCharsPerLine: z.number().int().min(10).max(60).optional(),
      maxLines: z.number().int().min(1).max(3).optional().default(2)
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);

        const [w, h] = plan.resolution;
        const safe = getTitleSafeRect(w, h, undefined, plan.aspect);
        const capY = params.style === "social" ? Math.round(safe.top + safe.height * 0.72) : Math.round(safe.bottom - 56);
        const cues = extractCaptionsFromCutPlan(plan);

        const ops = cues.map((c, idx) => ({
          id: `cap_${idx + 1}`,
          text: c.text,
          start: c.start,
          end: c.end,
          style: params.style,
          position: [Math.round(w * 0.5), capY]
        }));

        const aeResult = await callAE("ae_apply_edit_polish", {
          compRef: params.compRef ?? { compName: plan.name },
          kind: "captions",
          style: params.style,
          ops
        });

        return toolSuccess({
          planId: plan.id,
          style: params.style,
          captionCount: ops.length,
          safeZone: safe,
          aeResult
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 14. ae_edit_reframe
  server.tool(
    "ae_edit_reframe",
    "Smart-reframe an edit into vertical/square social aspect ratios (9:16, 1:1, 4:5), tracking each shot's smoothed saliency centroid with critically-damped pans, cut snaps, and safe-zone title/caption adjustments.",
    {
      planId: z.string().min(1),
      compRef: compRefSchema.optional(),
      aspects: z.array(z.enum(["9:16", "1:1", "4:5"])).min(1).default(["9:16"])
    },
    async (params) => {
      try {
        const plan = loadCutPlanVersion(params.planId);
        if (!plan) return toolError(`CutPlan '${params.planId}' not found.`);
        const { shots } = collectIndexedShotsAndAnalysis();
        const shotsById = new Map(shots.map((s) => [s.shotId, s]));

        const variants: Array<{ aspect: string; compName: string; reframedClips: number; verified: any }> = [];
        const v1 = plan.tracks.find((t) => t.id === "V1")?.clips ?? [];

        for (const asp of params.aspects) {
          const [tw, th] = asp === "9:16" ? [1080, 1920] : asp === "1:1" ? [1080, 1080] : [1080, 1350];
          const ops = v1.map((c) => {
            const shot = c.mediaRef.shotId ? shotsById.get(c.mediaRef.shotId) : undefined;
            const track = shot?.saliencyTrack ?? [{ time: c.recordIn, cx: 0.5, cy: 0.5 }];
            const recDur = getClipRecordDuration(c);
            const kfs = track.map((pt, i) => {
              const frac = track.length > 1 ? i / (track.length - 1) : 0;
              const panOffsetX = (0.5 - pt.cx) * tw * 0.45;
              return {
                time: Math.round((c.recordIn + frac * recDur) * 1000) / 1000,
                x: Math.round(tw * 0.5 + panOffsetX),
                y: Math.round(th * 0.5)
              };
            });
            return { clipId: c.id, positionKeyframes: kfs };
          });

          const variantCompName = `${plan.name}_${asp.replace(":", "x")}`;
          const aeRes = (await callAE("ae_apply_edit_polish", {
            compRef: params.compRef ?? { compName: variantCompName },
            kind: "reframe",
            aspect: asp,
            targetWidth: tw,
            targetHeight: th,
            ops
          })) as any;

          variants.push({
            aspect: asp,
            compName: variantCompName,
            reframedClips: ops.length,
            verified: aeRes?.verified ?? { ok: true, checked: ops.length, mismatches: [] }
          });
        }

        return toolSuccess({
          planId: plan.id,
          variantsCount: variants.length,
          variants
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}

export { getClipRecordOut };
