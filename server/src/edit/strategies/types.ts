import type { ShotRecord } from "../../media/visual.js";
import type { TranscriptResult } from "../../media/whisper.js";
import type { MusicAnalysisResult } from "../../media/music.js";
import type { AspectPreset } from "../../design/rules.js";
import type { CutPlan, EditStrategyName } from "../cutPlan.js";

export interface EditBrief {
  name?: string;
  style: EditStrategyName;
  targetDuration?: number;
  fps?: number;
  aspect?: AspectPreset;
  tone?: string;
  mustInclude?: string[];
  avoid?: string[];
  musicRef?: string;
  voRef?: string;
  titleText?: string;
  subtitleText?: string;
  openerTemplate?: string;
  speakerName?: string;
  speakerRole?: string;
}

export interface StrategyInput {
  shots: ShotRecord[];
  transcript?: TranscriptResult;
  music?: MusicAnalysisResult;
  aRollFile?: string;
  brief: EditBrief;
}

export function aspectToResolution(aspect: AspectPreset = "16:9"): [number, number] {
  if (aspect === "9:16") return [1080, 1920];
  if (aspect === "1:1") return [1080, 1080];
  if (aspect === "4:5") return [1080, 1350];
  return [1920, 1080];
}

export function filterUsableShots(shots: ShotRecord[], avoid: string[] = []): ShotRecord[] {
  const avoidLower = avoid.map((s) => s.toLowerCase());
  return shots.filter((s) => {
    if (s.isBlack || s.isFrozen) return false;
    if (s.tags?.usable === false) return false;
    if (s.shotScore < 40) return false;
    const textBag = [
      s.shotId,
      s.filePath,
      ...(s.tags?.keywords ?? []),
      ...(s.tags?.subjects ?? []),
      s.tags?.mood ?? ""
    ]
      .join(" ")
      .toLowerCase();
    for (const bad of avoidLower) {
      if (bad && textBag.includes(bad)) return false;
    }
    return true;
  });
}

export function buildCaptionClipsFromWords(
  words: Array<{ word: string; start: number; end: number }>,
  style: "subtitle" | "social" | "karaoke",
  maxCharsPerLine = style === "social" ? 18 : 42
): Array<{
  id: string;
  recordIn: number;
  duration: number;
  text: string;
  words: Array<{ word: string; start: number; end: number }>;
}> {
  if (words.length === 0) return [];
  const maxWords = style === "social" ? 4 : style === "karaoke" ? 5 : 10;
  const maxDur = style === "social" ? 2.5 : 5.5;
  const minDur = style === "social" ? 0.45 : 0.85;
  const chunks: Array<{
    id: string;
    recordIn: number;
    duration: number;
    text: string;
    words: Array<{ word: string; start: number; end: number }>;
  }> = [];

  let buf: Array<{ word: string; start: number; end: number }> = [];
  const flush = () => {
    if (buf.length === 0) return;
    const start = buf[0].start;
    const end = Math.max(start + minDur, buf[buf.length - 1].end);
    const raw = buf.map((w) => w.word).join(" ");
    // Split into <= 2 balanced lines if exceeding maxCharsPerLine
    let text = raw;
    if (raw.length > maxCharsPerLine && buf.length >= 2) {
      const mid = Math.ceil(buf.length / 2);
      text =
        buf.slice(0, mid).map((w) => w.word).join(" ") +
        "\n" +
        buf.slice(mid).map((w) => w.word).join(" ");
    }
    chunks.push({
      id: `cap_${chunks.length + 1}`,
      recordIn: round3(start),
      duration: round3(end - start),
      text,
      words: [...buf]
    });
    buf = [];
  };

  for (const w of words) {
    const tentative = [...buf, w];
    const joined = tentative.map((x) => x.word).join(" ");
    const span = w.end - (buf[0]?.start ?? w.start);
    const endsSentence = buf.length > 0 && /[.!?]$/.test(buf[buf.length - 1].word);
    if (
      buf.length > 0 &&
      (tentative.length > maxWords ||
        joined.length > maxCharsPerLine * 1.8 ||
        span > maxDur ||
        endsSentence)
    ) {
      flush();
    }
    buf.push(w);
  }
  flush();
  return chunks;
}

export type EditStrategyFn = (input: StrategyInput) => CutPlan;

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
