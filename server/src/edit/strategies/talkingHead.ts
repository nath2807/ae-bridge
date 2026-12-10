/**
 * Strategy 1: `talkingHead` (B5 — v2.4).
 * Keeps speech activity map, removes fillers/false-starts/pauses with 2-frame handles,
 * alternates 100% <-> 112% punch-in on jump cuts, covers topic shifts with keyword-matched B-roll on V2,
 * applies J-cuts (0.3–0.6s audio lead) into new topics, and generates remapped captions on V4.
 */

import { analyzeSpeechCleanup } from "../../media/speech.js";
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

export function buildTalkingHeadPlan(input: StrategyInput): CutPlan {
  const fps = input.brief.fps ?? 24;
  const aspect = input.brief.aspect ?? "16:9";
  const resolution = aspectToResolution(aspect);
  const tracks = createEmptyTracks();
  const v1 = tracks.find((t) => t.id === "V1")!;
  const v2 = tracks.find((t) => t.id === "V2")!;
  const v4 = tracks.find((t) => t.id === "V4")!;
  const a1 = tracks.find((t) => t.id === "A1")!;
  const a4 = tracks.find((t) => t.id === "A4")!;

  const aRollPath = input.aRollFile ?? input.brief.voRef ?? input.shots[0]?.filePath ?? "a_roll.mp4";
  const bRollShots = filterUsableShots(
    input.shots.filter((s) => s.filePath !== aRollPath),
    input.brief.avoid
  );

  const words = input.transcript?.words ?? [];
  const cleanup = analyzeSpeechCleanup(words, { fps, pauseThresholdSec: 0.6, handleFrames: 2 });

  const intervals =
    cleanup.activityIntervals.length > 0
      ? cleanup.activityIntervals
      : [{ start: 0, end: Math.max(4, input.brief.targetDuration ?? 15), words: [] }];

  let cursor = 0;
  let punchedIn = false;
  const usedBRollAt = new Map<string, number>();
  const remappedWords: Array<{ word: string; start: number; end: number }> = [];

  for (let i = 0; i < intervals.length; i++) {
    const iv = intervals[i];
    const dur = round3(Math.max(0.4, iv.end - iv.start));
    const clipId = `v1_sp_${i + 1}`;

    // Alternate punch-in 100% <-> 112% on adjacent A-roll cuts to smooth jump cuts
    const scale: number = i > 0 ? (punchedIn ? 100 : 112) : 100;
    punchedIn = scale > 100;

    // J-cut audio lead 0.35s on topic boundaries (every 3rd interval):
    // extend audio sourceIn earlier by `lead` so A1 starts early AND finishes flush with V1 (zero trailing gap)
    const desiredLead = i > 0 && i % 3 === 0 ? 0.35 : 0;
    const actualLead = desiredLead > 0 ? round3(Math.min(desiredLead, iv.start, cursor)) : 0;
    const audioOffset = actualLead > 0 ? -actualLead : 0;

    v1.clips.push({
      id: clipId,
      track: "V1",
      mediaRef: { file: aRollPath, shotId: `aroll_seg_${i + 1}`, shotScore: 85 },
      sourceIn: round3(iv.start),
      sourceOut: round3(iv.end),
      recordIn: round3(cursor),
      speed: 1,
      transform: { scale, punchIn: scale > 100 },
      audioOffset,
      locked: false,
      reason: `Speech activity segment ${i + 1} (clean of fillers/pauses, scale ${scale}%)`
    });

    a1.clips.push({
      id: `a1_sp_${i + 1}`,
      track: "A1",
      mediaRef: { file: aRollPath, shotId: `aroll_seg_${i + 1}` },
      sourceIn: round3(iv.start - actualLead),
      sourceOut: round3(iv.end),
      recordIn: round3(Math.max(0, cursor - actualLead)),
      speed: 1,
      audioOffset,
      locked: false,
      reason: actualLead > 0 ? `Dialogue J-cut (${actualLead}s lead)` : "Synced A-roll dialogue"
    });

    // Remap kept words to timeline coordinates
    for (const w of iv.words) {
      remappedWords.push({
        word: w.word,
        start: round3(cursor + Math.max(0, w.start - iv.start)),
        end: round3(cursor + Math.max(0.05, w.end - iv.start))
      });
    }

    // Cover jump-cut transition with keyword-matched B-roll on V2 when available
    if (i > 0 && bRollShots.length > 0 && dur >= 1.5) {
      const segmentText = iv.words.map((w) => w.word.toLowerCase()).join(" ");
      const candidate = bRollShots.find((s) => {
        const lastUsed = usedBRollAt.get(s.shotId);
        if (lastUsed !== undefined && cursor - lastUsed < 20) return false;
        const kws = [...(s.tags?.keywords ?? []), ...(s.tags?.subjects ?? [])];
        return kws.some((kw) => kw && segmentText.includes(kw.toLowerCase()));
      }) ?? bRollShots.find((s) => {
        const lastUsed = usedBRollAt.get(s.shotId);
        return lastUsed === undefined || cursor - lastUsed >= 20;
      });

      if (candidate) {
        const bDur = round3(Math.min(candidate.duration, Math.min(3.0, dur * 0.65)));
        if (bDur >= 0.6) {
          v2.clips.push({
            id: `v2_broll_${v2.clips.length + 1}`,
            track: "V2",
            mediaRef: {
              file: candidate.filePath,
              shotId: candidate.shotId,
              dHash: candidate.dHash,
              shotScore: candidate.shotScore,
              meanLab: candidate.colorSignature.meanLab
            },
            sourceIn: candidate.start,
            sourceOut: round3(candidate.start + bDur),
            recordIn: round3(Math.max(0, cursor - 0.15)),
            speed: 1,
            locked: false,
            reason: `B-roll cutaway covering jump cut at ${cursor.toFixed(2)}s (score ${candidate.shotScore})`
          });
          usedBRollAt.set(candidate.shotId, cursor);
        }
      }
    }

    cursor = round3(cursor + dur);
  }

  // Room tone bed under cleaned pauses
  if (cursor > 0) {
    a4.clips.push({
      id: "a4_room_tone",
      track: "A4",
      mediaRef: { file: aRollPath },
      sourceIn: 0,
      sourceOut: round3(Math.min(cursor, 5)),
      recordIn: 0,
      speed: 1,
      gainDb: -32,
      locked: false,
      reason: "Subtle room tone continuity under speech cuts"
    });
  }

  // Remapped captions on V4
  const captions = buildCaptionClipsFromWords(remappedWords, aspect === "9:16" ? "social" : "subtitle");
  for (const cap of captions) {
    v4.clips.push({
      id: cap.id,
      track: "V4",
      mediaRef: { file: "virtual://caption" },
      sourceIn: 0,
      sourceOut: cap.duration,
      recordIn: cap.recordIn,
      speed: 1,
      locked: false,
      caption: { text: cap.text, words: cap.words, style: aspect === "9:16" ? "social" : "subtitle" },
      reason: "Word-aligned remapped dialogue caption"
    });
  }

  const plan: CutPlan = {
    id: generatePlanId("talkingHead"),
    name: input.brief.name ?? "Talking Head Edit",
    fps,
    resolution,
    aspect,
    duration: cursor,
    targetDuration: input.brief.targetDuration,
    strategy: "talkingHead",
    tracks,
    markers: [{ time: 0, label: `Removed ${cleanup.suggestedRemovals.length} fillers/pauses`, kind: "section" }],
    version: 1,
    history: []
  };
  recomputePlanDuration(plan);
  return plan;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
