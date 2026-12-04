import fs from "fs";
import path from "path";
import { getAeBridgeHome } from "../utils/paths.js";

export const SFX_TYPES = [
  "subDrop",
  "whoosh",
  "riser",
  "hit",
  "click",
  "shimmer"
] as const;

export type SfxType = (typeof SFX_TYPES)[number];

export interface SynthesizedSfxResult {
  type: SfxType;
  filePath: string;
  duration: number;
  sampleRate: number;
  channels: number;
  peakTimeOffset: number;
  sizeBytes: number;
}

/**
 * Encodes stereo Float32 channels [-1, 1] into a standard 16-bit PCM RIFF/WAVE Buffer.
 */
export function encodeStereoWav16(
  left: Float32Array,
  right: Float32Array,
  sampleRate = 48000
): Buffer {
  const numFrames = Math.min(left.length, right.length);
  const numChannels = 2;
  const bitsPerSample = 16;
  const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
  const blockAlign = numChannels * (bitsPerSample / 8);
  const dataSize = numFrames * blockAlign;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(blockAlign, 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataSize, 40);

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), offset);
    buf.writeInt16LE(Math.round(r * 32767), offset + 2);
    offset += 4;
  }
  return buf;
}

// Deterministic fast PRNG (Mulberry32) so procedural SFX are crisp and reproducible
function createRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function softClip(x: number): number {
  return Math.tanh(x);
}

/**
 * Generates stereo 48kHz procedural cinema sound effects (zero external dependencies).
 * Returns samples plus `peakTimeOffset` (the instant of maximum impact within the clip,
 * used by `ae_spot_sfx` to align risers/whooshes seamlessly to visual landing frames).
 */
export function synthesizeSfxSamples(
  type: SfxType,
  options: { duration?: number; sampleRate?: number; seed?: number } = {}
): { left: Float32Array; right: Float32Array; sampleRate: number; duration: number; peakTimeOffset: number } {
  const sr = options.sampleRate ?? 48000;
  const defaultDurations: Record<SfxType, number> = {
    subDrop: 1.6,
    whoosh: 0.75,
    riser: 2.0,
    hit: 1.25,
    click: 0.08,
    shimmer: 1.8
  };
  const duration = Math.max(0.05, Math.min(8.0, options.duration ?? defaultDurations[type]));
  const totalSamples = Math.floor(duration * sr);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);
  const rng = createRng(options.seed ?? 421337);

  let peakTimeOffset = 0;

  if (type === "subDrop") {
    peakTimeOffset = 0.015;
    let phase = 0;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sr;
      const u = t / duration;
      const freq = 26 + 68 * Math.exp(-t * 4.2);
      phase += (2 * Math.PI * freq) / sr;
      const env = Math.min(1, t / 0.008) * Math.exp(-u * 3.1);
      const transient = Math.exp(-t * 45) * (rng() * 2 - 1) * 0.25;
      const sub = softClip((Math.sin(phase) * 0.92 + Math.sin(phase * 2) * 0.16) * 1.15) * env;
      left[i] = sub + transient;
      right[i] = sub + transient * 0.9;
    }
  } else if (type === "whoosh") {
    peakTimeOffset = duration * 0.5;
    // Simple state-variable bandpass filter swept across frequency with stereo pan
    let lpL = 0, bpL = 0;
    let lpR = 0, bpR = 0;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sr;
      const u = t / duration;
      const bell = Math.pow(Math.sin(Math.PI * u), 1.8);
      const cutoff = 180 + 2400 * bell;
      const f = Math.min(0.45, (2 * Math.sin((Math.PI * cutoff) / sr)));
      const q = 0.45;

      const nL = rng() * 2 - 1;
      const nR = rng() * 2 - 1;

      const hpL = nL - lpL - q * bpL;
      bpL += f * hpL;
      lpL += f * bpL;

      const hpR = nR - lpR - q * bpR;
      bpR += f * hpR;
      lpR += f * bpR;

      const panL = Math.cos(u * Math.PI * 0.5);
      const panR = Math.sin(u * Math.PI * 0.5);
      left[i] = softClip(bpL * 1.8) * bell * (0.45 + 0.55 * panL);
      right[i] = softClip(bpR * 1.8) * bell * (0.45 + 0.55 * panR);
    }
  } else if (type === "riser") {
    peakTimeOffset = duration * 0.96;
    let phase1 = 0;
    let phase2 = 0;
    let lp = 0;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sr;
      const u = t / duration;
      const riseEnv = Math.pow(u, 2.2) * (u > 0.96 ? (1 - u) / 0.04 : 1);
      const f1 = 90 * Math.pow(8, u);
      const f2 = 135 * Math.pow(8, u);
      phase1 += (2 * Math.PI * f1) / sr;
      phase2 += (2 * Math.PI * f2) / sr;
      const noise = rng() * 2 - 1;
      const alpha = 0.02 + 0.35 * u * u;
      lp += alpha * (noise - lp);
      const tone = (Math.sin(phase1) * 0.35 + Math.sin(phase2) * 0.25) * riseEnv;
      const air = lp * 0.55 * riseEnv;
      left[i] = softClip(tone + air * 0.95);
      right[i] = softClip(tone * 0.92 + air * 1.05);
    }
  } else if (type === "hit") {
    peakTimeOffset = 0.01;
    let subPhase = 0;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sr;
      const subFreq = 34 + 95 * Math.exp(-t * 14);
      subPhase += (2 * Math.PI * subFreq) / sr;
      const sub = Math.sin(subPhase) * Math.exp(-t * 4.0) * 0.85;
      // Metallic resonant overtones for blockbuster trailer slam
      const metal =
        (Math.sin(2 * Math.PI * 318 * t) * 0.28 +
          Math.sin(2 * Math.PI * 647 * t) * 0.18 +
          Math.sin(2 * Math.PI * 1190 * t) * 0.12) *
        Math.exp(-t * 6.5);
      const crack = (rng() * 2 - 1) * Math.exp(-t * 55) * 0.55;
      const attack = Math.min(1, t / 0.003);
      left[i] = softClip((sub + metal + crack) * attack * 1.15);
      right[i] = softClip((sub + metal * 0.9 + crack * 0.95) * attack * 1.15);
    }
  } else if (type === "click") {
    peakTimeOffset = 0.002;
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 85);
      const sig = (Math.sin(2 * Math.PI * 1850 * t) * 0.65 + (rng() * 2 - 1) * 0.35) * env;
      left[i] = sig * 0.8;
      right[i] = sig * 0.8;
    }
  } else if (type === "shimmer") {
    peakTimeOffset = 0.12;
    const freqs = [523.25, 659.25, 783.99, 1046.5, 1567.98]; // C major ethereal fifth stack
    for (let i = 0; i < totalSamples; i++) {
      const t = i / sr;
      const env = Math.min(1, t / 0.08) * Math.exp(-t * 2.1);
      let sL = 0;
      let sR = 0;
      for (let fIdx = 0; fIdx < freqs.length; fIdx++) {
        const detune = 1 + (fIdx - 2) * 0.0018;
        const amp = 0.22 / (fIdx * 0.4 + 1);
        sL += Math.sin(2 * Math.PI * freqs[fIdx] * t) * amp;
        sR += Math.sin(2 * Math.PI * freqs[fIdx] * detune * t + 0.3 * fIdx) * amp;
      }
      left[i] = softClip(sL * env);
      right[i] = softClip(sR * env);
    }
  }

  return { left, right, sampleRate: sr, duration, peakTimeOffset };
}

export function generateSfxWavFile(
  type: SfxType,
  options: { outputDir?: string; fileName?: string; duration?: number; seed?: number } = {}
): SynthesizedSfxResult {
  const dir = options.outputDir || path.join(getAeBridgeHome(), "sfx");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const safeName = (options.fileName || `sfx_${type}_${Date.now()}.wav`).replace(/[^A-Za-z0-9._-]/g, "_");
  const finalName = safeName.toLowerCase().endsWith(".wav") ? safeName : `${safeName}.wav`;
  const filePath = path.join(dir, finalName);

  const synth = synthesizeSfxSamples(type, {
    duration: options.duration,
    seed: options.seed
  });
  const wavBuf = encodeStereoWav16(synth.left, synth.right, synth.sampleRate);
  fs.writeFileSync(filePath, wavBuf);

  return {
    type,
    filePath,
    duration: synth.duration,
    sampleRate: synth.sampleRate,
    channels: 2,
    peakTimeOffset: Number(synth.peakTimeOffset.toFixed(4)),
    sizeBytes: wavBuf.length
  };
}
