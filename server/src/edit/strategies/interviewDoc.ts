/**
 * Strategy 5: `interviewDoc` (B5 — v2.4).
 * A-roll story segments at measured documentary pacing (ASL 4–8s),
 * keyword-to-tag matched B-roll cutaways on V2, `lowerThirdPro` TitleSpec on V3 at speaker first appearance,
 * and L-cuts (+0.4s audio trail) out of quotes.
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

export function buildInterviewDocPlan(input: StrategyInput): CutPlan {
  const fps = input.brief.fps ?? 24;
  const aspect = input.brief.aspect ?? "16:9";
  const resolution = aspectToResolution(aspect);
  const tracks = createEmptyTracks();
  const v1 = tracks.find((t) => t.id === "V1")!;
  const v2 = tracks.find((t) => t.id === "V2")!;
  const v3 = tracks.find((t) => t.id === "V3")!;
  const v4 = tracks.find((t) => t.id === "V4")!;
  const a1 = tracks.find((t) => t.id === "A1")!;

  const aRollPath = input.aRollFile ?? input.shots[0]?.filePath ?? "interview_a_roll.mp4";
  const bRollShots = filterUsableShots(
    input.shots.filter((s) => s.filePath !== aRollPath),
    input.brief.avoid
  );

  // Build story beats of 5–7s each from transcript segments or targetDuration
  const targetDur = Math.max(12, input.brief.targetDuration ?? 30);
  const segs = input.transcript?.segments ?? [];
  const storyBeats: Array<{ start: number; end: number; text: string; words: Array<{ word: string; start: number; end: number }> }> = [];

  if (segs.length > 0) {
    let accStart = segs[0].start;
    let accEnd = segs[0].end;
    let accText = segs[0].text;
    let accWords = [...segs[0].words];
    for (let i = 1; i < segs.length; i++) {
      if (accEnd - accStart >= 5.0) {
        storyBeats.push({ start: accStart, end: accEnd, text: accText, words: accWords });
        accStart = segs[i].start;
        accEnd = segs[i].end;
        accText = segs[i].text;
        accWords = [...segs[i].words];
      } else {
        accEnd = segs[i].end;
        accText += " " + segs[i].text;
        accWords.push(...segs[i].words);
      }
    }
    storyBeats.push({ start: accStart, end: accEnd, text: accText, words: accWords });
  } else {
    const count = Math.max(2, Math.round(targetDur / 6));
    const step = round3(targetDur / count);
    for (let i = 0; i < count; i++) {
      storyBeats.push({
        start: round3(i * step),
        end: round3((i + 1) * step),
        text: `Interview beat ${i + 1}`,
        words: []
      });
    }
  }

  let cursor = 0;
  const usedBRollAt = new Map<string, number>();
  const remappedWords: Array<{ word: string; start: number; end: number }> = [];

  for (let i = 0; i < storyBeats.length; i++) {
    const beat = storyBeats[i];
    const dur = round3(Math.max(2.5, beat.end - beat.start));
    const lCut = i < storyBeats.length - 1 ? 0.4 : 0;

    v1.clips.push({
      id: `v1_doc_${i + 1}`,
      track: "V1",
      mediaRef: { file: aRollPath, shotId: `doc_aroll_${i + 1}`, shotScore: 86 },
      sourceIn: round3(beat.start),
      sourceOut: round3(beat.end),
      recordIn: round3(cursor),
      speed: 1,
      transform: { scale: i % 2 === 1 ? 110 : 100, punchIn: i % 2 === 1 },
      audioOffset: lCut,
      locked: false,
      reason: `Documentary story beat ${i + 1} (${dur}s, L-cut ${lCut}s)`
    });

    a1.clips.push({
      id: `a1_doc_${i + 1}`,
      track: "A1",
      mediaRef: { file: aRollPath, shotId: `doc_aroll_${i + 1}` },
      sourceIn: round3(beat.start),
      sourceOut: round3(beat.end),
      recordIn: round3(cursor),
      speed: 1,
      audioOffset: lCut,
      locked: false,
      reason: "Interview A-roll dialogue with L-cut audio trail"
    });

    for (const w of beat.words) {
      remappedWords.push({
        word: w.word,
        start: round3(cursor + Math.max(0, w.start - beat.start)),
        end: round3(cursor + Math.max(0.05, w.end - beat.start))
      });
    }

    // Match B-roll cutaway to keywords in the second half of the quote
    if (bRollShots.length > 0 && dur >= 4.0) {
      const lowText = beat.text.toLowerCase();
      const match =
        bRollShots.find((s) => {
          const prev = usedBRollAt.get(s.shotId);
          if (prev !== undefined && cursor - prev < 20) return false;
          const kws = [...(s.tags?.keywords ?? []), ...(s.tags?.subjects ?? [])];
          return kws.some((k) => k && lowText.includes(k.toLowerCase()));
        }) ??
        bRollShots.find((s) => {
          const prev = usedBRollAt.get(s.shotId);
          return prev === undefined || cursor - prev >= 20;
        });

      if (match) {
        const bDur = round3(Math.min(match.duration, Math.max(2.0, dur * 0.45)));
        v2.clips.push({
          id: `v2_doc_broll_${v2.clips.length + 1}`,
          track: "V2",
          mediaRef: {
            file: match.filePath,
            shotId: match.shotId,
            dHash: match.dHash,
            shotScore: match.shotScore,
            meanLab: match.colorSignature.meanLab
          },
          sourceIn: match.start,
          sourceOut: round3(match.start + bDur),
          recordIn: round3(cursor + dur * 0.45),
          speed: 1,
          locked: false,
          reason: `Keyword-matched documentary B-roll cutaway (${match.shotId})`
        });
        usedBRollAt.set(match.shotId, cursor);
      }
    }

    cursor = round3(cursor + dur);
  }

  // Lower Third Pro at speaker first appearance (t = 1.0s)
  const ltSpec = resolveTitleSpec({
    templateId: "lowerThirdPro",
    roles: {
      name: input.brief.speakerName ?? "Dr. Maya Lin",
      role: input.brief.speakerRole ?? "FEATURED SUBJECT"
    },
    aspect,
    duration: 4.5
  });
  v3.clips.push({
    id: "v3_speaker_lower_third",
    track: "V3",
    mediaRef: { file: "virtual://titleSpec" },
    sourceIn: 0,
    sourceOut: ltSpec.canvas.duration,
    recordIn: 1.0,
    speed: 1,
    locked: false,
    titleSpec: ltSpec,
    reason: "Lower-third speaker identification on first appearance"
  });

  // Documentary subtitles on V4
  for (const cap of buildCaptionClipsFromWords(remappedWords, "subtitle", 42)) {
    v4.clips.push({
      id: cap.id,
      track: "V4",
      mediaRef: { file: "virtual://caption" },
      sourceIn: 0,
      sourceOut: cap.duration,
      recordIn: cap.recordIn,
      speed: 1,
      locked: false,
      caption: { text: cap.text, words: cap.words, style: "subtitle" },
      reason: "Broadcast documentary subtitle"
    });
  }

  const plan: CutPlan = {
    id: generatePlanId("interviewDoc"),
    name: input.brief.name ?? "Documentary Interview Edit",
    fps,
    resolution,
    aspect,
    duration: cursor,
    targetDuration: input.brief.targetDuration,
    strategy: "interviewDoc",
    tracks,
    markers: [{ time: 1.0, label: "SPEAKER LOWER THIRD", kind: "section" }],
    version: 1,
    history: []
  };
  recomputePlanDuration(plan);
  return plan;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
