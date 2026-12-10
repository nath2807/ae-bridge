/**
 * Apple Final Cut Pro XML (`fcpxml` v1.10) Pure-TypeScript Writer (B9 — v2.5).
 * Converts timeline durations and offsets into exact rational time fractions (`N/Df s`).
 */

import path from "path";
import { getClipRecordDuration, type CutPlan, type CutPlanClip } from "../cutPlan.js";

function xmlEscape(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toFileUrl(filePath: string): string {
  if (/^file:\/\//i.test(filePath)) return filePath;
  const norm = path.resolve(filePath).replace(/\\/g, "/");
  return norm.startsWith("/") ? `file://${norm}` : `file:///${norm}`;
}

/** Formats seconds as an FCPXML rational time string using integer frame counts at fps. */
export function toFcpRationalTime(seconds: number, fps: number): string {
  const den = Math.round(fps * 100);
  const frameStep = 100;
  const frames = Math.max(0, Math.round(seconds * fps));
  const num = frames * frameStep;
  return `${num}/${den}s`;
}

export function serializeCutPlanToFcpxml(plan: CutPlan): string {
  const fps = plan.fps || 24;
  const [width, height] = plan.resolution;
  const frameDur = `100/${Math.round(fps * 100)}s`;

  const assetMap = new Map<string, { id: string; file: string; maxDur: number; hasVideo: boolean; hasAudio: boolean }>();
  let nextAsset = 2;

  const registerClipAsset = (c: CutPlanClip, isAudio: boolean) => {
    if (c.mediaRef.file.startsWith("virtual://")) return null;
    let rec = assetMap.get(c.mediaRef.file);
    if (!rec) {
      rec = {
        id: `r${nextAsset++}`,
        file: c.mediaRef.file,
        maxDur: Math.max(1, c.sourceOut),
        hasVideo: !isAudio,
        hasAudio: true
      };
      assetMap.set(c.mediaRef.file, rec);
    } else {
      rec.maxDur = Math.max(rec.maxDur, c.sourceOut);
      if (!isAudio) rec.hasVideo = true;
    }
    return rec.id;
  };

  for (const t of plan.tracks) {
    for (const c of t.clips) {
      registerClipAsset(c, t.kind === "audio");
    }
  }

  const assetsXml = Array.from(assetMap.values())
    .map(
      (a) =>
        `    <asset id="${a.id}" name="${xmlEscape(path.basename(a.file))}" start="0s" duration="${toFcpRationalTime(a.maxDur, fps)}" hasVideo="${a.hasVideo ? 1 : 0}" hasAudio="${a.hasAudio ? 1 : 0}">\n` +
        `      <media-rep kind="original-media" src="${xmlEscape(toFileUrl(a.file))}"/>\n` +
        `    </asset>`
    )
    .join("\n");

  const v1 = [...(plan.tracks.find((t) => t.id === "V1")?.clips ?? [])]
    .filter((c) => !c.mediaRef.file.startsWith("virtual://"))
    .sort((a, b) => a.recordIn - b.recordIn);

  const spineXml: string[] = [];
  let cursor = 0;
  for (const c of v1) {
    const gap = c.recordIn - cursor;
    if (gap > 0.02) {
      spineXml.push(
        `            <gap name="Gap" offset="${toFcpRationalTime(cursor, fps)}" duration="${toFcpRationalTime(gap, fps)}" start="0s"/>`
      );
    }
    const refId = assetMap.get(c.mediaRef.file)?.id;
    const dur = getClipRecordDuration(c);
    if (refId) {
      spineXml.push(
        `            <asset-clip ref="${refId}" name="${xmlEscape(c.id)}" offset="${toFcpRationalTime(c.recordIn, fps)}" duration="${toFcpRationalTime(dur, fps)}" start="${toFcpRationalTime(c.sourceIn, fps)}" format="r1"/>`
      );
    }
    cursor = Math.max(cursor, c.recordIn + dur);
  }

  // Secondary tracks (V2 lane=+1, A2 lane=-1) attached via spine-level gaps/lanes
  const secondaryClips: string[] = [];
  const v2 = plan.tracks.find((t) => t.id === "V2")?.clips ?? [];
  for (const c of v2) {
    const refId = assetMap.get(c.mediaRef.file)?.id;
    if (!refId) continue;
    secondaryClips.push(
      `            <asset-clip ref="${refId}" lane="1" name="${xmlEscape(c.id)}" offset="${toFcpRationalTime(c.recordIn, fps)}" duration="${toFcpRationalTime(getClipRecordDuration(c), fps)}" start="${toFcpRationalTime(c.sourceIn, fps)}" format="r1"/>`
    );
  }
  const a2 = plan.tracks.find((t) => t.id === "A2")?.clips ?? [];
  for (const c of a2) {
    const refId = assetMap.get(c.mediaRef.file)?.id;
    if (!refId) continue;
    secondaryClips.push(
      `            <asset-clip ref="${refId}" lane="-1" name="${xmlEscape(c.id)}" offset="${toFcpRationalTime(c.recordIn, fps)}" duration="${toFcpRationalTime(getClipRecordDuration(c), fps)}" start="${toFcpRationalTime(c.sourceIn, fps)}"/>`
    );
  }

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE fcpxml>`,
    `<fcpxml version="1.10">`,
    `  <resources>`,
    `    <format id="r1" name="FFVideoFormat${height}p${Math.round(fps)}" frameDuration="${frameDur}" width="${width}" height="${height}"/>`,
    assetsXml,
    `  </resources>`,
    `  <library>`,
    `    <event name="${xmlEscape(plan.name)}">`,
    `      <project name="${xmlEscape(plan.name)}">`,
    `        <sequence format="r1" duration="${toFcpRationalTime(plan.duration, fps)}" tcStart="0s" tcFormat="NDF">`,
    `          <spine>`,
    ...spineXml,
    ...secondaryClips,
    `          </spine>`,
    `        </sequence>`,
    `      </project>`,
    `    </event>`,
    `  </library>`,
    `</fcpxml>`,
    ``
  ].join("\n");
}
