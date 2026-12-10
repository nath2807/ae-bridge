import fs from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import sharp from "sharp";
import { callAE } from "../bridge.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { compRefSchema, toolSuccess, toolError } from "./schemas.js";
import { getPreviewDir, waitForStableFile } from "./preview.js";
import {
  normalizeCapturedFrameToDisplaySrgb,
  type CaptureColorSettings
} from "../utils/colorDisplay.js";

const execFileAsync = promisify(execFile);

export interface MotionPairDelta {
  fromTime: number;
  toTime: number;
  deltaPercent: number; // 0 - 100
  status: "frozen" | "smooth" | "fast" | "pop_or_cut";
}

export interface MotionSequenceReport {
  frameCount: number;
  meanMotionPercent: number;
  peakMotionPercent: number;
  motionSmoothnessScore: number; // 0 - 100
  frozenSegments: MotionPairDelta[];
  abruptPops: MotionPairDelta[];
  pairDeltas: MotionPairDelta[];
}

export type ExposureProfile = "darkCinematic" | "balanced" | "brightStudio";

export const EXPOSURE_PROFILES: Record<
  ExposureProfile,
  { minBrightness: number; targetBrightness: number; maxBrightness: number; maxWhiteClipPct: number }
> = {
  darkCinematic: { minBrightness: 28, targetBrightness: 48, maxBrightness: 74, maxWhiteClipPct: 3.0 },
  balanced: { minBrightness: 68, targetBrightness: 98, maxBrightness: 132, maxWhiteClipPct: 4.5 },
  brightStudio: { minBrightness: 122, targetBrightness: 152, maxBrightness: 185, maxWhiteClipPct: 7.0 }
};

/**
 * Computes normalized frame-to-frame motion magnitude (0..100%) across an ordered sequence
 * of image buffers, flagging frozen holds and abrupt jump/flicker pops.
 */
export async function analyzeMotionSequence(
  frames: Array<{ time: number; buffer: Buffer }>
): Promise<MotionSequenceReport> {
  if (frames.length < 2) {
    return {
      frameCount: frames.length,
      meanMotionPercent: 0,
      peakMotionPercent: 0,
      motionSmoothnessScore: 100,
      frozenSegments: [],
      abruptPops: [],
      pairDeltas: []
    };
  }

  // Normalize all frames to compact 160x90 grayscale buffers for ultra-fast optical delta math
  const normalized: Buffer[] = [];
  for (const f of frames) {
    const raw = await sharp(f.buffer).resize(160, 90, { fit: "fill" }).grayscale().raw().toBuffer();
    normalized.push(raw);
  }

  const pairDeltas: MotionPairDelta[] = [];
  const frozenSegments: MotionPairDelta[] = [];
  const abruptPops: MotionPairDelta[] = [];

  for (let i = 1; i < normalized.length; i++) {
    const prev = normalized[i - 1];
    const curr = normalized[i];
    const len = Math.min(prev.length, curr.length);
    let diffSum = 0;
    for (let p = 0; p < len; p++) {
      diffSum += Math.abs(curr[p] - prev[p]);
    }
    const deltaPct = Number(((diffSum / (len * 255)) * 100).toFixed(2));
    let status: MotionPairDelta["status"] = "smooth";
    if (deltaPct < 0.35) status = "frozen";
    else if (deltaPct > 28) status = "pop_or_cut";
    else if (deltaPct > 12) status = "fast";

    const entry: MotionPairDelta = {
      fromTime: frames[i - 1].time,
      toTime: frames[i].time,
      deltaPercent: deltaPct,
      status
    };
    pairDeltas.push(entry);
    if (status === "frozen") frozenSegments.push(entry);
    if (status === "pop_or_cut") abruptPops.push(entry);
  }

  const deltas = pairDeltas.map((d) => d.deltaPercent);
  const meanMotion = deltas.reduce((a, b) => a + b, 0) / deltas.length;
  const peakMotion = Math.max(...deltas);

  // Smoothness score penalizes abrupt pops and excessive dead holds
  const variance =
    deltas.reduce((acc, v) => acc + Math.pow(v - meanMotion, 2), 0) / deltas.length;
  const stdDev = Math.sqrt(variance);
  let score = 100 - abruptPops.length * 18 - Math.max(0, stdDev - 6) * 2.2;
  if (frozenSegments.length === pairDeltas.length) {
    score = 20; // completely static comp
  } else if (frozenSegments.length > pairDeltas.length * 0.5) {
    score -= 15;
  }
  const motionSmoothnessScore = Math.round(Math.max(0, Math.min(100, score)));

  return {
    frameCount: frames.length,
    meanMotionPercent: Number(meanMotion.toFixed(2)),
    peakMotionPercent: Number(peakMotion.toFixed(2)),
    motionSmoothnessScore,
    frozenSegments,
    abruptPops,
    pairDeltas
  };
}

/**
 * Computes a damped exposure scaling factor for 3D scene lights based on frame metrics
 * and the selected artistic exposure profile. Returns `1.0` when already within target range.
 */
export function computeExposureMultiplier(
  metrics: FrameMetrics,
  profile: ExposureProfile = "darkCinematic"
): { factor: number; reason: string; inRange: boolean } {
  const cfg = EXPOSURE_PROFILES[profile];

  // Severe highlight clipping takes priority: pull exposure down smoothly
  if (metrics.clipping.whitePercent > cfg.maxWhiteClipPct) {
    const excess = metrics.clipping.whitePercent - cfg.maxWhiteClipPct;
    const factor = Math.max(0.4, Math.min(0.82, 1 / (1 + excess * 0.045)));
    return {
      factor: Number(factor.toFixed(3)),
      reason: `Highlight clipping (${metrics.clipping.whitePercent}% > ${cfg.maxWhiteClipPct}% max for '${profile}')`,
      inRange: false
    };
  }

  if (metrics.meanBrightness >= cfg.minBrightness && metrics.meanBrightness <= cfg.maxBrightness) {
    return {
      factor: 1.0,
      reason: `Mean brightness (${metrics.meanBrightness}) is already within '${profile}' range [${cfg.minBrightness}..${cfg.maxBrightness}].`,
      inRange: true
    };
  }

  const safeCurrent = Math.max(4, metrics.meanBrightness);
  const rawRatio = cfg.targetBrightness / safeCurrent;
  // Damp ratio with gamma exponent 0.78 to prevent oscillation in 3D PBR lighting
  const damped = Math.pow(rawRatio, 0.78);
  const clamped = Math.max(0.35, Math.min(3.0, damped));
  const dir = clamped > 1 ? "underexposed" : "overexposed";

  return {
    factor: Number(clamped.toFixed(3)),
    reason: `Frame is ${dir} (mean=${metrics.meanBrightness}, target=${cfg.targetBrightness} for '${profile}').`,
    inRange: false
  };
}

export interface FrameMetrics {
  width: number;
  height: number;
  meanBrightness: number; // 0 - 255
  rmsContrast: number; // RMS contrast
  blurScore: number; // Laplacian variance (higher = sharper, < 100 often blurry)
  clipping: {
    blackPercent: number; // percentage of pixels with brightness <= 5
    whitePercent: number; // percentage of pixels with brightness >= 250
  };
  dominantColors: Array<{ r: number; g: number; b: number; percent: number }>;
}

export async function analyzeFrameBuffer(buffer: Buffer): Promise<FrameMetrics> {
  const image = sharp(buffer);
  const metadata = await image.metadata();
  const width = metadata.width || 1920;
  const height = metadata.height || 1080;

  // Extract raw RGB pixels
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const pixelCount = info.width * info.height;
  const channels = info.channels;

  let totalLuminance = 0;
  const luminances: number[] = new Array(pixelCount);
  let blackCount = 0;
  let whiteCount = 0;

  // Color buckets (downsampled 4x4x4 grid)
  const colorBuckets = new Map<number, { r: number; g: number; b: number; count: number }>();

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * channels;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];

    // Standard perceptual luminance formula
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    luminances[i] = lum;
    totalLuminance += lum;

    if (lum <= 5) blackCount++;
    if (lum >= 250) whiteCount++;

    // Color quantization
    const qr = Math.floor(r / 64) * 64 + 32;
    const qg = Math.floor(g / 64) * 64 + 32;
    const qb = Math.floor(b / 64) * 64 + 32;
    const bucketKey = (qr << 16) | (qg << 8) | qb;
    const existing = colorBuckets.get(bucketKey);
    if (existing) {
      existing.count++;
    } else {
      colorBuckets.set(bucketKey, { r: qr, g: qg, b: qb, count: 1 });
    }
  }

  const meanBrightness = totalLuminance / pixelCount;

  // Compute RMS contrast
  let sumSqDiff = 0;
  for (let i = 0; i < pixelCount; i++) {
    const diff = luminances[i] - meanBrightness;
    sumSqDiff += diff * diff;
  }
  const rmsContrast = Math.sqrt(sumSqDiff / pixelCount);

  // Compute Laplacian variance for blur detection on grayscale
  // Simple discrete 3x3 Laplacian filter kernel
  const w = info.width;
  const h = info.height;
  let laplacianSum = 0;
  let laplacianSumSq = 0;
  let edgeCount = 0;

  // Sample interior pixels (skip boundary to avoid bounds check)
  for (let y = 1; y < h - 1; y += 2) {
    for (let x = 1; x < w - 1; x += 2) {
      const idx = y * w + x;
      const center = luminances[idx];
      const top = luminances[idx - w];
      const bottom = luminances[idx + w];
      const left = luminances[idx - 1];
      const right = luminances[idx + 1];

      const lap = Math.abs(top + bottom + left + right - 4 * center);
      laplacianSum += lap;
      laplacianSumSq += lap * lap;
      edgeCount++;
    }
  }

  const lapMean = edgeCount > 0 ? laplacianSum / edgeCount : 0;
  const blurScore = edgeCount > 0 ? Math.round((laplacianSumSq / edgeCount - lapMean * lapMean) * 10) / 10 : 0;

  // Dominant colors (top 3)
  const sortedColors = Array.from(colorBuckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((c) => ({
      r: c.r,
      g: c.g,
      b: c.b,
      percent: Math.round((c.count / pixelCount) * 1000) / 10
    }));

  return {
    width,
    height,
    meanBrightness: Math.round(meanBrightness * 10) / 10,
    rmsContrast: Math.round(rmsContrast * 10) / 10,
    blurScore,
    clipping: {
      blackPercent: Math.round((blackCount / pixelCount) * 1000) / 10,
      whitePercent: Math.round((whiteCount / pixelCount) * 1000) / 10
    },
    dominantColors: sortedColors
  };
}

export function registerVisionTools(server: McpServer): void {
  // 1. ae_measure_frame
  server.tool(
    "ae_measure_frame",
    "Perform optical computer vision analysis on a rendered composition frame: mean brightness, RMS contrast, perceptual blur detection, clipping percentages, and dominant colors.",
    {
      compRef: compRefSchema.optional(),
      time: z.number().min(0).optional().describe("Time in seconds to measure. If omitted, uses current comp playhead time"),
      imagePath: z.string().optional().describe("Optional path to an existing image file on disk to analyze directly")
    },
    async (params) => {
      try {
        let buffer: Buffer;
        let colorSettings: CaptureColorSettings | undefined;
        let colorTransform: unknown = undefined;

        if (params.imagePath && fs.existsSync(params.imagePath)) {
          buffer = await fs.promises.readFile(params.imagePath);
        } else {
          const previewDir = getPreviewDir();
          const randId = Math.random().toString(36).slice(2, 9);
          const outPath = path.join(previewDir, `vision_${Date.now()}_${randId}.png`).replace(/\\/g, "/");

          const cap = (await callAE("ae_preview_frame", {
            compRef: params.compRef,
            time: params.time,
            outputPath: outPath
          })) as { colorSettings?: CaptureColorSettings };
          colorSettings = cap?.colorSettings;

          await waitForStableFile(outPath, 5000);
          const rawBuf = await fs.promises.readFile(outPath);
          const normalized = await normalizeCapturedFrameToDisplaySrgb(rawBuf, colorSettings);
          buffer = normalized.buffer;
          colorTransform = normalized.appliedTransform;
        }

        const metrics = await analyzeFrameBuffer(buffer);
        return toolSuccess({
          time: params.time !== undefined ? params.time : "current_playhead",
          metrics,
          ...(colorSettings ? { colorSettings } : {}),
          ...(colorTransform ? { colorTransform } : {}),
          assessment: {
            exposure: metrics.meanBrightness < 30 ? "underexposed" : metrics.meanBrightness > 220 ? "overexposed" : "normal",
            contrast: metrics.rmsContrast < 25 ? "low_contrast" : metrics.rmsContrast > 70 ? "high_contrast" : "balanced",
            sharpness: metrics.blurScore < 50 ? "blurry_or_flat" : metrics.blurScore < 150 ? "moderate_detail" : "sharp"
          }
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_measure_comp
  server.tool(
    "ae_measure_comp",
    "Evaluate temporal optical stability and dynamic range across multiple sample times of a composition, flagging flicker, clipped frames, and contrast drops.",
    {
      compRef: compRefSchema.optional(),
      sampleCount: z.number().int().min(2).max(20).optional().default(5).describe("Number of sample points across composition duration (default 5)")
    },
    async (params) => {
      try {
        const comp = (await callAE("getComp", { compRef: params.compRef })) as {
          id: number;
          name: string;
          duration: number;
          width: number;
          height: number;
        };

        const count = params.sampleCount || 5;
        const dur = comp.duration || 10;
        const previewDir = getPreviewDir();
        const frameResults: Array<{ time: number; metrics: FrameMetrics }> = [];
        const warnings: string[] = [];

        for (let i = 0; i < count; i++) {
          const t = Math.round((i / (count - 1)) * (dur - 0.05) * 100) / 100;
          const randId = Math.random().toString(36).slice(2, 9);
          const outPath = path.join(previewDir, `vision_comp_${comp.id}_${Date.now()}_${randId}.png`).replace(/\\/g, "/");

          const cap = (await callAE("ae_preview_frame", {
            compRef: { compId: comp.id },
            time: t,
            outputPath: outPath
          })) as { colorSettings?: CaptureColorSettings };

          await waitForStableFile(outPath, 5000);
          const rawBuf = await fs.promises.readFile(outPath);
          const normalized = await normalizeCapturedFrameToDisplaySrgb(rawBuf, cap?.colorSettings);
          const m = await analyzeFrameBuffer(normalized.buffer);
          frameResults.push({ time: t, metrics: m });

          if (m.clipping.whitePercent > 20) {
            warnings.push(`Severe overexposure / blown highlights (${m.clipping.whitePercent}%) at time ${t}s`);
          }
          if (m.clipping.blackPercent > 80) {
            warnings.push(`Pitch black / crushed shadow frame (${m.clipping.blackPercent}%) at time ${t}s`);
          }
          if (m.rmsContrast < 15) {
            warnings.push(`Extremely low visual contrast (${m.rmsContrast}) at time ${t}s`);
          }
        }

        // Compute temporal flicker variance across luminance
        const luminances = frameResults.map((f) => f.metrics.meanBrightness);
        const meanLum = luminances.reduce((a, b) => a + b, 0) / luminances.length;
        const lumVariance =
          luminances.reduce((acc, val) => acc + Math.pow(val - meanLum, 2), 0) / luminances.length;

        if (lumVariance > 1200) {
          warnings.push(`High temporal luminance fluctuation (variance ${Math.round(lumVariance)}) detected across frames`);
        }

        return toolSuccess({
          compName: comp.name,
          sampleCount: count,
          averageBrightness: Math.round(meanLum * 10) / 10,
          luminanceTemporalVariance: Math.round(lumVariance * 10) / 10,
          warnings,
          frames: frameResults
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_preview_motion (v2.0 motion filmstrip, optical flow delta analysis, and optional MP4 micro-clip)
  server.tool(
    "ae_preview_motion",
    "Capture a motion burst across a composition time span, analyze frame-to-frame optical motion deltas (detecting frozen holds, pacing smoothness, and abrupt flicker/pops), render a horizontal motion filmstrip (returned inline as an image), and optionally encode a lightweight MP4 preview clip when FFmpeg is installed.",
    {
      compRef: compRefSchema.optional(),
      startTime: z.number().min(0).optional().describe("Start time in seconds (defaults to 0)"),
      endTime: z.number().positive().optional().describe("End time in seconds (defaults to comp duration)"),
      frameCount: z.number().int().min(4).max(24).optional().default(8).describe("Number of frames to sample in the motion burst (default 8)"),
      thumbWidth: z.number().int().min(120).max(640).optional().default(320).describe("Width of each filmstrip frame in pixels (default 320)"),
      format: z.enum(["strip", "mp4"]).optional().default("strip").describe("Output format: 'strip' (zero-dependency PNG motion filmstrip) or 'mp4' (requires FFmpeg, falls back to strip)"),
      outputPath: z.string().optional().describe("Optional output path for the rendered filmstrip or MP4 clip"),
      fps: z.number().min(2).max(30).optional().default(8).describe("Playback FPS when encoding an MP4 micro-clip (default 8)"),
      includeImage: z.boolean().optional().default(true).describe("Return the motion filmstrip inline as an MCP image payload (default true)")
    },
    async (params) => {
      try {
        const comp = (await callAE("getComp", { compRef: params.compRef })) as {
          id: number;
          name: string;
          duration: number;
          width: number;
          height: number;
        };

        const dur = Math.max(0.2, comp.duration || 5);
        const tStart = Math.max(0, Math.min(dur - 0.05, params.startTime ?? 0));
        const tEnd = Math.max(tStart + 0.05, Math.min(dur - 0.02, params.endTime ?? dur - 0.02));
        const count = params.frameCount ?? 8;
        const thumbW = params.thumbWidth ?? 320;
        const thumbH = Math.max(60, Math.round((thumbW * (comp.height || 1080)) / (comp.width || 1920)));

        const previewDir = getPreviewDir();
        const burstId = `motion_${comp.id}_${Date.now()}`;
        const burstDir = path.join(previewDir, burstId);
        fs.mkdirSync(burstDir, { recursive: true });

        const captured: Array<{ time: number; filePath: string; buffer: Buffer }> = [];
        for (let i = 0; i < count; i++) {
          const frac = count === 1 ? 0 : i / (count - 1);
          const t = Number((tStart + frac * (tEnd - tStart)).toFixed(3));
          const frameFile = path.join(burstDir, `frame_${String(i + 1).padStart(4, "0")}.png`).replace(/\\/g, "/");

          await callAE("ae_preview_frame", {
            compRef: { compId: comp.id },
            time: t,
            outputPath: frameFile
          });
          await waitForStableFile(frameFile, 5000);
          const buf = await fs.promises.readFile(frameFile);
          captured.push({ time: t, filePath: frameFile, buffer: buf });
        }

        const motionReport = await analyzeMotionSequence(
          captured.map((c) => ({ time: c.time, buffer: c.buffer }))
        );

        // Composite horizontal filmstrip PNG via sharp (always zero-dependency)
        const composites: Array<{ input: Buffer; left: number; top: number }> = [];
        for (let i = 0; i < captured.length; i++) {
          const resized = await sharp(captured[i].buffer)
            .resize(thumbW, thumbH, { fit: "cover" })
            .png()
            .toBuffer();
          composites.push({ input: resized, left: i * thumbW, top: 0 });
        }

        const stripBuffer = await sharp({
          create: {
            width: thumbW * captured.length,
            height: thumbH,
            channels: 4,
            background: { r: 8, g: 10, b: 14, alpha: 1 }
          }
        })
          .composite(composites)
          .jpeg({ quality: 84 })
          .toBuffer();

        let savedPath = params.outputPath
          ? validateAllowedPath(params.outputPath)
          : path.join(previewDir, `${burstId}_strip.jpg`);
        let actualFormat: "strip" | "mp4" = "strip";
        let ffmpegWarning: string | null = null;

        if (params.format === "mp4") {
          const mp4Out = savedPath.toLowerCase().endsWith(".mp4")
            ? savedPath
            : path.join(previewDir, `${burstId}.mp4`);
          const ffmpegBin = process.env.FFMPEG_PATH || "ffmpeg";
          try {
            await execFileAsync(
              ffmpegBin,
              [
                "-y",
                "-framerate", String(params.fps ?? 8),
                "-i", path.join(burstDir, "frame_%04d.png"),
                "-vf", `scale=${thumbW * 2}:-2`,
                "-c:v", "libx264",
                "-pix_fmt", "yuv420p",
                "-crf", "24",
                mp4Out
              ],
              { windowsHide: true }
            );
            savedPath = mp4Out;
            actualFormat = "mp4";
          } catch (ffErr: any) {
            ffmpegWarning = `FFmpeg unavailable or failed (${ffErr?.code || ffErr?.message}); saved motion filmstrip JPEG instead.`;
            savedPath = path.join(previewDir, `${burstId}_strip.jpg`);
            fs.writeFileSync(savedPath, stripBuffer);
          }
        } else {
          fs.writeFileSync(savedPath, stripBuffer);
        }

        const payload = {
          compName: comp.name,
          timeRange: { startTime: tStart, endTime: tEnd },
          format: actualFormat,
          outputPath: savedPath,
          ffmpegWarning,
          motion: motionReport
        };

        const content: Array<any> = [{ type: "text", text: JSON.stringify(payload, null, 2) }];
        if (params.includeImage !== false) {
          content.push({
            type: "image",
            data: stripBuffer.toString("base64"),
            mimeType: "image/jpeg"
          });
        }
        return { content };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_auto_expose_3d (v2.0 closed-loop 3D light exposure calibrator)
  server.tool(
    "ae_auto_expose_3d",
    "Closed-loop automated 3D scene exposure calibrator. Captures a frame, measures perceptual luminance and highlight clipping, inspects active 3D lights, and scales scene light intensities toward a target aesthetic profile ('darkCinematic', 'balanced', 'brightStudio'). Supports dryRun preview.",
    {
      compRef: compRefSchema.optional(),
      time: z.number().min(0).optional().describe("Composition timestamp in seconds to evaluate exposure (defaults to comp midpoint)"),
      profile: z.enum(["darkCinematic", "balanced", "brightStudio"]).optional().default("darkCinematic").describe("Target exposure profile (default 'darkCinematic')"),
      maxIterations: z.number().int().min(1).max(4).optional().default(2).describe("Maximum calibration iterations (default 2)"),
      dryRun: z.boolean().optional().default(false).describe("When true, measures exposure and computes recommended multiplier without mutating AE lights")
    },
    async (params) => {
      try {
        const comp = (await callAE("getComp", { compRef: params.compRef })) as {
          id: number;
          name: string;
          duration: number;
        };
        const evalTime = params.time !== undefined ? params.time : Number(((comp.duration || 6) * 0.5).toFixed(2));
        const profile = (params.profile ?? "darkCinematic") as ExposureProfile;
        const maxIter = params.dryRun ? 1 : (params.maxIterations ?? 2);
        const previewDir = getPreviewDir();

        const lightSummary = (await callAE("ae_list_lights_summary", {
          compRef: { compId: comp.id }
        })) as { lightCount: number; lights: Array<any> };

        const iterations: Array<{
          iteration: number;
          meanBrightness: number;
          rmsContrast: number;
          whiteClipPercent: number;
          appliedFactor: number;
          inRange: boolean;
          reason: string;
        }> = [];

        let converged = false;

        for (let iter = 1; iter <= maxIter; iter++) {
          const outPath = path
            .join(previewDir, `auto_expose_${comp.id}_i${iter}_${Date.now()}.png`)
            .replace(/\\/g, "/");

          await callAE("ae_preview_frame", {
            compRef: { compId: comp.id },
            time: evalTime,
            outputPath: outPath
          });
          await waitForStableFile(outPath, 5000);
          const buf = await fs.promises.readFile(outPath);
          const metrics = await analyzeFrameBuffer(buf);
          const rec = computeExposureMultiplier(metrics, profile);

          iterations.push({
            iteration: iter,
            meanBrightness: metrics.meanBrightness,
            rmsContrast: metrics.rmsContrast,
            whiteClipPercent: metrics.clipping.whitePercent,
            appliedFactor: params.dryRun ? rec.factor : rec.inRange ? 1.0 : rec.factor,
            inRange: rec.inRange,
            reason: rec.reason
          });

          if (rec.inRange) {
            converged = true;
            break;
          }

          if (params.dryRun || !lightSummary || lightSummary.lightCount === 0) {
            break;
          }

          await callAE("ae_scale_scene_lights", {
            compRef: { compId: comp.id },
            factor: rec.factor
          });
        }

        return toolSuccess({
          compName: comp.name,
          time: evalTime,
          profile,
          targetRange: EXPOSURE_PROFILES[profile],
          dryRun: !!params.dryRun,
          lightCount: lightSummary?.lightCount ?? 0,
          converged,
          iterations
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
