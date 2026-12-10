/**
 * Music Beat, Downbeat, Section & Hit-Point Analyzer (B3 — v2.4).
 * Extends audio/dsp.ts with:
 *  1. Log-compressed band-weighted spectral-flux onset envelope
 *  2. Autocorrelation tempogram with 120 BPM Gaussian prior + octave-error correction
 *  3. Ellis (2007) dynamic-programming beat tracker
 *  4. 4/4 & 3/4 bar-phase downbeat tracking
 *  5. Foote checkerboard self-similarity novelty section segmentation (intro/build/drop/break/outro)
 *  6. Normalized per-beat energy curve & hit points (drop, accent, stop)
 */

import {
  computeFftMagnitudes,
  decodeAudioFileToPcm,
  type PcmAudioBuffer
} from "../audio/dsp.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { computeMediaCacheKey, readMediaArtifact, writeMediaArtifact } from "./cache.js";

export type MusicSectionLabel = "intro" | "build" | "drop" | "break" | "outro";

export interface MusicSection {
  label: MusicSectionLabel;
  start: number;
  end: number;
  startBeatIndex: number;
  endBeatIndex: number;
  meanEnergy: number;
}

export interface MusicHitPoint {
  time: number;
  kind: "drop" | "accent" | "stop";
  strength: number;
  beatIndex?: number;
}

export interface MusicAnalysisResult {
  filePath: string;
  duration: number;
  sampleRate: number;
  bpm: number;
  bpmConfidence: number;
  timeSignature: "4/4" | "3/4";
  beats: Array<{ time: number; beatIndex: number; barIndex: number; beatInBar: number; isDownbeat: boolean; energy: number }>;
  downbeats: number[];
  sections: MusicSection[];
  hitPoints: MusicHitPoint[];
  energyCurve: number[]; // normalized 0..1 per beat
}

/**
 * Pure PCM music analyzer (runs directly on PcmAudioBuffer for deterministic unit tests & WAV/FFmpeg audio).
 */
export function analyzeMusicPcm(
  pcm: PcmAudioBuffer,
  filePath: string,
  options?: { bpmHint?: number; minBpm?: number; maxBpm?: number }
): MusicAnalysisResult {
  const sr = pcm.sampleRate;
  const samples = pcm.samples;
  const frameSize = 1024;
  const hopSize = 256; // ~11.6ms at 22050 Hz for ±10ms beat precision
  const hopSec = hopSize / sr;
  const numFrames = Math.max(0, Math.floor((samples.length - frameSize) / hopSize) + 1);

  if (numFrames < 8) {
    return {
      filePath,
      duration: round3(pcm.duration),
      sampleRate: sr,
      bpm: 120,
      bpmConfidence: 0,
      timeSignature: "4/4",
      beats: [],
      downbeats: [],
      sections: [],
      hitPoints: [],
      energyCurve: []
    };
  }

  const binHz = sr / frameSize;
  const onsetEnv = new Float64Array(numFrames);
  const lowEnergy = new Float64Array(numFrames);
  const midEnergy = new Float64Array(numFrames);
  const highEnergy = new Float64Array(numFrames);
  const rmsEnv = new Float64Array(numFrames);
  const centroidEnv = new Float64Array(numFrames);

  let prevLogSpec: Float64Array | null = null;
  const frameBuf = new Float32Array(frameSize);

  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSize;
    let sq = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = samples[start + i];
      frameBuf[i] = s;
      sq += s * s;
    }
    rmsEnv[f] = Math.sqrt(sq / frameSize);

    const mags = computeFftMagnitudes(frameBuf);
    const curLog = new Float64Array(mags.length);
    let fluxLow = 0;
    let fluxMid = 0;
    let fluxHigh = 0;
    let lowE = 0;
    let midE = 0;
    let highE = 0;
    let magSum = 0;
    let freqWeighted = 0;

    for (let b = 1; b < mags.length; b++) {
      const m = mags[b];
      const logM = Math.log1p(m * 100);
      curLog[b] = logM;
      const hz = b * binHz;
      magSum += m;
      freqWeighted += m * hz;

      if (hz < 200) lowE += m * m;
      else if (hz < 2000) midE += m * m;
      else highE += m * m;

      if (prevLogSpec) {
        const diff = Math.max(0, logM - prevLogSpec[b]);
        if (hz < 200) fluxLow += diff;
        else if (hz < 2500) fluxMid += diff;
        else fluxHigh += diff;
      }
    }

    lowEnergy[f] = Math.sqrt(lowE);
    midEnergy[f] = Math.sqrt(midE);
    highEnergy[f] = Math.sqrt(highE);
    centroidEnv[f] = magSum > 1e-8 ? freqWeighted / magSum : 0;
    // Band-weighted onset strength prioritizing kick (low) & snare (mid/high)
    onsetEnv[f] = fluxLow * 1.6 + fluxMid * 1.0 + fluxHigh * 0.75;
    prevLogSpec = curLog;
  }

  // Normalize onset envelope after local mean subtraction (half-wave rectified)
  const smoothWin = Math.max(3, Math.round(0.25 / hopSec));
  const normOnset = new Float64Array(numFrames);
  let maxOnset = 1e-9;
  for (let f = 0; f < numFrames; f++) {
    const a = Math.max(0, f - smoothWin);
    const b = Math.min(numFrames - 1, f + smoothWin);
    let localMean = 0;
    for (let k = a; k <= b; k++) localMean += onsetEnv[k];
    localMean /= b - a + 1;
    const v = Math.max(0, onsetEnv[f] - localMean * 0.7);
    normOnset[f] = v;
    if (v > maxOnset) maxOnset = v;
  }
  for (let f = 0; f < numFrames; f++) normOnset[f] /= maxOnset;

  // 2. Autocorrelation tempogram with 120 BPM Gaussian prior & octave check
  const minBpm = options?.minBpm ?? 65;
  const maxBpm = options?.maxBpm ?? 185;
  const minLag = Math.max(2, Math.floor(60 / (maxBpm * hopSec)));
  const maxLag = Math.min(Math.floor(numFrames / 2), Math.ceil(60 / (minBpm * hopSec)));
  const priorCenter = options?.bpmHint ?? 120;

  let bestLag = Math.round(60 / (priorCenter * hopSec));
  let bestScore = -1;
  let totalScore = 0;
  const acScores = new Map<number, number>();

  for (let lag = minLag; lag <= maxLag; lag++) {
    let ac = 0;
    const count = numFrames - lag;
    for (let i = 0; i < count; i++) {
      ac += normOnset[i] * normOnset[i + lag];
    }
    ac /= Math.max(1, count);
    const bpm = 60 / (lag * hopSec);
    // Log-Gaussian tempo prior centered on priorCenter (sigma = 0.6 octaves)
    const octDist = Math.log2(bpm / priorCenter);
    const prior = Math.exp(-0.5 * Math.pow(octDist / 0.65, 2));
    // Add half-period and double-period harmonic reinforcement
    const score = ac * (0.35 + 0.65 * prior);
    acScores.set(lag, score);
    totalScore += score;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  // Octave refinement: if half-lag (double BPM) has strong autocorrelation and sits closer to 120 BPM
  const halfLag = Math.round(bestLag / 2);
  if (halfLag >= minLag && acScores.has(halfLag)) {
    const halfScore = acScores.get(halfLag)!;
    const halfBpm = 60 / (halfLag * hopSec);
    if (halfBpm >= 85 && halfBpm <= 165 && halfScore >= bestScore * 0.85) {
      bestLag = halfLag;
      bestScore = halfScore;
    }
  }

  // Refine period using parabolic interpolation on autocorrelation around bestLag
  const sPrev = acScores.get(bestLag - 1) ?? bestScore;
  const sNext = acScores.get(bestLag + 1) ?? bestScore;
  const denom = sPrev - 2 * bestScore + sNext;
  const lagOffset = Math.abs(denom) > 1e-9 ? Math.max(-0.5, Math.min(0.5, (0.5 * (sPrev - sNext)) / denom)) : 0;
  const refinedPeriodFrames = Math.max(2, bestLag + lagOffset);
  const rawBpm = 60 / (refinedPeriodFrames * hopSec);
  const bpm = Math.round(rawBpm * 10) / 10;
  const avgScore = totalScore / Math.max(1, maxLag - minLag + 1);
  const bpmConfidence = round3(Math.max(0, Math.min(1, avgScore > 0 ? bestScore / (avgScore * 4) : 0)));

  // 3. Ellis (2007) Dynamic-Programming Beat Tracker
  const period = refinedPeriodFrames;
  const alpha = 680; // tempo-deviation tightness penalty (Ellis default ~680 / scaled)
  const dp = new Float64Array(numFrames);
  const backptr = new Int32Array(numFrames).fill(-1);

  const searchMin = Math.max(1, Math.round(period * 0.55));
  const searchMax = Math.max(searchMin + 1, Math.round(period * 1.45));

  for (let t = 0; t < numFrames; t++) {
    let bestPrevVal = 0;
    let bestPrevIdx = -1;
    const lo = Math.max(0, t - searchMax);
    const hi = t - searchMin;
    for (let p = lo; p <= hi; p++) {
      const dt = t - p;
      const logRatio = Math.log(dt / period);
      const val = dp[p] - alpha * 0.015 * logRatio * logRatio;
      if (bestPrevIdx === -1 || val > bestPrevVal) {
        bestPrevVal = val;
        bestPrevIdx = p;
      }
    }
    dp[t] = normOnset[t] + Math.max(0, bestPrevVal);
    backptr[t] = bestPrevIdx;
  }

  // Backtrack from strongest beat within last 1.5 periods
  const tailStart = Math.max(0, numFrames - Math.round(period * 1.5));
  let endBeat = numFrames - 1;
  let endVal = -Infinity;
  for (let t = tailStart; t < numFrames; t++) {
    if (dp[t] > endVal) {
      endVal = dp[t];
      endBeat = t;
    }
  }

  const beatFrames: number[] = [];
  let cur = endBeat;
  while (cur >= 0) {
    beatFrames.push(cur);
    cur = backptr[cur];
  }
  beatFrames.reverse();

  // Snap each beat frame to exact local onset peak within ±2 frames for ±10ms timing precision
  const refinedBeatFrames = beatFrames.map((bf) => {
    let bestF = bf;
    let bestO = normOnset[bf];
    for (let d = -2; d <= 2; d++) {
      const cand = bf + d;
      if (cand >= 0 && cand < numFrames && normOnset[cand] > bestO) {
        bestO = normOnset[cand];
        bestF = cand;
      }
    }
    return bestF;
  });

  // 4. Downbeats & bar phase (evaluate 4/4 vs 3/4 using low-frequency kick accent pattern)
  const beatLowAccent = refinedBeatFrames.map((bf) => {
    const a = Math.max(0, bf - 1);
    const b = Math.min(numFrames - 1, bf + 2);
    let m = 0;
    for (let k = a; k <= b; k++) m = Math.max(m, lowEnergy[k] + rmsEnv[k] * 0.5);
    return m;
  });

  const evalMeter = (beatsPerBar: 4 | 3) => {
    let bestPhase = 0;
    let bestScorePhase = -1;
    for (let phase = 0; phase < beatsPerBar; phase++) {
      let downSum = 0;
      let downN = 0;
      let otherSum = 0;
      let otherN = 0;
      for (let i = 0; i < beatLowAccent.length; i++) {
        if (i % beatsPerBar === phase) {
          downSum += beatLowAccent[i];
          downN++;
        } else {
          otherSum += beatLowAccent[i];
          otherN++;
        }
      }
      const contrast =
        (downN > 0 ? downSum / downN : 0) - (otherN > 0 ? otherSum / otherN : 0);
      if (contrast > bestScorePhase) {
        bestScorePhase = contrast;
        bestPhase = phase;
      }
    }
    return { beatsPerBar, phase: bestPhase, score: bestScorePhase };
  };

  const m4 = evalMeter(4);
  const m3 = evalMeter(3);
  const chosenMeter = m3.score > m4.score * 1.25 ? m3 : m4;
  const beatsPerBar = chosenMeter.beatsPerBar;
  const downbeatPhase = chosenMeter.phase;

  // 5. Per-beat energy curve (RMS + spectral centroid, normalized 0..1)
  const rawBeatEnergy: number[] = [];
  const beatFeatures: Array<[number, number, number, number]> = [];
  let maxBeatE = 1e-9;

  for (let i = 0; i < refinedBeatFrames.length; i++) {
    const f0 = refinedBeatFrames[i];
    const f1 = i + 1 < refinedBeatFrames.length ? refinedBeatFrames[i + 1] : Math.min(numFrames, f0 + Math.round(period));
    let rSum = 0;
    let lSum = 0;
    let mSum = 0;
    let hSum = 0;
    let cSum = 0;
    const cnt = Math.max(1, f1 - f0);
    for (let f = f0; f < f1 && f < numFrames; f++) {
      rSum += rmsEnv[f];
      lSum += lowEnergy[f];
      mSum += midEnergy[f];
      hSum += highEnergy[f];
      cSum += centroidEnv[f];
    }
    const rmsMean = rSum / cnt;
    const centNorm = Math.min(1, (cSum / cnt) / 4000);
    const eVal = rmsMean * 0.75 + centNorm * rmsMean * 0.25;
    rawBeatEnergy.push(eVal);
    beatFeatures.push([lSum / cnt, mSum / cnt, hSum / cnt, rmsMean]);
    if (eVal > maxBeatE) maxBeatE = eVal;
  }

  const energyCurve = rawBeatEnergy.map((e) => round3(e / maxBeatE));

  const beats = refinedBeatFrames.map((bf, idx) => {
    const shifted = idx - downbeatPhase;
    const beatInBar = ((shifted % beatsPerBar) + beatsPerBar) % beatsPerBar;
    const barIndex = Math.floor(Math.max(0, shifted) / beatsPerBar);

    // Refine beat timestamp to exact sample-level transient onset inside the FFT window
    // (compensating for the Hann window center offset of frameSize / 2)
    const winStart = Math.max(0, bf * hopSize);
    const winEnd = Math.min(samples.length, winStart + frameSize);
    let exactSample = winStart + Math.floor(frameSize * 0.5);
    const subLen = 64; // ~2.9ms resolution at 22050 Hz
    const numSub = Math.floor((winEnd - winStart) / subLen);
    if (numSub >= 3) {
      let prevRms = 0;
      let maxDelta = 0;
      let bestSub = -1;
      for (let b = 0; b < numSub; b++) {
        let sq = 0;
        const off = winStart + b * subLen;
        for (let k = 0; k < subLen; k++) {
          const s = samples[off + k];
          sq += s * s;
        }
        const rms = Math.sqrt(sq / subLen);
        if (b > 0) {
          const delta = rms - prevRms;
          if (delta > maxDelta) {
            maxDelta = delta;
            bestSub = b;
          }
        }
        prevRms = rms;
      }
      if (bestSub >= 0 && maxDelta > 0.02) {
        exactSample = winStart + bestSub * subLen;
      }
    }

    return {
      time: round3(exactSample / sr),
      beatIndex: idx,
      barIndex,
      beatInBar: beatInBar + 1,
      isDownbeat: beatInBar === 0,
      energy: energyCurve[idx] ?? 0
    };
  });
  const downbeats = beats.filter((b) => b.isDownbeat).map((b) => b.time);

  // 6. Foote checkerboard novelty curve on beat-synchronous band-energy SSM -> sections snapped to downbeats
  const nB = beatFeatures.length;
  const novelty = new Float64Array(nB);
  const kernelHalf = Math.min(4, Math.max(2, Math.floor(nB / 8)));

  const cosSim = (a: [number, number, number, number], b: [number, number, number, number]) => {
    const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const na = Math.hypot(a[0], a[1], a[2], a[3]) || 1e-9;
    const nb = Math.hypot(b[0], b[1], b[2], b[3]) || 1e-9;
    return dot / (na * nb);
  };

  for (let i = kernelHalf; i < nB - kernelHalf; i++) {
    let sameSum = 0;
    let crossSum = 0;
    let cnt = 0;
    for (let u = -kernelHalf; u < kernelHalf; u++) {
      for (let v = -kernelHalf; v < kernelHalf; v++) {
        const sim = cosSim(beatFeatures[i + u], beatFeatures[i + v]);
        const sameQuad = (u < 0 && v < 0) || (u >= 0 && v >= 0);
        if (sameQuad) sameSum += sim;
        else crossSum += sim;
        cnt++;
      }
    }
    // Also factor direct energy step across boundary so intro -> drop jumps stand out clearly
    let eBefore = 0;
    let eAfter = 0;
    for (let k = 1; k <= kernelHalf; k++) {
      eBefore += energyCurve[i - k] ?? 0;
      eAfter += energyCurve[i + k - 1] ?? 0;
    }
    const energyJump = Math.abs(eAfter - eBefore) / kernelHalf;
    novelty[i] = Math.max(0, (sameSum - crossSum) / Math.max(1, cnt)) + energyJump * 1.5;
  }

  // Pick novelty peaks spaced by at least 2 bars and snap to nearest downbeat
  const minSectionBeats = beatsPerBar * 2;
  const sectionStarts: number[] = [0];
  let maxNov = 0;
  for (let i = 0; i < nB; i++) if (novelty[i] > maxNov) maxNov = novelty[i];

  const novThresh = Math.max(0.22, maxNov * 0.42);
  for (let i = minSectionBeats; i < nB - minSectionBeats; i++) {
    if (
      novelty[i] >= novThresh &&
      novelty[i] >= novelty[i - 1] &&
      novelty[i] >= novelty[i + 1]
    ) {
      // Snap to nearest downbeat within ±2 beats
      let snapped = i;
      for (let d = 0; d <= 2; d++) {
        if (i - d >= 0 && beats[i - d]?.isDownbeat) {
          snapped = i - d;
          break;
        }
        if (i + d < nB && beats[i + d]?.isDownbeat) {
          snapped = i + d;
          break;
        }
      }
      if (snapped - sectionStarts[sectionStarts.length - 1] >= minSectionBeats) {
        sectionStarts.push(snapped);
      }
    }
  }

  const sections: MusicSection[] = [];
  const globalMeanE =
    energyCurve.reduce((a, b) => a + b, 0) / Math.max(1, energyCurve.length);

  for (let s = 0; s < sectionStarts.length; s++) {
    const startIdx = sectionStarts[s];
    const endIdx = s + 1 < sectionStarts.length ? sectionStarts[s + 1] : nB - 1;
    if (endIdx <= startIdx) continue;
    let eSum = 0;
    for (let k = startIdx; k < endIdx; k++) eSum += energyCurve[k] ?? 0;
    const meanE = round3(eSum / Math.max(1, endIdx - startIdx));

    let label: MusicSectionLabel;
    if (s === 0 && meanE < globalMeanE * 1.05) {
      label = "intro";
    } else if (s === sectionStarts.length - 1 && meanE < globalMeanE * 0.9 && sectionStarts.length > 2) {
      label = "outro";
    } else if (meanE >= Math.max(0.65, globalMeanE * 1.1)) {
      label = "drop";
    } else if (s > 0 && meanE < (sections[s - 1]?.meanEnergy ?? 1) * 0.7) {
      label = "break";
    } else {
      label = "build";
    }

    sections.push({
      label,
      start: beats[startIdx]?.time ?? 0,
      end: s + 1 < sectionStarts.length ? (beats[endIdx]?.time ?? pcm.duration) : round3(pcm.duration),
      startBeatIndex: startIdx,
      endBeatIndex: endIdx,
      meanEnergy: meanE
    });
  }

  // 7. Hit points: drops, high accents, and energy stops
  const hitPoints: MusicHitPoint[] = [];
  for (const sec of sections) {
    if (sec.label === "drop") {
      hitPoints.push({
        time: sec.start,
        kind: "drop",
        strength: sec.meanEnergy,
        beatIndex: sec.startBeatIndex
      });
    }
  }
  for (let i = 1; i < beats.length; i++) {
    const prevE = energyCurve[i - 1] ?? 0;
    const curE = energyCurve[i] ?? 0;
    if (prevE >= 0.45 && curE <= 0.12) {
      hitPoints.push({ time: beats[i].time, kind: "stop", strength: round3(prevE - curE), beatIndex: i });
    } else if (curE - prevE >= 0.35 && curE >= 0.7) {
      if (!hitPoints.some((h) => Math.abs(h.time - beats[i].time) < 0.4)) {
        hitPoints.push({ time: beats[i].time, kind: "accent", strength: curE, beatIndex: i });
      }
    }
  }
  hitPoints.sort((a, b) => a.time - b.time);

  return {
    filePath,
    duration: round3(pcm.duration),
    sampleRate: sr,
    bpm,
    bpmConfidence,
    timeSignature: beatsPerBar === 3 ? "3/4" : "4/4",
    beats,
    downbeats,
    sections,
    hitPoints,
    energyCurve
  };
}

export async function analyzeMusicFile(
  filePath: string,
  options?: { bpmHint?: number; forceRefresh?: boolean }
): Promise<MusicAnalysisResult> {
  const safePath = validateAllowedPath(filePath);
  const cacheKey = computeMediaCacheKey(safePath);
  if (!options?.forceRefresh) {
    const cached = readMediaArtifact<MusicAnalysisResult>(cacheKey, "music");
    if (cached) return cached;
  }
  const pcm = await decodeAudioFileToPcm(safePath, 22050);
  const res = analyzeMusicPcm(pcm, safePath, { bpmHint: options?.bpmHint });
  writeMediaArtifact(cacheKey, "music", res);
  return res;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
