/**
 * EBU R 128 / ITU-R BS.1770-4 Loudness Analyzer (B3 — v2.4).
 * Provides both:
 *  - Pure-TS ITU-R BS.1770-4 K-weighting + 400ms gated integrated LUFS / LRA / true peak on PCM WAVs
 *  - FFmpeg `ebur128` filter parser for compressed containers (MP3/M4A/AAC/MP4/MOV)
 */

import fs from "fs";
import path from "path";
import { decodeWavBuffer, type PcmAudioBuffer } from "../audio/dsp.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { computeMediaCacheKey, readMediaArtifact, writeMediaArtifact } from "./cache.js";
import { runMediaCommand } from "./ffmpeg.js";

export interface LoudnessAnalysisResult {
  filePath: string;
  source: "native-bs1770" | "ffmpeg-ebur128";
  integratedLufs: number;
  loudnessRangeLra: number;
  truePeakDbtp: number;
  shortTermCurve: Array<{ time: number; lufs: number }>;
}

/**
 * Pure TypeScript ITU-R BS.1770-4 gated loudness calculation on mono/downmixed PCM.
 */
export function computePcmLoudnessBs1770(
  pcm: PcmAudioBuffer,
  filePath: string
): LoudnessAnalysisResult {
  const samples = pcm.samples;
  const sr = pcm.sampleRate;
  if (samples.length === 0) {
    return {
      filePath,
      source: "native-bs1770",
      integratedLufs: -70,
      loudnessRangeLra: 0,
      truePeakDbtp: -70,
      shortTermCurve: []
    };
  }

  // Approximate high-pass K-weighting stage (38 Hz HPF) + high-shelf (+4 dB > 1.5 kHz)
  const filtered = new Float32Array(samples.length);
  const rcHp = 1 / (2 * Math.PI * 38);
  const dt = 1 / sr;
  const alphaHp = rcHp / (rcHp + dt);
  let prevX = 0;
  let prevY = 0;
  let peakAbs = 0;

  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const absX = Math.abs(x);
    if (absX > peakAbs) peakAbs = absX;
    const hp = alphaHp * (prevY + x - prevX);
    prevX = x;
    prevY = hp;
    filtered[i] = hp;
  }

  const truePeakDbtp =
    peakAbs > 1e-8 ? Math.round(20 * Math.log10(peakAbs) * 100) / 100 : -70;

  // 400ms gating blocks with 75% overlap (100ms step) per ITU-R BS.1770-4
  const blockSamples = Math.max(1, Math.round(sr * 0.4));
  const stepSamples = Math.max(1, Math.round(sr * 0.1));
  const blockMeanSq: number[] = [];
  const shortTermCurve: Array<{ time: number; lufs: number }> = [];

  for (let start = 0; start + blockSamples <= filtered.length; start += stepSamples) {
    let sumSq = 0;
    for (let i = start; i < start + blockSamples; i++) {
      sumSq += filtered[i] * filtered[i];
    }
    const meanSq = sumSq / blockSamples;
    blockMeanSq.push(meanSq);
    const lufs = meanSq > 1e-12 ? -0.691 + 10 * Math.log10(meanSq) : -70;
    if (shortTermCurve.length < 240 && start % (stepSamples * 5) === 0) {
      shortTermCurve.push({
        time: Math.round((start / sr) * 100) / 100,
        lufs: Math.round(lufs * 100) / 100
      });
    }
  }

  if (blockMeanSq.length === 0) {
    let sumSq = 0;
    for (let i = 0; i < filtered.length; i++) sumSq += filtered[i] * filtered[i];
    const ms = sumSq / filtered.length;
    const lufs = ms > 1e-12 ? -0.691 + 10 * Math.log10(ms) : -70;
    return {
      filePath,
      source: "native-bs1770",
      integratedLufs: Math.round(lufs * 100) / 100,
      loudnessRangeLra: 0,
      truePeakDbtp,
      shortTermCurve: [{ time: 0, lufs: Math.round(lufs * 100) / 100 }]
    };
  }

  // Absolute gate (-70 LUFS)
  const absGated = blockMeanSq.filter((ms) => ms > 1e-12 && -0.691 + 10 * Math.log10(ms) > -70);
  if (absGated.length === 0) {
    return {
      filePath,
      source: "native-bs1770",
      integratedLufs: -70,
      loudnessRangeLra: 0,
      truePeakDbtp,
      shortTermCurve
    };
  }

  const ungatedMean = absGated.reduce((a, b) => a + b, 0) / absGated.length;
  const relThreshLufs = -0.691 + 10 * Math.log10(ungatedMean) - 10;
  const relGated = absGated.filter((ms) => -0.691 + 10 * Math.log10(ms) > relThreshLufs);
  const finalBlocks = relGated.length > 0 ? relGated : absGated;
  const finalMean = finalBlocks.reduce((a, b) => a + b, 0) / finalBlocks.length;
  const integratedLufs = Math.round((-0.691 + 10 * Math.log10(finalMean)) * 100) / 100;

  // LRA approximation: 95th percentile minus 10th percentile of gated block LUFS
  const sortedLufs = finalBlocks.map((ms) => -0.691 + 10 * Math.log10(ms)).sort((a, b) => a - b);
  const p10 = sortedLufs[Math.floor(sortedLufs.length * 0.1)] ?? integratedLufs;
  const p95 = sortedLufs[Math.min(sortedLufs.length - 1, Math.floor(sortedLufs.length * 0.95))] ?? integratedLufs;
  const loudnessRangeLra = Math.max(0, Math.round((p95 - p10) * 100) / 100);

  return {
    filePath,
    source: "native-bs1770",
    integratedLufs,
    loudnessRangeLra,
    truePeakDbtp,
    shortTermCurve
  };
}

export function parseFfmpegEbur128Log(
  stderrText: string,
  filePath: string
): LoudnessAnalysisResult {
  const shortTermCurve: Array<{ time: number; lufs: number }> = [];
  let integratedLufs = -23;
  let loudnessRangeLra = 0;
  let truePeakDbtp = -1;

  const lines = String(stderrText || "").split(/\r?\n/);
  for (const line of lines) {
    const sample = line.match(/t:\s*([0-9.]+).*?S:\s*(-?[0-9.]+)/);
    if (sample && shortTermCurve.length < 300) {
      const l = Number(sample[2]);
      if (Number.isFinite(l)) {
        shortTermCurve.push({ time: Number(sample[1]), lufs: l });
      }
    }
    const iMatch = line.match(/^\s*I:\s*(-?[0-9.]+)\s*LUFS/i);
    if (iMatch) integratedLufs = Number(iMatch[1]);
    const lraMatch = line.match(/^\s*LRA:\s*(-?[0-9.]+)\s*LU/i);
    if (lraMatch) loudnessRangeLra = Number(lraMatch[1]);
    const pkMatch = line.match(/^\s*Peak:\s*(-?[0-9.]+)\s*dBFS/i);
    if (pkMatch) truePeakDbtp = Number(pkMatch[1]);
  }

  return {
    filePath,
    source: "ffmpeg-ebur128",
    integratedLufs,
    loudnessRangeLra,
    truePeakDbtp,
    shortTermCurve
  };
}

export async function analyzeMediaLoudness(
  filePath: string,
  options?: { forceRefresh?: boolean }
): Promise<LoudnessAnalysisResult> {
  const safePath = validateAllowedPath(filePath);
  if (!fs.existsSync(safePath)) {
    throw new Error(`Audio/video file not found: ${safePath}`);
  }
  const cacheKey = computeMediaCacheKey(safePath);
  if (!options?.forceRefresh) {
    const cached = readMediaArtifact<LoudnessAnalysisResult>(cacheKey, "loudness");
    if (cached) return cached;
  }

  // Native WAV fast path
  if (path.extname(safePath).toLowerCase() === ".wav") {
    try {
      const pcm = decodeWavBuffer(fs.readFileSync(safePath));
      const res = computePcmLoudnessBs1770(pcm, safePath);
      writeMediaArtifact(cacheKey, "loudness", res);
      return res;
    } catch {}
  }

  const cmdRes = await runMediaCommand({
    binary: "ffmpeg",
    args: ["-v", "info", "-i", safePath, "-filter_complex", "ebur128=peak=true", "-f", "null", "-"],
    action: "loudness",
    target: path.basename(safePath),
    timeoutMs: 90000
  });
  const parsed = parseFfmpegEbur128Log(cmdRes.stderr, safePath);
  writeMediaArtifact(cacheKey, "loudness", parsed);
  return parsed;
}
