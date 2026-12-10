/**
 * CMX3600 EDL (.edl) Pure-TypeScript Writer (B9 — v2.4/v2.5).
 * Covers V1 + A1/A2 with non-drop-frame SMPTE HH:MM:SS:FF timecodes and <= 8-char reel names.
 */

import path from "path";
import { getClipRecordDuration, type CutPlan } from "../cutPlan.js";

export function secondsToSmpteNdf(seconds: number, fps = 24): string {
  const rate = Math.max(1, Math.round(fps));
  const totalFrames = Math.max(0, Math.round(seconds * rate));
  const ff = totalFrames % rate;
  const totalSec = Math.floor(totalFrames / rate);
  const ss = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const mm = totalMin % 60;
  const hh = Math.floor(totalMin / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

function makeReelName(filePath: string, fallbackIndex: number): string {
  const stem = path
    .basename(filePath, path.extname(filePath))
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (stem.length >= 1) {
    return stem.slice(0, 8).padEnd(8, " ");
  }
  return `REEL${String(fallbackIndex).padStart(4, "0")}`;
}

export function serializeCutPlanToEdl(plan: CutPlan): string {
  const fps = plan.fps || 24;
  const lines: string[] = [
    `TITLE: ${plan.name.toUpperCase().replace(/[^\x20-\x7E]/g, "").slice(0, 64)}`,
    `FCM: NON-DROP FRAME`,
    ``
  ];

  let eventNum = 1;
  const writeTrack = (trackId: "V1" | "A1" | "A2", channelCode: "V" | "A" | "A2") => {
    const clips = [...(plan.tracks.find((t) => t.id === trackId)?.clips ?? [])]
      .filter((c) => !c.mediaRef.file.startsWith("virtual://"))
      .sort((a, b) => a.recordIn - b.recordIn);

    for (const c of clips) {
      const ev = String(eventNum++).padStart(3, "0");
      const reel = makeReelName(c.mediaRef.file, eventNum);
      const recDur = getClipRecordDuration(c);
      const srcIn = secondsToSmpteNdf(c.sourceIn, fps);
      const srcOut = secondsToSmpteNdf(c.sourceOut, fps);
      const recIn = secondsToSmpteNdf(c.recordIn, fps);
      const recOut = secondsToSmpteNdf(c.recordIn + recDur, fps);
      const transCode = c.transitionIn
        ? `D    ${String(Math.max(1, Math.round(c.transitionIn.duration * fps))).padStart(3, "0")}`
        : `C        `;

      lines.push(
        `${ev}  ${reel} ${channelCode.padEnd(5, " ")} ${transCode} ${srcIn} ${srcOut} ${recIn} ${recOut}`
      );
      lines.push(`* FROM CLIP NAME: ${path.basename(c.mediaRef.file)}`);
      if (c.reason) {
        lines.push(`* COMMENT: ${c.reason.replace(/\r?\n/g, " ").slice(0, 120)}`);
      }
      lines.push(``);
    }
  };

  writeTrack("V1", "V");
  writeTrack("A1", "A");
  writeTrack("A2", "A2");

  return lines.join("\n");
}
