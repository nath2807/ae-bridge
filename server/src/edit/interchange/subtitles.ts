/**
 * SRT & WebVTT Subtitle Writers (B7 & B9 — v2.5).
 * Exports V4 captions from a CutPlan (or raw caption cues) to standard .srt and .vtt files.
 */

import { getClipRecordDuration, type CutPlan } from "../cutPlan.js";

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

function formatTime(seconds: number, decimalSep: "," | "."): string {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  return (
    String(hh).padStart(2, "0") +
    ":" +
    String(mm).padStart(2, "0") +
    ":" +
    String(ss).padStart(2, "0") +
    decimalSep +
    String(ms).padStart(3, "0")
  );
}

export function extractCaptionsFromCutPlan(plan: CutPlan): SubtitleCue[] {
  const v4 = plan.tracks.find((t) => t.id === "V4")?.clips ?? [];
  return [...v4]
    .filter((c) => Boolean(c.caption?.text))
    .sort((a, b) => a.recordIn - b.recordIn)
    .map((c) => ({
      start: c.recordIn,
      end: Math.round((c.recordIn + getClipRecordDuration(c)) * 1000) / 1000,
      text: c.caption!.text
    }));
}

export function serializeCuesToSrt(cues: SubtitleCue[]): string {
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  const blocks = sorted.map(
    (c, idx) =>
      `${idx + 1}\n${formatTime(c.start, ",")} --> ${formatTime(c.end, ",")}\n${c.text.trim()}`
  );
  return blocks.join("\n\n") + (blocks.length > 0 ? "\n" : "");
}

export function serializeCuesToVtt(cues: SubtitleCue[]): string {
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  const blocks = sorted.map(
    (c, idx) =>
      `${idx + 1}\n${formatTime(c.start, ".")} --> ${formatTime(c.end, ".")}\n${c.text.trim()}`
  );
  return "WEBVTT\n\n" + blocks.join("\n\n") + (blocks.length > 0 ? "\n" : "");
}
