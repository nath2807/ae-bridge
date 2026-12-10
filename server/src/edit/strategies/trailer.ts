/**
 * Strategy 3: `trailer` (B5 — v2.4).
 * Three-act structure: Setup (ASL ~2.5s) -> Escalation -> Climax (ASL ~0.8s) ->
 * dramatic silence before drop -> Hero TitleSpec on hit point -> End sting.
 */

import { resolveTitleSpec } from "../../design/templateEngine.js";
import { computeAcceleratedShotLength } from "../pacing.js";
import {
  createEmptyTracks,
  generatePlanId,
  recomputePlanDuration,
  type CutPlan
} from "../cutPlan.js";
import { aspectToResolution, filterUsableShots, type StrategyInput } from "./types.js";

export function buildTrailerPlan(input: StrategyInput): CutPlan {
  const fps = input.brief.fps ?? 24;
  const aspect = input.brief.aspect ?? "16:9";
  const resolution = aspectToResolution(aspect);
  const targetDur = Math.max(12, input.brief.targetDuration ?? 30);
  const tracks = createEmptyTracks();
  const v1 = tracks.find((t) => t.id === "V1")!;
  const v3 = tracks.find((t) => t.id === "V3")!;
  const a2 = tracks.find((t) => t.id === "A2")!;
  const a3 = tracks.find((t) => t.id === "A3")!;

  const usable = filterUsableShots(input.shots, input.brief.avoid);
  const pool = [...(usable.length > 0 ? usable : input.shots)].sort(
    (a, b) => b.shotScore - a.shotScore
  );
  if (pool.length === 0) throw new Error("trailer strategy requires at least one shot.");

  // Reserve last 4.5s for Hero Title + Sting
  const montageEnd = Math.max(6, round3(targetDur - 4.5));
  const markers: CutPlan["markers"] = [
    { time: 0, label: "ACT I: SETUP", kind: "section" },
    { time: round3(montageEnd * 0.4), label: "ACT II: ESCALATION", kind: "section" },
    { time: round3(montageEnd * 0.72), label: "ACT III: CLIMAX", kind: "section" },
    { time: montageEnd, label: "HERO TITLE HIT", kind: "hit" }
  ];

  let cursor = 0;
  let shotIdx = 0;
  while (cursor < montageEnd - 0.35) {
    const progress = cursor / montageEnd;
    let segDur = computeAcceleratedShotLength(progress, 2.6, 0.8, 0.5, 3.2);
    if (cursor + segDur > montageEnd) segDur = round3(montageEnd - cursor);
    if (segDur < 0.35) break;

    const shot = pool[shotIdx % pool.length];
    shotIdx++;
    const srcOut = round3(Math.min(shot.end, shot.start + segDur));
    const speed = srcOut - shot.start < segDur * 0.98 ? round3((srcOut - shot.start) / segDur) : 1;

    v1.clips.push({
      id: `v1_trl_${v1.clips.length + 1}`,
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
      locked: false,
      reason: `Trailer ${progress < 0.4 ? "Setup" : progress < 0.72 ? "Escalation" : "Climax"} (${segDur}s)`
    });

    cursor = round3(cursor + segDur);
  }

  // Hero TitleSpec on V3 landing on hit point (guaranteed reading-time hold)
  const heroTitleSpec = resolveTitleSpec({
    templateId: input.brief.openerTemplate ?? "epicTrailerMetal",
    text: input.brief.titleText ?? input.brief.name ?? "THEATRICAL TRAILER",
    subtitle: input.brief.subtitleText ?? "COMING SOON",
    aspect,
    duration: round3(targetDur - montageEnd)
  });

  v3.clips.push({
    id: "v3_trailer_hero_title",
    track: "V3",
    mediaRef: { file: "virtual://titleSpec" },
    sourceIn: 0,
    sourceOut: round3(Math.max(4.0, targetDur - montageEnd)),
    recordIn: montageEnd,
    speed: 1,
    locked: false,
    titleSpec: heroTitleSpec,
    reason: "Hero theatrical title card landing on Act III drop hit point"
  });

  // Dramatic silence beat (0.5s gap) right before title impact on A2 music + impact SFX on A3
  if (input.music || input.brief.musicRef) {
    const musicFile = input.music?.filePath ?? input.brief.musicRef!;
    a2.clips.push({
      id: "a2_trailer_build",
      track: "A2",
      mediaRef: { file: musicFile },
      sourceIn: 0,
      sourceOut: round3(Math.max(1, montageEnd - 0.5)),
      recordIn: 0,
      speed: 1,
      locked: false,
      reason: "Music build cutting to dramatic 0.5s silence before title drop"
    });
    a3.clips.push({
      id: "a3_title_hit_sfx",
      track: "A3",
      mediaRef: { file: "virtual://sfx/hit" },
      sourceIn: 0,
      sourceOut: 1.2,
      recordIn: montageEnd,
      speed: 1,
      locked: false,
      reason: "Sub-bass impact hit on hero title reveal"
    });
  }

  const plan: CutPlan = {
    id: generatePlanId("trailer"),
    name: input.brief.name ?? "Theatrical Trailer Edit",
    fps,
    resolution,
    aspect,
    duration: targetDur,
    targetDuration: targetDur,
    strategy: "trailer",
    tracks,
    markers,
    version: 1,
    history: []
  };
  recomputePlanDuration(plan);
  return plan;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
