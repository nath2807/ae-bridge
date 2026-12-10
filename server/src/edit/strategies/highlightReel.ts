/**
 * Strategy 6: `highlightReel` (B5 — v2.4).
 * Ranks shots by shotScore × tagRelevance × dHash uniqueness, fits to targetDuration,
 * sequences along a rising-then-resolving energy arc, and keeps mixed transitions <= 15%.
 */

import { areNearDuplicateHashes } from "../../media/phash.js";
import {
  createEmptyTracks,
  generatePlanId,
  recomputePlanDuration,
  type CutPlan
} from "../cutPlan.js";
import { aspectToResolution, filterUsableShots, type StrategyInput } from "./types.js";

export function buildHighlightReelPlan(input: StrategyInput): CutPlan {
  const fps = input.brief.fps ?? 24;
  const aspect = input.brief.aspect ?? "16:9";
  const resolution = aspectToResolution(aspect);
  const targetDur = Math.max(8, input.brief.targetDuration ?? 24);
  const tracks = createEmptyTracks();
  const v1 = tracks.find((t) => t.id === "V1")!;
  const a2 = tracks.find((t) => t.id === "A2")!;

  const usable = filterUsableShots(input.shots, input.brief.avoid);
  const pool = usable.length > 0 ? usable : input.shots;
  if (pool.length === 0) throw new Error("highlightReel strategy requires at least one shot.");

  const mustInclude = (input.brief.mustInclude ?? []).map((k) => k.toLowerCase());

  // Score each shot by quality * tagRelevance * visual uniqueness (deduplicating dHash <= 10)
  const ranked: Array<{ shot: (typeof pool)[number]; composite: number }> = [];
  const acceptedHashes: string[] = [];

  const preSorted = [...pool].sort((a, b) => b.shotScore - a.shotScore);
  for (const s of preSorted) {
    const isDup = acceptedHashes.some((h) => areNearDuplicateHashes(h, s.dHash, 10));
    const uniqueness = isDup ? 0.45 : 1.0;
    const bag = [
      s.shotId,
      ...(s.tags?.keywords ?? []),
      ...(s.tags?.subjects ?? []),
      s.tags?.mood ?? ""
    ]
      .join(" ")
      .toLowerCase();
    const matchedTags = mustInclude.filter((kw) => kw && bag.includes(kw)).length;
    const tagRelevance = 1 + matchedTags * 0.4;
    ranked.push({
      shot: s,
      composite: Math.round(s.shotScore * tagRelevance * uniqueness * 100) / 100
    });
    if (!isDup) acceptedHashes.push(s.dHash);
  }
  ranked.sort((a, b) => b.composite - a.composite);

  // Pick enough top shots for targetDur (~2.2s ASL) and sequence in an energy arc (rise -> peak -> settle)
  const targetCount = Math.max(3, Math.round(targetDur / 2.2));
  const selected = ranked.slice(0, Math.min(ranked.length, targetCount));

  // Build rising arc: sort by motionEnergy ascending, place highest energy at 75% mark
  const byEnergy = [...selected].sort((a, b) => a.shot.motionEnergy - b.shot.motionEnergy);
  const peakSlot = Math.max(1, Math.floor(byEnergy.length * 0.75));
  const ordered = [
    ...byEnergy.slice(0, peakSlot),
    ...byEnergy.slice(peakSlot).reverse()
  ];

  const avgDur = round3(targetDur / ordered.length);
  const maxTransitions = Math.floor(ordered.length * 0.15);
  let transitionsUsed = 0;
  let cursor = 0;

  for (let i = 0; i < ordered.length; i++) {
    const item = ordered[i];
    const s = item.shot;
    const isLast = i === ordered.length - 1;
    const segDur = isLast ? round3(Math.max(0.8, targetDur - cursor)) : avgDur;
    const srcOut = round3(Math.min(s.end, s.start + segDur));
    const speed = srcOut - s.start < segDur * 0.98 ? round3((srcOut - s.start) / segDur) : 1;

    const addDissolve = i > 0 && transitionsUsed < maxTransitions && i === peakSlot;
    if (addDissolve) transitionsUsed++;

    v1.clips.push({
      id: `v1_hl_${i + 1}`,
      track: "V1",
      mediaRef: {
        file: s.filePath,
        shotId: s.shotId,
        dHash: s.dHash,
        shotScore: s.shotScore,
        meanLab: s.colorSignature.meanLab
      },
      sourceIn: s.start,
      sourceOut: srcOut,
      recordIn: round3(cursor),
      speed,
      transitionIn: addDissolve ? { type: "crossDissolve", duration: 0.35 } : undefined,
      locked: false,
      reason: `Highlight rank #${i + 1} (composite ${item.composite}, motion ${s.motionEnergy})`
    });

    cursor = round3(cursor + segDur);
  }

  if (input.music || input.brief.musicRef) {
    a2.clips.push({
      id: "a2_highlight_music",
      track: "A2",
      mediaRef: { file: input.music?.filePath ?? input.brief.musicRef! },
      sourceIn: 0,
      sourceOut: cursor,
      recordIn: 0,
      speed: 1,
      locked: false,
      reason: "Highlight reel music track"
    });
  }

  const plan: CutPlan = {
    id: generatePlanId("highlightReel"),
    name: input.brief.name ?? "Highlight Reel Edit",
    fps,
    resolution,
    aspect,
    duration: cursor,
    targetDuration: targetDur,
    strategy: "highlightReel",
    tracks,
    markers: [{ time: round3(cursor * 0.72), label: "ENERGY PEAK", kind: "section" }],
    version: 1,
    history: []
  };
  recomputePlanDuration(plan);
  return plan;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
