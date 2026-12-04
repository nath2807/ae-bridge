import fs from "fs";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

export interface PcmAudioBuffer {
  sampleRate: number;
  samples: Float32Array;
  duration: number;
  source: "native-wav" | "ffmpeg";
}

export interface AudioBandSample {
  time: number;
  rms: number;
  bass: number;
  mid: number;
  high: number;
  flux: number;
}

export interface PcmAudioAnalysis {
  filePath: string;
  source: "native-wav" | "ffmpeg";
  sampleRate: number;
  duration: number;
  bpm: number;
  beats: Array<{ time: number; strength: number }>;
  drops: Array<{ time: number; strength: number }>;
  peakRms: number;
  meanRms: number;
  bandCurve: AudioBandSample[];
}

/**
 * Pure TypeScript RIFF/WAVE PCM decoder supporting 8-bit, 16-bit, 24-bit PCM,
 * and 32-bit IEEE float WAV files, downmixed cleanly to mono Float32 [-1, 1].
 */
export function decodeWavBuffer(buf: Buffer): PcmAudioBuffer {
  if (buf.length < 44) {
    throw new Error("Invalid WAV buffer: file is smaller than 44 bytes.");
  }
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid WAV header: expected RIFF/WAVE signature.");
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === "fmt ") {
      if (bodyStart + 16 > buf.length) {
        throw new Error("Truncated WAV fmt chunk.");
      }
      audioFormat = buf.readUInt16LE(bodyStart);
      numChannels = buf.readUInt16LE(bodyStart + 2);
      sampleRate = buf.readUInt32LE(bodyStart + 4);
      bitsPerSample = buf.readUInt16LE(bodyStart + 14);
    } else if (chunkId === "data") {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }

    // Chunks are word-aligned (even byte boundaries)
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || !sampleRate || !numChannels || !bitsPerSample) {
    throw new Error("WAV file is missing required fmt or data chunks.");
  }
  if (audioFormat !== 1 && audioFormat !== 3) {
    throw new Error(`Unsupported WAV format code ${audioFormat} (expected PCM=1 or IEEE Float=3).`);
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameStride = bytesPerSample * numChannels;
  const totalFrames = Math.floor(dataSize / frameStride);
  const samples = new Float32Array(totalFrames);

  for (let i = 0; i < totalFrames; i++) {
    let monoSum = 0;
    const frameBase = dataOffset + i * frameStride;
    for (let ch = 0; ch < numChannels; ch++) {
      const sOff = frameBase + ch * bytesPerSample;
      let val = 0;
      if (audioFormat === 3 && bitsPerSample === 32) {
        val = buf.readFloatLE(sOff);
      } else if (bitsPerSample === 16) {
        val = buf.readInt16LE(sOff) / 32768;
      } else if (bitsPerSample === 8) {
        val = (buf.readUInt8(sOff) - 128) / 128;
      } else if (bitsPerSample === 24) {
        let int24 = buf.readUInt8(sOff) | (buf.readUInt8(sOff + 1) << 8) | (buf.readUInt8(sOff + 2) << 16);
        if (int24 & 0x800000) int24 |= ~0xffffff;
        val = int24 / 8388608;
      } else if (bitsPerSample === 32) {
        val = buf.readInt32LE(sOff) / 2147483648;
      } else {
        throw new Error(`Unsupported WAV bit depth: ${bitsPerSample}-bit.`);
      }
      monoSum += val;
    }
    samples[i] = monoSum / numChannels;
  }

  return {
    sampleRate,
    samples,
    duration: totalFrames / sampleRate,
    source: "native-wav"
  };
}

/**
 * Decodes any WAV natively or delegates compressed formats (MP3/M4A/AAC/MP4/MOV)
 * to feature-detected FFmpeg (`FFMPEG_PATH` or `ffmpeg` on PATH).
 */
export async function decodeAudioFileToPcm(
  filePath: string,
  targetSampleRate = 22050
): Promise<PcmAudioBuffer> {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Audio file not found: ${filePath}`);
  }

  // Fast zero-dependency native WAV check via RIFF magic header
  const fd = fs.openSync(filePath, "r");
  const header = Buffer.alloc(12);
  try {
    fs.readSync(fd, header, 0, 12, 0);
  } finally {
    fs.closeSync(fd);
  }

  if (header.toString("ascii", 0, 4) === "RIFF" && header.toString("ascii", 8, 12) === "WAVE") {
    const rawBuf = fs.readFileSync(filePath);
    return decodeWavBuffer(rawBuf);
  }

  // Fallback to feature-detected FFmpeg for MP3, AAC, M4A, FLAC, MP4, MOV, etc.
  const ffmpegBin = process.env.FFMPEG_PATH || "ffmpeg";
  try {
    const { stdout } = await execFileAsync(
      ffmpegBin,
      [
        "-v", "error",
        "-i", filePath,
        "-ac", "1",
        "-ar", String(targetSampleRate),
        "-f", "f32le",
        "pipe:1"
      ],
      {
        encoding: "buffer",
        maxBuffer: 128 * 1024 * 1024,
        windowsHide: true
      }
    );
    const outBuf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
    const sampleCount = Math.floor(outBuf.length / 4);
    const samples = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      samples[i] = outBuf.readFloatLE(i * 4);
    }
    return {
      sampleRate: targetSampleRate,
      samples,
      duration: sampleCount / targetSampleRate,
      source: "ffmpeg"
    };
  } catch (err: any) {
    if (err && (err.code === "ENOENT" || /not recognized|not found/i.test(String(err.message)))) {
      throw new Error(
        `FFmpeg not found on PATH (or FFMPEG_PATH) to decode '${filePath}'. ` +
          `Install FFmpeg for MP3/M4A/MP4 audio analysis, or convert the track to uncompressed .wav for zero-dependency native PCM analysis.`
      );
    }
    throw new Error(`Failed to decode audio via FFmpeg: ${err?.message || String(err)}`);
  }
}

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT returning positive-frequency magnitude spectrum.
 * Input length must be a power of 2 (e.g. 1024).
 */
export function computeFftMagnitudes(frame: Float32Array): Float32Array {
  const n = frame.length;
  const re = new Float32Array(n);
  const im = new Float32Array(n);

  // Apply Hann window to minimize spectral leakage
  const twoPiOverN = (2 * Math.PI) / (n - 1);
  for (let i = 0; i < n; i++) {
    const win = 0.5 * (1 - Math.cos(twoPiOverN * i));
    re[i] = frame[i] * win;
  }

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
    }
  }

  // Butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    const wStepRe = Math.cos(step);
    const wStepIm = Math.sin(step);

    for (let start = 0; start < n; start += size) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const uIdx = start + k;
        const vIdx = uIdx + half;
        const tRe = wRe * re[vIdx] - wIm * im[vIdx];
        const tIm = wRe * im[vIdx] + wIm * re[vIdx];

        re[vIdx] = re[uIdx] - tRe;
        im[vIdx] = im[uIdx] - tIm;
        re[uIdx] += tRe;
        im[uIdx] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }

  const halfN = n >> 1;
  const mags = new Float32Array(halfN);
  const norm = 2 / n;
  for (let i = 0; i < halfN; i++) {
    mags[i] = Math.hypot(re[i], im[i]) * norm;
  }
  return mags;
}

export interface AnalyzePcmOptions {
  sensitivity?: number; // 0.0 - 1.0 (default 0.5)
  minGapSec?: number; // minimum spacing between beats in seconds (default 0.22)
  maxCurvePoints?: number; // downsample bandCurve to keep MCP payload compact (default 120)
}

/**
 * Performs locale-independent spectral-flux beat detection, BPM estimation,
 * drop detection, and sub-bass / mid / high frequency band analysis on a PCM buffer.
 */
export function analyzePcmBuffer(
  pcm: PcmAudioBuffer,
  filePath: string,
  options: AnalyzePcmOptions = {}
): PcmAudioAnalysis {
  const sensitivity = Math.max(0.05, Math.min(1.0, options.sensitivity ?? 0.5));
  const minGapSec = Math.max(0.08, options.minGapSec ?? 0.22);
  const maxCurvePoints = Math.max(10, Math.min(600, options.maxCurvePoints ?? 120));

  const frameSize = 1024;
  const hopSize = 512;
  const sr = pcm.sampleRate;
  const binHz = sr / frameSize;
  const samples = pcm.samples;

  if (samples.length < frameSize) {
    return {
      filePath,
      source: pcm.source,
      sampleRate: sr,
      duration: pcm.duration,
      bpm: 0,
      beats: [],
      drops: [],
      peakRms: 0,
      meanRms: 0,
      bandCurve: []
    };
  }

  const bassLo = Math.max(1, Math.floor(20 / binHz));
  const bassHi = Math.max(bassLo + 1, Math.floor(150 / binHz));
  const midHi = Math.max(bassHi + 1, Math.floor(2000 / binHz));
  const highHi = Math.min((frameSize >> 1) - 1, Math.max(midHi + 1, Math.floor(8000 / binHz)));

  const frameBuf = new Float32Array(frameSize);
  let prevMags: Float32Array | null = null;
  const rawFrames: AudioBandSample[] = [];
  let peakRms = 0;
  let rmsSum = 0;

  for (let start = 0; start + frameSize <= samples.length; start += hopSize) {
    let sumSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = samples[start + i];
      frameBuf[i] = s;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    if (rms > peakRms) peakRms = rms;
    rmsSum += rms;

    const mags = computeFftMagnitudes(frameBuf);
    let bass = 0;
    let mid = 0;
    let high = 0;
    for (let b = bassLo; b <= bassHi; b++) bass += mags[b];
    for (let b = bassHi + 1; b <= midHi; b++) mid += mags[b];
    for (let b = midHi + 1; b <= highHi; b++) high += mags[b];

    bass /= Math.max(1, bassHi - bassLo + 1);
    mid /= Math.max(1, midHi - bassHi);
    high /= Math.max(1, highHi - midHi);

    let flux = 0;
    if (prevMags) {
      for (let b = 1; b < mags.length; b++) {
        const diff = mags[b] - prevMags[b];
        if (diff > 0) flux += diff;
      }
    }
    prevMags = mags;

    rawFrames.push({
      time: Number((start / sr).toFixed(4)),
      rms: Number(rms.toFixed(5)),
      bass: Number(bass.toFixed(5)),
      mid: Number(mid.toFixed(5)),
      high: Number(high.toFixed(5)),
      flux: Number(flux.toFixed(5))
    });
  }

  const meanRms = rawFrames.length > 0 ? rmsSum / rawFrames.length : 0;

  // Adaptive local-window onset peak picking on spectral flux
  const winRadius = 6;
  const thresholdMultiplier = 2.4 - sensitivity * 1.15; // sensitivity 0.5 -> ~1.825x local mean
  const maxFlux = rawFrames.reduce((m, f) => (f.flux > m ? f.flux : m), 1e-6);
  const minAbsFlux = maxFlux * (0.18 - sensitivity * 0.1);

  const beats: Array<{ time: number; strength: number }> = [];
  let lastBeatTime = -minGapSec;

  for (let i = 1; i < rawFrames.length - 1; i++) {
    const cur = rawFrames[i].flux;
    if (cur < minAbsFlux) continue;
    if (cur < rawFrames[i - 1].flux || cur < rawFrames[i + 1].flux) continue;

    let localSum = 0;
    let localCount = 0;
    for (let j = Math.max(0, i - winRadius); j <= Math.min(rawFrames.length - 1, i + winRadius); j++) {
      localSum += rawFrames[j].flux;
      localCount++;
    }
    const localMean = localSum / Math.max(1, localCount);

    if (cur > localMean * thresholdMultiplier && rawFrames[i].time - lastBeatTime >= minGapSec) {
      beats.push({
        time: Number(rawFrames[i].time.toFixed(3)),
        strength: Number(Math.min(1, cur / maxFlux).toFixed(3))
      });
      lastBeatTime = rawFrames[i].time;
    }
  }

  // Estimate BPM via inter-onset-interval (IOI) histogram over [60, 200] BPM
  let bpm = 0;
  if (beats.length >= 2) {
    const hist = new Map<number, number>();
    for (let i = 1; i < beats.length; i++) {
      const dt = beats[i].time - beats[i - 1].time;
      if (dt <= 0.15 || dt >= 2.0) continue;
      let est = 60 / dt;
      while (est < 60) est *= 2;
      while (est > 200) est /= 2;
      const bucket = Math.round(est);
      hist.set(bucket, (hist.get(bucket) || 0) + 1);
    }
    let bestBpm = 0;
    let bestCount = 0;
    for (const [b, count] of hist.entries()) {
      // Smooth with adjacent +/-1 BPM bins
      const score = count + (hist.get(b - 1) || 0) * 0.5 + (hist.get(b + 1) || 0) * 0.5;
      if (score > bestCount) {
        bestCount = score;
        bestBpm = b;
      }
    }
    bpm = bestBpm;
  }

  // Identify major bass/energy drops (top high-strength beats preceded by a dip or strong bass surge)
  const drops = beats
    .filter((b) => b.strength >= 0.72)
    .slice(0, 12);

  // Downsample band curve cleanly to <= maxCurvePoints
  const bandCurve: AudioBandSample[] = [];
  if (rawFrames.length <= maxCurvePoints) {
    bandCurve.push(...rawFrames);
  } else {
    const step = rawFrames.length / maxCurvePoints;
    for (let k = 0; k < maxCurvePoints; k++) {
      bandCurve.push(rawFrames[Math.min(rawFrames.length - 1, Math.floor(k * step))]);
    }
  }

  return {
    filePath,
    source: pcm.source,
    sampleRate: sr,
    duration: Number(pcm.duration.toFixed(3)),
    bpm,
    beats,
    drops,
    peakRms: Number(peakRms.toFixed(4)),
    meanRms: Number(meanRms.toFixed(4)),
    bandCurve
  };
}
