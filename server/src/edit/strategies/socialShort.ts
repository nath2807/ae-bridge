/**
 * Strategy 4: `socialShort` (B5 — v2.4).
 * Hook in first 1.5s (highest-scoring shot/line), 9:16 default aspect, burned-in V4 social captions,
 * pattern interrupt every 2–4s, loop-friendly ending, 15 / 30 / 60s target durations.
 */

import { resolveTitleSpec } from "../../design/templateEngine.js";
import {
  createEmptyTracks,
  generatePlanId,
  recomputePlanDuration,
  type CutPlan
} from "../cutPlan.js";
import {
  aspectToResolution,
  buildCaptionClipsFromWords,
  filterUsableShots,
  type StrategyInput
} from "./types.js";

export function buildSocialShortPlan(input: StrategyInput): CutPlan {
  const fps = input.brief.fps ?? 30;
  const aspect = input.brief.aspect ?? "9:16";
  const resolution = aspectToResolution(aspect);
  const targetDur = input.brief.targetDuration ?? 15;
  const tracks = createEmptyTracks();
  const v1 = tracks.find((t) => t.id === "V1")!;
  const v3 = tracks.find((t) => t.id === "V3")!;
  const v4 = tracks.find((t) => t.id === "V4")!;
  const a2 = tracks.find((t) => t.id === "A2")!;

  const usable = filterUsableShots(input.shots, input.brief.avoid);
  const pool = [...(usable.length > 0 ? usable : input.shots)].sort(
    (a, b) => b.shotScore + b.motionEnergy * 0.4 - (a.shotScore + a.motionEnergy * 0.4)
  );
  if (pool.length === 0) throw new Error("socialShort strategy requires at least one shot.");

  // 1. Opening Hook (first 1.5s = highest-scoring kinetic shot)
  const hookShot = pool[0];
  const hookDur = round3(Math.min(1.5, Math.max(0.8, hookShot.duration)));
  v1.clips.push({
    id: "v1_hook_1",
    track: "V1",
    mediaRef: {
      file: hookShot.filePath,
      shotId: hookShot.shotId,
      dHash: hookShot.dHash,
      shotScore: hookShot.shotScore,
      meanLab: hookShot.colorSignature.meanLab
    },
    sourceIn: hookShot.start,
    sourceOut: round3(hookShot.start + hookDur),
    recordIn: 0,
    speed: 1,
    transform: { scale: 105, punchIn: true },
    locked: false,
    reason: `Opening 1.5s retention hook — highest-scoring shot ${hookShot.shotId} (score ${hookShot.shotScore})`
  });

  // 2. Pattern interrupts every ~2.0–2.5s up to targetDur
  let cursor = hookDur;
  let idx = 1;
  while (cursor < targetDur - 0.5) {
    const remaining = targetDur - cursor;
    const isLast = remaining <= 2.6;
    const segDur = isLast ? round3(remaining) : round3(Math.min(2.2, remaining));
    if (segDur < 0.4) break;

    const shot = pool[idx % pool.length];
    idx++;
    const srcOut = round3(Math.min(shot.end, shot.start + segDur));
    const speed = srcOut - shot.start < segDur * 0.98 ? round3((srcOut - shot.start) / segDur) : 1;
    const interrupt = idx % 2 === 0;

    v1.clips.push({
      id: `v1_soc_${v1.clips.length + 1}`,
      track: "V1",
      mediaRef: {
        file: shot.filePath,
        shotId: shot.shotId,
        dHash: shot.dHash,
        shotScore: shot.shotScore,
        meanLab: shot.colorSignature.meanLab
      },
      sourceIn: shot.start,
      sourceOut: srcOut,
      recordIn: round3(cursor),
      speed,
      transform: { scale: interrupt ? 112 : 100, punchIn: interrupt },
      locked: false,
      reason: isLast
        ? "Loop-friendly visual closer returning seamlessly to opening hook"
        : `Pattern interrupt beat at ${cursor.toFixed(1)}s (${shot.shotId})`
    });
    cursor = round3(cursor + segDur);
  }

  // 3. Burned-in social captions on V4 inside 9:16 safe zone
  const words = (input.transcript?.words ?? []).filter((w) => w.start < cursor);
  const capChunks = buildCaptionClipsFromWords(words, "social", 18);
  for (const c of capChunks) {
    v4.clips.push({
      id: c.id,
      track: "V4",
      mediaRef: { file: "virtual://caption" },
      sourceIn: 0,
      sourceOut: round3(Math.min(c.duration, Math.max(0.45, cursor - c.recordIn))),
      recordIn: c.recordIn,
      speed: 1,
      locked: false,
      caption: { text: c.text, words: c.words, style: "social" },
      reason: "Social 1–4 word safe-zone burn-in caption"
    });
  }

  // 4. Optional CTA End Card on V3 for last 3.5s
  if (input.brief.titleText && cursor >= 6) {
    const endDur = Math.min(3.5, round3(cursor * 0.3));
    const endSpec = resolveTitleSpec({
      templateId: "endCardSocial",
      text: input.brief.titleText,
      subtitle: input.brief.subtitleText ?? "@AEBRIDGE",
      aspect,
      duration: Math.max(3.5, endDur)
    });
    v3.clips.push({
      id: "v3_social_cta",
      track: "V3",
      mediaRef: { file: "virtual://titleSpec" },
      sourceIn: 0,
      sourceOut: endSpec.canvas.duration,
      recordIn: round3(Math.max(0, cursor - endSpec.canvas.duration)),
      speed: 1,
      locked: false,
      titleSpec: endSpec,
      reason: "9:16 UI-safe social call-to-action end card"
    });
  }

  if (input.music || input.brief.musicRef) {
    a2.clips.push({
      id: "a2_social_music",
      track: "A2",
      mediaRef: { file: input.music?.filePath ?? input.brief.musicRef! },
      sourceIn: 0,
      sourceOut: cursor,
      recordIn: 0,
      speed: 1,
      locked: false,
      reason: "Upbeat social music bed"
    });
  }

  const plan: CutPlan = {
    id: generatePlanId("socialShort"),
    name: input.brief.name ?? "Social Short Edit",
    fps,
    resolution,
    aspect,
    duration: cursor,
    targetDuration: targetDur,
    strategy: "socialShort",
    tracks,
    markers: [
      { time: 0, label: "HOOK (1.5s)", kind: "section" },
      { time: hookDur, label: "BODY", kind: "section" }
    ],
    version: 1,
    history: []
  };
  recomputePlanDuration(plan);
  return plan;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
