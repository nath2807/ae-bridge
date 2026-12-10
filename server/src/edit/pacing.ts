/**
 * Edit Pacing Model, Caption Standards & Loudness Targets (Plan §8.2, §8.3, §8.4 — v2.4).
 */

import type { EditStrategyName } from "./cutPlan.js";

export interface PacingProfile {
  style: EditStrategyName;
  aslMinSec: number;
  aslMaxSec: number;
  minShotSec: number;
  maxShotSec: number;
  maxTransitionRatio: number; // fraction of cuts with non-cut transitions
  description: string;
}

export const PACING_PROFILES: Record<EditStrategyName, PacingProfile> = {
  talkingHead: {
    style: "talkingHead",
    aslMinSec: 2.0,
    aslMaxSec: 8.0,
    minShotSec: 0.6,
    maxShotSec: 16.0,
    maxTransitionRatio: 0.1,
    description: "Speech-driven jump-cut punch-ins & B-roll coverage with J-cuts on topic shifts"
  },
  musicMontage: {
    style: "musicMontage",
    aslMinSec: 1.0,
    aslMaxSec: 3.5,
    minShotSec: 0.4,
    maxShotSec: 8.0,
    maxTransitionRatio: 0.2,
    description: "Beat-locked montage pacing scaling cut density with music energy curve"
  },
  trailer: {
    style: "trailer",
    aslMinSec: 0.8,
    aslMaxSec: 3.5,
    minShotSec: 0.3,
    maxShotSec: 6.0,
    maxTransitionRatio: 0.25,
    description: "Three-act accelerating trailer curve (setup 2.5s -> climax 0.8s) with hit-point cards"
  },
  socialShort: {
    style: "socialShort",
    aslMinSec: 1.0,
    aslMaxSec: 2.8,
    minShotSec: 0.4,
    maxShotSec: 4.5,
    maxTransitionRatio: 0.2,
    description: "High-retention 9:16 vertical short with 1.5s hook and 2-4s pattern interrupts"
  },
  interviewDoc: {
    style: "interviewDoc",
    aslMinSec: 3.5,
    aslMaxSec: 10.0,
    minShotSec: 1.5,
    maxShotSec: 20.0,
    maxTransitionRatio: 0.15,
    description: "Measured documentary cadence with L-cuts out of quotes and lower-third speaker IDs"
  },
  highlightReel: {
    style: "highlightReel",
    aslMinSec: 1.2,
    aslMaxSec: 4.0,
    minShotSec: 0.5,
    maxShotSec: 8.0,
    maxTransitionRatio: 0.15,
    description: "Energy-arc highlight sequence maximizing visual quality and dHash uniqueness"
  }
};

/**
 * Computes desired shot duration along a normalized timeline progress [0..1]
 * using an acceleration curve (e.g., trailer starts slow at setup and speeds up at climax).
 */
export function computeAcceleratedShotLength(
  progress01: number,
  startSec: number,
  endSec: number,
  minSec: number,
  maxSec: number
): number {
  const p = Math.max(0, Math.min(1, progress01));
  const curved = Math.pow(p, 1.35);
  const target = startSec + (endSec - startSec) * curved;
  return Math.round(Math.max(minSec, Math.min(maxSec, target)) * 1000) / 1000;
}

export interface CaptionStandardSpec {
  style: "subtitle" | "social" | "karaoke";
  maxCharsPerLine: number;
  maxLines: number;
  maxCharsPerSec: number | null;
  minDurationSec: number;
  maxDurationSec: number;
  maxWordsPerChunk?: number;
}

export const CAPTION_STANDARDS: Record<"subtitle" | "social" | "karaoke", CaptionStandardSpec> = {
  subtitle: {
    style: "subtitle",
    maxCharsPerLine: 42,
    maxLines: 2,
    maxCharsPerSec: 20,
    minDurationSec: 5 / 6, // 0.833s Netflix standard
    maxDurationSec: 7.0
  },
  social: {
    style: "social",
    maxCharsPerLine: 18,
    maxLines: 2,
    maxCharsPerSec: null,
    minDurationSec: 0.4,
    maxDurationSec: 3.5,
    maxWordsPerChunk: 4
  },
  karaoke: {
    style: "karaoke",
    maxCharsPerLine: 24,
    maxLines: 2,
    maxCharsPerSec: null,
    minDurationSec: 0.3,
    maxDurationSec: 4.5
  }
};

export interface LoudnessTargetSpec {
  target: "youtube" | "podcast" | "broadcast" | "cinema";
  integratedLufs: number;
  toleranceLu: number;
  truePeakMaxDbtp: number;
  musicUnderSpeechRelativeDb: number;
}

export const LOUDNESS_TARGETS: Record<LoudnessTargetSpec["target"], LoudnessTargetSpec> = {
  youtube: {
    target: "youtube",
    integratedLufs: -14,
    toleranceLu: 1.0,
    truePeakMaxDbtp: -1.0,
    musicUnderSpeechRelativeDb: -18
  },
  podcast: {
    target: "podcast",
    integratedLufs: -16,
    toleranceLu: 1.0,
    truePeakMaxDbtp: -1.0,
    musicUnderSpeechRelativeDb: -20
  },
  broadcast: {
    target: "broadcast",
    integratedLufs: -23,
    toleranceLu: 0.5,
    truePeakMaxDbtp: -1.0,
    musicUnderSpeechRelativeDb: -20
  },
  cinema: {
    target: "cinema",
    integratedLufs: -24,
    toleranceLu: 1.0,
    truePeakMaxDbtp: -2.0,
    musicUnderSpeechRelativeDb: -22
  }
};
