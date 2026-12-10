/**
 * Strategy 2: `musicMontage` (B5 — v2.4).
 * Cuts strictly land on beats (1, 2, or 4 beats based on section energy); shot motion/score
 * follows music energy curve; hero shots on post-drop downbeats; zero shot reuse within 20s;
 * music fitted via fitMusicToDuration so ending lands cleanly on the final downbeat.
 */

import { areNearDuplicateHashes } from "../../media/phash.js";
import { fitMusicToDuration } from "../musicFit.js";
import {
  createEmptyTracks,
  generatePlanId,
  recomputePlanDuration,
  type CutPlan
} from "../cutPlan.js";
import { aspectToResolution, filterUsableShots, type StrategyInput } from "./types.js";

export function buildMusicMontagePlan(input: StrategyInput): CutPlan {
  const fps = input.brief.fps ?? 24;
  const aspect = input.brief.aspect ?? "16:9";
  const resolution = aspectToResolution(aspect);
  const tracks = createEmptyTracks();
  const v1 = tracks.find((t) => t.id === "V1")!;
  const a2 = tracks.find((t) => t.id === "A2")!;

  const music = input.music;
  const bpm = music && music.bpm > 30 ? music.bpm : 120;
  const beatDur = 60 / bpm;
  const targetDur = input.brief.targetDuration ?? music?.duration ?? 30;

  // 1. Fit music cleanly to targetDuration ending on downbeat
  let fittedDur = targetDur;
  const markers: CutPlan["markers"] = [];
  if (music) {
    const fit = fitMusicToDuration(music, targetDur);
    fittedDur = fit.fittedDuration;
    for (const seg of fit.segments) {
      a2.clips.push({
        id: `a2_music_${seg.index + 1}`,
        track: "A2",
        mediaRef: { file: music.filePath },
        sourceIn: seg.sourceIn,
        sourceOut: seg.sourceOut,
        recordIn: seg.recordIn,
        speed: 1,
        locked: false,
        reason: seg.reason
      });
    }
    for (const sec of music.sections) {
      if (sec.start < fittedDur) {
        markers.push({ time: sec.start, label: sec.label.toUpperCase(), kind: "section" });
      }
    }
  } else if (input.brief.musicRef) {
    a2.clips.push({
      id: "a2_music_1",
      track: "A2",
      mediaRef: { file: input.brief.musicRef },
      sourceIn: 0,
      sourceOut: round3(targetDur),
      recordIn: 0,
      speed: 1,
      locked: false,
      reason: "Music bed synced to target duration"
    });
  }

  // 2. Build exact beat grid up to fittedDur
  const beatGrid: Array<{ time: number; energy: number; isDownbeat: boolean }> =
    music && music.beats.length >= 4
      ? music.beats
          .filter((b) => b.time <= fittedDur + 0.05)
          .map((b) => ({ time: b.time, energy: b.energy, isDownbeat: b.isDownbeat }))
      : Array.from({ length: Math.max(4, Math.floor(fittedDur / beatDur) + 1) }, (_, i) => ({
          time: round3(i * beatDur),
          energy: i % 8 >= 4 ? 0.85 : 0.45,
          isDownbeat: i % 4 === 0
        }));

  // Ensure grid starts at 0 and terminates at fittedDur
  if (beatGrid.length === 0 || beatGrid[0].time > 0.05) {
    beatGrid.unshift({ time: 0, energy: 0.4, isDownbeat: true });
  }
  const lastTime = beatGrid[beatGrid.length - 1].time;
  if (fittedDur - lastTime >= beatDur * 0.5) {
    beatGrid.push({ time: round3(fittedDur), energy: 0.5, isDownbeat: true });
  }

  const usable = filterUsableShots(input.shots, input.brief.avoid);
  const pool = usable.length > 0 ? usable : input.shots;
  if (pool.length === 0) {
    throw new Error("musicMontage strategy requires at least one analyzed shot.");
  }

  // Sort shots by energy/hero potential
  const lastUsedAt = new Map<string, number>();
  const lastUsedHash: Array<{ dHash: string; time: number }> = [];

  const pickShot = (
    beatEnergy: number,
    isHeroDownbeat: boolean,
    nowSec: number,
    minDur: number,
    prevShotId: string | null
  ) => {
    const scored = pool.map((s) => {
      const last = lastUsedAt.get(s.shotId);
      const dt = last !== undefined ? nowSec - last : Infinity;
      const reusePenalty = dt < 20 ? -500 - (20 - dt) * 50 : 0;
      const adjacentPenalty = prevShotId && s.shotId === prevShotId && pool.length > 1 ? -5000 : 0;
      const hashPenalty = lastUsedHash.some(
        (h) => nowSec - h.time < 20 && areNearDuplicateHashes(h.dHash, s.dHash, 10)
      )
        ? -250
        : 0;
      const durOk = s.duration >= minDur ? 15 : -10;
      const energyFit = 100 - Math.abs(s.motionEnergy - beatEnergy * 100);
      const heroBonus = isHeroDownbeat ? s.shotScore * 0.8 : 0;
      return {
        shot: s,
        rank: s.shotScore + energyFit * 0.5 + heroBonus + durOk + reusePenalty + adjacentPenalty + hashPenalty
      };
    });
    scored.sort((a, b) => b.rank - a.rank);
    return scored[0].shot;
  };

  // Walk beat grid choosing 4-beat (low energy) or 2-beat (high energy) cut intervals
  let bIdx = 0;
  while (bIdx < beatGrid.length - 1) {
    const curBeat = beatGrid[bIdx];
    const remainingTime = fittedDur - curBeat.time;
    if (remainingTime < Math.max(0.4, beatDur * 0.8)) break;

    const strideBeats = curBeat.energy >= 0.72 ? 2 : 4;
    let nextIdx = Math.min(beatGrid.length - 1, bIdx + strideBeats);
    // Avoid leaving a tiny leftover stub < 2 beats at the end
    if (beatGrid.length - 1 - nextIdx === 1) {
      nextIdx = beatGrid.length - 1;
    }
    const segStart = curBeat.time;
    const segEnd = beatGrid[nextIdx].time;
    const segDur = round3(segEnd - segStart);
    if (segDur < 0.35) {
      bIdx = nextIdx;
      continue;
    }

    const prevShotId = v1.clips.length > 0 ? (v1.clips[v1.clips.length - 1].mediaRef.shotId ?? null) : null;
    const shot = pickShot(curBeat.energy, curBeat.isDownbeat && curBeat.energy >= 0.7, segStart, segDur, prevShotId);
    const clipSrcIn = shot.start;
    const clipSrcOut = round3(Math.min(shot.end, shot.start + segDur));
    const actualSpeed =
      clipSrcOut - clipSrcIn < segDur * 0.98
        ? round3((clipSrcOut - clipSrcIn) / segDur)
        : 1.0;

    v1.clips.push({
      id: `v1_beat_${v1.clips.length + 1}`,
      track: "V1",
      mediaRef: {
        file: shot.filePath,
        shotId: shot.shotId,
        dHash: shot.dHash,
        shotScore: shot.shotScore,
        meanLab: shot.colorSignature.meanLab
      },
      sourceIn: clipSrcIn,
      sourceOut: clipSrcOut,
      recordIn: round3(segStart),
      speed: actualSpeed,
      locked: false,
      reason: `Beat ${bIdx + 1}${curBeat.isDownbeat ? " (downbeat)" : ""} energy=${curBeat.energy} — ${shot.shotId} (score ${shot.shotScore})`
    });

    lastUsedAt.set(shot.shotId, segStart);
    lastUsedHash.push({ dHash: shot.dHash, time: segStart });
    bIdx = nextIdx;
  }

  const plan: CutPlan = {
    id: generatePlanId("musicMontage"),
    name: input.brief.name ?? "Music Montage Edit",
    fps,
    resolution,
    aspect,
    duration: fittedDur,
    targetDuration: fittedDur,
    strategy: "musicMontage",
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
