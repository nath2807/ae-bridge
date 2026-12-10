/**
 * Adobe Premiere Pro Final Cut XML (`xmeml` version 5) Pure-TypeScript Writer (B9 — v2.5).
 * Imports cleanly into Adobe Premiere Pro (File -> Import) preserving video/audio tracks,
 * frame-accurate source in/out, timeline start/end, media file pathurl, and cross-dissolves.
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

function toPremierePathUrl(filePath: string): string {
  if (/^file:\/\//i.test(filePath)) return filePath;
  const resolved = path.resolve(filePath).replace(/\\/g, "/");
  const encoded = resolved
    .split("/")
    .map((seg, i) => (i === 0 && /^[A-Za-z]:$/.test(seg) ? seg.replace(":", "%3a") : encodeURIComponent(seg)))
    .join("/");
  return `file://localhost/${encoded.replace(/^\/+/, "")}`;
}

function secToFrames(sec: number, timebase: number): number {
  return Math.max(0, Math.round(sec * timebase));
}

export function serializeCutPlanToXmeml(plan: CutPlan): string {
  const fps = plan.fps || 24;
  const timebase = Math.round(fps);
  const ntsc = Math.abs(fps - 29.97) < 0.05 || Math.abs(fps - 23.976) < 0.05 ? "TRUE" : "FALSE";
  const [width, height] = plan.resolution;
  const totalFrames = secToFrames(plan.duration, timebase);

  const fileIdByPath = new Map<string, string>();
  const declaredFileIds = new Set<string>();
  let nextFileNum = 1;

  const getFileId = (filePath: string): string => {
    let id = fileIdByPath.get(filePath);
    if (!id) {
      id = `file-${nextFileNum++}`;
      fileIdByPath.set(filePath, id);
    }
    return id;
  };

  const renderFileElement = (clip: CutPlanClip, isAudio: boolean): string => {
    const fileId = getFileId(clip.mediaRef.file);
    if (declaredFileIds.has(fileId)) {
      return `            <file id="${fileId}"/>`;
    }
    declaredFileIds.add(fileId);
    const durFrames = Math.max(secToFrames(clip.sourceOut, timebase), 1);
    return [
      `            <file id="${fileId}">`,
      `              <name>${xmlEscape(path.basename(clip.mediaRef.file))}</name>`,
      `              <pathurl>${xmlEscape(toPremierePathUrl(clip.mediaRef.file))}</pathurl>`,
      `              <rate><timebase>${timebase}</timebase><ntsc>${ntsc}</ntsc></rate>`,
      `              <duration>${durFrames}</duration>`,
      `              <media>`,
      isAudio
        ? `                <audio><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics><channelcount>2</channelcount></audio>`
        : `                <video><samplecharacteristics><width>${width}</width><height>${height}</height></samplecharacteristics></video>`,
      `              </media>`,
      `            </file>`
    ].join("\n");
  };

  const renderTrackXml = (clips: CutPlanClip[], isAudio: boolean): string => {
    const sorted = [...clips]
      .filter((c) => !c.mediaRef.file.startsWith("virtual://"))
      .sort((a, b) => a.recordIn - b.recordIn);
    const items: string[] = [];

    for (const c of sorted) {
      const startF = secToFrames(c.recordIn, timebase);
      const durF = Math.max(1, secToFrames(getClipRecordDuration(c), timebase));
      const endF = startF + durF;
      const inF = secToFrames(c.sourceIn, timebase);
      const outF = Math.max(inF + 1, secToFrames(c.sourceOut, timebase));

      if (c.transitionIn) {
        const transHalf = Math.max(1, Math.round((c.transitionIn.duration * timebase) / 2));
        items.push(
          [
            `          <transitionitem>`,
            `            <start>${Math.max(0, startF - transHalf)}</start>`,
            `            <end>${startF + transHalf}</end>`,
            `            <alignment>center</alignment>`,
            `            <rate><timebase>${timebase}</timebase><ntsc>${ntsc}</ntsc></rate>`,
            `            <effect>`,
            `              <name>Cross Dissolve</name>`,
            `              <effectid>Cross Dissolve</effectid>`,
            `              <effectcategory>Dissolve</effectcategory>`,
            `              <effecttype>transition</effecttype>`,
            `              <mediatype>${isAudio ? "audio" : "video"}</mediatype>`,
            `            </effect>`,
            `          </transitionitem>`
          ].join("\n")
        );
      }

      items.push(
        [
          `          <clipitem id="${xmlEscape(c.id)}">`,
          `            <name>${xmlEscape(c.id)}</name>`,
          `            <enabled>TRUE</enabled>`,
          `            <duration>${outF - inF}</duration>`,
          `            <rate><timebase>${timebase}</timebase><ntsc>${ntsc}</ntsc></rate>`,
          `            <start>${startF}</start>`,
          `            <end>${endF}</end>`,
          `            <in>${inF}</in>`,
          `            <out>${outF}</out>`,
          renderFileElement(c, isAudio),
          `            <comments><mastercomment1>${xmlEscape(c.reason)}</mastercomment1></comments>`,
          `          </clipitem>`
        ].join("\n")
      );
    }

    return [`        <track>`, ...items, `        </track>`].join("\n");
  };

  const videoTracksXml = plan.tracks
    .filter((t) => t.kind === "video" && (t.id === "V1" || t.id === "V2"))
    .map((t) => renderTrackXml(t.clips, false))
    .join("\n");

  const audioTracksXml = plan.tracks
    .filter((t) => t.kind === "audio" && t.clips.some((c) => !c.mediaRef.file.startsWith("virtual://")))
    .map((t) => renderTrackXml(t.clips, true))
    .join("\n");

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE xmeml>`,
    `<xmeml version="5">`,
    `  <sequence id="${xmlEscape(plan.id)}">`,
    `    <name>${xmlEscape(plan.name)}</name>`,
    `    <duration>${totalFrames}</duration>`,
    `    <rate><timebase>${timebase}</timebase><ntsc>${ntsc}</ntsc></rate>`,
    `    <timecode>`,
    `      <rate><timebase>${timebase}</timebase><ntsc>${ntsc}</ntsc></rate>`,
    `      <string>00:00:00:00</string>`,
    `      <frame>0</frame>`,
    `      <displayformat>NDF</displayformat>`,
    `    </timecode>`,
    `    <media>`,
    `      <video>`,
    `        <format>`,
    `          <samplecharacteristics>`,
    `            <rate><timebase>${timebase}</timebase><ntsc>${ntsc}</ntsc></rate>`,
    `            <width>${width}</width>`,
    `            <height>${height}</height>`,
    `            <pixelaspectratio>square</pixelaspectratio>`,
    `          </samplecharacteristics>`,
    `        </format>`,
    videoTracksXml,
    `      </video>`,
    `      <audio>`,
    `        <format><samplecharacteristics><depth>16</depth><samplerate>48000</samplerate></samplecharacteristics></format>`,
    audioTracksXml,
    `      </audio>`,
    `    </media>`,
    `  </sequence>`,
    `</xmeml>`,
    ``
  ].join("\n");
}
