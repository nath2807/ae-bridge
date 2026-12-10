/**
 * Media Probe & Classifier (B1 — v2.4/v2.5).
 * Runs ffprobe (with pure-Node WAV/image fallback), detects VFR phone footage,
 * and classifies assets into a_roll_candidate, b_roll, music, voiceover, sfx, or still.
 */

import fs from "fs";
import path from "path";
import sharp from "sharp";
import { decodeWavBuffer } from "../audio/dsp.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import {
  computeMediaCacheKey,
  loadUnifiedMediaIndex,
  readMediaArtifact,
  saveUnifiedMediaIndex,
  writeMediaArtifact
} from "./cache.js";
import { runMediaCommand } from "./ffmpeg.js";

export type MediaAssetRole =
  | "a_roll_candidate"
  | "b_roll"
  | "music"
  | "voiceover"
  | "sfx"
  | "still";

export interface MediaProbeInfo {
  cacheKey: string;
  filePath: string;
  fileName: string;
  sizeBytes: number;
  container: string;
  kind: "video" | "audio" | "image";
  role: MediaAssetRole;
  duration: number;
  width: number;
  height: number;
  fps: number;
  avgFps: number;
  isVfr: boolean;
  vfrWarning?: string;
  videoCodec?: string;
  audioCodec?: string;
  audioChannels: number;
  audioSampleRate: number;
  colorPrimaries?: string;
  colorTransfer?: string;
  rotation: number;
  timecode?: string;
  creationTime?: string;
}

const VIDEO_EXTS = new Set([".mp4", ".mov", ".mxf", ".mkv", ".avi", ".webm", ".m4v", ".mts"]);
const AUDIO_EXTS = new Set([".wav", ".mp3", ".aac", ".m4a", ".flac", ".ogg", ".aif", ".aiff"]);
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".tif", ".tiff", ".exr", ".hdr"]);

function parseFraction(raw?: string): number {
  if (!raw || raw === "0/0") return 0;
  const parts = String(raw).split("/");
  if (parts.length === 2) {
    const num = Number(parts[0]);
    const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return Math.round((num / den) * 1000) / 1000;
    }
  }
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

export function classifyMediaRole(info: {
  fileName: string;
  kind: "video" | "audio" | "image";
  duration: number;
  audioChannels: number;
}): MediaAssetRole {
  const low = info.fileName.toLowerCase();
  if (info.kind === "image") return "still";
  if (info.kind === "audio") {
    if (/(sfx|whoosh|hit|riser|boom|click|foley|impact)/i.test(low) || info.duration <= 6) {
      return "sfx";
    }
    if (/(vo|voice|narration|interview|dialog|speech|mic|podcast)/i.test(low) || info.audioChannels === 1) {
      return "voiceover";
    }
    return "music";
  }
  // Video
  if (/(broll|b-roll|b_roll|cutaway|drone|timelapse|aerial|scenic)/i.test(low)) {
    return "b_roll";
  }
  if (/(aroll|a-roll|a_roll|interview|talking|host|speaker|cam_a|cama)/i.test(low)) {
    return "a_roll_candidate";
  }
  if (info.audioChannels > 0 && info.duration >= 5) {
    return "a_roll_candidate";
  }
  return "b_roll";
}

export async function probeMediaFile(
  filePath: string,
  options?: { forceRefresh?: boolean }
): Promise<MediaProbeInfo> {
  const safePath = validateAllowedPath(filePath);
  if (!fs.existsSync(safePath)) {
    throw new Error(`Media file not found: ${safePath}`);
  }
  const cacheKey = computeMediaCacheKey(safePath);
  if (!options?.forceRefresh) {
    const cached = readMediaArtifact<MediaProbeInfo>(cacheKey, "probe");
    if (cached) return cached;
  }

  const stat = fs.statSync(safePath);
  const ext = path.extname(safePath).toLowerCase();
  const fileName = path.basename(safePath);

  // Fast native image probe via sharp
  if (IMAGE_EXTS.has(ext) && ext !== ".exr" && ext !== ".hdr") {
    const meta = await sharp(safePath).metadata();
    const probe: MediaProbeInfo = {
      cacheKey,
      filePath: safePath,
      fileName,
      sizeBytes: stat.size,
      container: ext.slice(1),
      kind: "image",
      role: "still",
      duration: 0,
      width: meta.width ?? 0,
      height: meta.height ?? 0,
      fps: 0,
      avgFps: 0,
      isVfr: false,
      audioChannels: 0,
      audioSampleRate: 0,
      rotation: meta.orientation && meta.orientation >= 5 ? 90 : 0
    };
    writeMediaArtifact(cacheKey, "probe", probe);
    return probe;
  }

  // Fast native WAV probe when file is uncompressed RIFF/WAVE
  if (ext === ".wav") {
    try {
      const buf = fs.readFileSync(safePath);
      const pcm = decodeWavBuffer(buf);
      const numChannels = buf.length >= 24 ? buf.readUInt16LE(22) : 1;
      const probe: MediaProbeInfo = {
        cacheKey,
        filePath: safePath,
        fileName,
        sizeBytes: stat.size,
        container: "wav",
        kind: "audio",
        role: classifyMediaRole({
          fileName,
          kind: "audio",
          duration: pcm.duration,
          audioChannels: numChannels
        }),
        duration: Math.round(pcm.duration * 1000) / 1000,
        width: 0,
        height: 0,
        fps: 0,
        avgFps: 0,
        isVfr: false,
        audioCodec: "pcm",
        audioChannels: numChannels,
        audioSampleRate: pcm.sampleRate,
        rotation: 0
      };
      writeMediaArtifact(cacheKey, "probe", probe);
      return probe;
    } catch {
      // Fall through to ffprobe
    }
  }

  // Run ffprobe
  const res = await runMediaCommand({
    binary: "ffprobe",
    args: [
      "-v", "quiet",
      "-print_format", "json",
      "-show_format",
      "-show_streams",
      safePath
    ],
    action: "ffprobe",
    target: fileName,
    timeoutMs: 30000
  });

  const data = JSON.parse(res.stdout || "{}");
  const streams: any[] = Array.isArray(data.streams) ? data.streams : [];
  const fmt = data.format || {};

  const vStream = streams.find((s) => s.codec_type === "video");
  const aStream = streams.find((s) => s.codec_type === "audio");

  const kind: "video" | "audio" | "image" = vStream
    ? IMAGE_EXTS.has(ext)
      ? "image"
      : "video"
    : "audio";

  const rFps = parseFraction(vStream?.r_frame_rate);
  const avgFps = parseFraction(vStream?.avg_frame_rate) || rFps;
  const isVfr = Boolean(vStream && rFps > 0 && avgFps > 0 && Math.abs(rFps - avgFps) > 0.05);
  const duration = Number(fmt.duration ?? vStream?.duration ?? aStream?.duration ?? 0) || 0;
  const audioChannels = Number(aStream?.channels ?? 0) || 0;
  const audioSampleRate = Number(aStream?.sample_rate ?? 0) || 0;

  let rotation = 0;
  if (vStream?.tags?.rotate) rotation = Number(vStream.tags.rotate) || 0;
  else if (Array.isArray(vStream?.side_data_list)) {
    const rotData = vStream.side_data_list.find((sd: any) => typeof sd.rotation === "number");
    if (rotData) rotation = rotData.rotation;
  }

  const probe: MediaProbeInfo = {
    cacheKey,
    filePath: safePath,
    fileName,
    sizeBytes: stat.size,
    container: String(fmt.format_name || ext.slice(1)),
    kind,
    role: classifyMediaRole({ fileName, kind, duration, audioChannels }),
    duration: Math.round(duration * 1000) / 1000,
    width: Number(vStream?.width ?? 0) || 0,
    height: Number(vStream?.height ?? 0) || 0,
    fps: rFps,
    avgFps,
    isVfr,
    vfrWarning: isVfr
      ? `Variable frame rate detected (nominal ${rFps} fps vs avg ${avgFps} fps). Consider a consented CFR intermediate transcode before final AE render.`
      : undefined,
    videoCodec: vStream?.codec_name,
    audioCodec: aStream?.codec_name,
    audioChannels,
    audioSampleRate,
    colorPrimaries: vStream?.color_primaries,
    colorTransfer: vStream?.color_transfer,
    rotation,
    timecode: fmt?.tags?.timecode ?? vStream?.tags?.timecode,
    creationTime: fmt?.tags?.creation_time
  };

  writeMediaArtifact(cacheKey, "probe", probe);
  return probe;
}

export function discoverMediaFiles(options: {
  folder?: string;
  files?: string[];
  recursive?: boolean;
  kinds?: Array<"video" | "audio" | "image">;
}): string[] {
  const allowedKinds = new Set(options.kinds ?? ["video", "audio", "image"]);
  const allowedExts = new Set<string>();
  if (allowedKinds.has("video")) for (const e of VIDEO_EXTS) allowedExts.add(e);
  if (allowedKinds.has("audio")) for (const e of AUDIO_EXTS) allowedExts.add(e);
  if (allowedKinds.has("image")) for (const e of IMAGE_EXTS) allowedExts.add(e);

  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (options.recursive) walk(full);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (allowedExts.has(ext)) out.push(full);
      }
    }
  };

  if (options.folder) {
    const safeFolder = validateAllowedPath(options.folder);
    if (!fs.existsSync(safeFolder) || !fs.statSync(safeFolder).isDirectory()) {
      throw new Error(`Ingest folder not found: ${safeFolder}`);
    }
    walk(safeFolder);
  }
  for (const f of options.files ?? []) {
    const safeFile = validateAllowedPath(f);
    if (fs.existsSync(safeFile) && fs.statSync(safeFile).isFile()) {
      out.push(safeFile);
    }
  }
  return Array.from(new Set(out)).sort();
}

export async function ingestMediaFiles(options: {
  folder?: string;
  files?: string[];
  recursive?: boolean;
  kinds?: Array<"video" | "audio" | "image">;
}): Promise<{ probes: MediaProbeInfo[]; vfrWarnings: string[] }> {
  const discovered = discoverMediaFiles(options);
  const index = loadUnifiedMediaIndex();
  const probes: MediaProbeInfo[] = [];
  const vfrWarnings: string[] = [];

  for (const f of discovered) {
    const p = await probeMediaFile(f);
    probes.push(p);
    if (p.vfrWarning) vfrWarnings.push(`${p.fileName}: ${p.vfrWarning}`);
    index.files[p.cacheKey] = {
      ...(index.files[p.cacheKey] || {}),
      probe: p,
      analyzedAt: new Date().toISOString()
    };
  }

  saveUnifiedMediaIndex(index);
  return { probes, vfrWarnings };
}
