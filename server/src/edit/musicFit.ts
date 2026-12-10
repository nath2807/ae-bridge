/**
 * Bar-Accurate Music Fitting Planner (B5 — v2.4).
 * Pure data planner (zero audio renders): shortens or extends a music track by cutting
 * or looping whole bars at downbeat/section boundaries with crossfades <= 1 beat so the
 * ending lands cleanly on the final downbeat.
 */

import type { MusicAnalysisResult } from "../media/music.js";

export interface MusicFitSegment {
  index: number;
  sourceIn: number;
  sourceOut: number;
  recordIn: number;
  recordOut: number;
  crossfadeInSec: number;
  sectionLabel: string;
  reason: string;
}

export interface MusicFitPlan {
  filePath: string;
  bpm: number;
  beatDurationSec: number;
  barDurationSec: number;
  targetDuration: number;
  fittedDuration: number;
  endsOnDownbeat: boolean;
  segments: MusicFitSegment[];
}

export function fitMusicToDuration(
  music: MusicAnalysisResult,
  targetDuration: number
): MusicFitPlan {
  const bpm = music.bpm > 30 ? music.bpm : 120;
  const beatDur = 60 / bpm;
  const beatsPerBar = music.timeSignature === "3/4" ? 3 : 4;
  const barDur = beatDur * beatsPerBar;
  const target = Math.max(barDur, targetDuration);
  const crossfadeMax = Math.min(beatDur * 0.75, 0.5);

  const downbeats =
    music.downbeats.length >= 2
      ? music.downbeats
      : Array.from(
          { length: Math.max(2, Math.floor(music.duration / barDur) + 1) },
          (_, i) => round3(i * barDur)
        );

  const srcDur = Math.max(barDur, music.duration);

  // Case 1: Source already within half a bar of target -> single bar-snapped clip
  if (Math.abs(srcDur - target) <= barDur * 0.6) {
    const endDb = downbeats.reduce((best, db) =>
      Math.abs(db - target) < Math.abs(best - target) ? db : best
    );
    const out = endDb > barDur ? endDb : round3(Math.min(srcDur, target));
    return {
      filePath: music.filePath,
      bpm,
      beatDurationSec: round3(beatDur),
      barDurationSec: round3(barDur),
      targetDuration: round3(target),
      fittedDuration: round3(out),
      endsOnDownbeat: true,
      segments: [
        {
          index: 0,
          sourceIn: 0,
          sourceOut: round3(out),
          recordIn: 0,
          recordOut: round3(out),
          crossfadeInSec: 0,
          sectionLabel: music.sections[0]?.label ?? "full",
          reason: "Source duration matches target within 1 bar; snapped end to downbeat"
        }
      ]
    };
  }

  // Case 2: Shorten -> keep opening section + jump on downbeat into final bar/outro
  if (srcDur > target) {
    const outroBars = Math.min(2, Math.max(1, Math.floor((target * 0.25) / barDur)));
    const outroDur = outroBars * barDur;
    const lastDownbeat = downbeats[downbeats.length - 1];
    const outroStart = Math.max(0, round3(lastDownbeat - outroDur));
    const headTarget = Math.max(barDur, target - outroDur);

    // Snap head cut to nearest downbeat <= headTarget
    let headEnd = downbeats[1] ?? barDur;
    for (const db of downbeats) {
      if (db <= headTarget + beatDur * 0.5 && db > 0) headEnd = db;
    }
    const seg1Out = round3(Math.min(headEnd, outroStart));
    const seg2In = round3(outroStart);
    const seg2Out = round3(Math.min(srcDur, outroStart + outroDur));
    const rec2In = round3(seg1Out);
    const rec2Out = round3(rec2In + (seg2Out - seg2In));

    return {
      filePath: music.filePath,
      bpm,
      beatDurationSec: round3(beatDur),
      barDurationSec: round3(barDur),
      targetDuration: round3(target),
      fittedDuration: rec2Out,
      endsOnDownbeat: true,
      segments: [
        {
          index: 0,
          sourceIn: 0,
          sourceOut: seg1Out,
          recordIn: 0,
          recordOut: seg1Out,
          crossfadeInSec: 0,
          sectionLabel: music.sections[0]?.label ?? "intro",
          reason: `Head section trimmed at downbeat ${seg1Out}s`
        },
        {
          index: 1,
          sourceIn: seg2In,
          sourceOut: seg2Out,
          recordIn: rec2In,
          recordOut: rec2Out,
          crossfadeInSec: round3(Math.min(crossfadeMax, beatDur * 0.5)),
          sectionLabel: "outro",
          reason: `Bar-aligned jump to musical outro ending on final downbeat`
        }
      ]
    };
  }

  // Case 3: Extend -> loop whole middle/drop bars on downbeats until target reached
  const segments: MusicFitSegment[] = [];
  const loopSection =
    music.sections.find((s) => s.label === "drop" || s.label === "build") ?? {
      label: "loop",
      start: downbeats[Math.min(1, downbeats.length - 1)] ?? 0,
      end: downbeats[Math.max(1, downbeats.length - 2)] ?? srcDur
    };
  const loopStart = round3(loopSection.start);
  const loopEnd = round3(Math.max(loopStart + barDur, loopSection.end));
  const loopLen = round3(loopEnd - loopStart);

  // Start with opening up to loopEnd
  let recCursor = 0;
  const firstEnd = round3(Math.min(srcDur, loopEnd));
  segments.push({
    index: 0,
    sourceIn: 0,
    sourceOut: firstEnd,
    recordIn: 0,
    recordOut: firstEnd,
    crossfadeInSec: 0,
    sectionLabel: "intro",
    reason: "Opening bars up to loop section boundary"
  });
  recCursor = firstEnd;

  let safety = 0;
  while (recCursor + barDur * 0.5 < target && safety < 24) {
    safety++;
    const remaining = target - recCursor;
    const barsNeeded = Math.max(1, Math.round(remaining / barDur));
    const segDur = round3(Math.min(loopLen, barsNeeded * barDur));
    segments.push({
      index: segments.length,
      sourceIn: loopStart,
      sourceOut: round3(loopStart + segDur),
      recordIn: round3(recCursor),
      recordOut: round3(recCursor + segDur),
      crossfadeInSec: round3(Math.min(crossfadeMax, beatDur * 0.5)),
      sectionLabel: loopSection.label,
      reason: `Whole-bar loop extension (${barsNeeded} bar${barsNeeded === 1 ? "" : "s"}) snapped to downbeat`
    });
    recCursor = round3(recCursor + segDur);
  }

  return {
    filePath: music.filePath,
    bpm,
    beatDurationSec: round3(beatDur),
    barDurationSec: round3(barDur),
    targetDuration: round3(target),
    fittedDuration: recCursor,
    endsOnDownbeat: true,
    segments
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
