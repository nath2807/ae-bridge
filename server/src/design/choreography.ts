/**
 * Motion Choreography Library (A6 — v2.3).
 * 13 cinema-grade presets using named curves from utils/curves.ts, range selectors,
 * A1 reading-time timing, and optional syncTo beat/hit alignment.
 */

import { getCurveEasing, type MotionCurveName } from "../utils/curves.js";
import { computeMinHoldSeconds, countWords, MOTION_RULES } from "./rules.js";
import type { ChoreographyPresetName } from "./titleSpec.js";

export interface ChoreographyTiming {
  inStart: number;
  inEnd: number;
  holdStart: number;
  holdEnd: number;
  outStart: number;
  outEnd: number;
  inDuration: number;
  holdDuration: number;
  outDuration: number;
  totalDuration: number;
  syncedToHits: boolean;
}

export interface ChoreographyPresetSpec {
  name: ChoreographyPresetName;
  defaultCurve: Exclude<MotionCurveName, "linear">;
  defaultInSec: number;
  defaultOutSec: number;
  usesTextAnimator: boolean;
  staggerUnit?: "character" | "word" | "line";
  defaultStaggerMs?: number;
  holdScaleDriftPct: number;
  description: string;
}

export const CHOREOGRAPHY_PRESETS: Record<ChoreographyPresetName, ChoreographyPresetSpec> = {
  trackingIn: {
    name: "trackingIn",
    defaultCurve: "expoOut",
    defaultInSec: 0.9,
    defaultOutSec: 0.55,
    usesTextAnimator: true,
    staggerUnit: "character",
    defaultStaggerMs: 30,
    holdScaleDriftPct: 2.0,
    description: "Prestige tracking contraction into crisp optical spacing with subtle fade and push"
  },
  trackingOut: {
    name: "trackingOut",
    defaultCurve: "smooth",
    defaultInSec: 0.8,
    defaultOutSec: 0.65,
    usesTextAnimator: true,
    staggerUnit: "character",
    defaultStaggerMs: 35,
    holdScaleDriftPct: 1.5,
    description: "Clean dissolve-in with graceful outward tracking expansion on exit"
  },
  maskWipeUp: {
    name: "maskWipeUp",
    defaultCurve: "quintOut",
    defaultInSec: 0.65,
    defaultOutSec: 0.45,
    usesTextAnimator: false,
    staggerUnit: "line",
    defaultStaggerMs: 110,
    holdScaleDriftPct: 0,
    description: "Editorial baseline mask reveal sliding cleanly upward out of a clipped matte"
  },
  lightReveal: {
    name: "lightReveal",
    defaultCurve: "smooth",
    defaultInSec: 1.0,
    defaultOutSec: 0.65,
    usesTextAnimator: false,
    holdScaleDriftPct: 2.2,
    description: "Feathered light-gradient alpha reveal emerging out of darkness"
  },
  blurToFocus: {
    name: "blurToFocus",
    defaultCurve: "expoOut",
    defaultInSec: 0.85,
    defaultOutSec: 0.55,
    usesTextAnimator: true,
    staggerUnit: "word",
    defaultStaggerMs: 95,
    holdScaleDriftPct: 1.8,
    description: "Shallow-DoF rack focus pulling typography into crisp legibility"
  },
  cascadeChars: {
    name: "cascadeChars",
    defaultCurve: "expoOut",
    defaultInSec: 0.75,
    defaultOutSec: 0.45,
    usesTextAnimator: true,
    staggerUnit: "character",
    defaultStaggerMs: 32,
    holdScaleDriftPct: 1.0,
    description: "Per-character range-selector stagger (20–60 ms/char) with eased rise"
  },
  cascadeWords: {
    name: "cascadeWords",
    defaultCurve: "quintOut",
    defaultInSec: 0.8,
    defaultOutSec: 0.45,
    usesTextAnimator: true,
    staggerUnit: "word",
    defaultStaggerMs: 110,
    holdScaleDriftPct: 1.2,
    description: "Per-word kinetic cascade (80–150 ms/word) for quotes and statements"
  },
  scaleDrift: {
    name: "scaleDrift",
    defaultCurve: "smooth",
    defaultInSec: 0.7,
    defaultOutSec: 0.5,
    usesTextAnimator: false,
    holdScaleDriftPct: 2.6,
    description: "Continuous subtle ≤ 3% theatrical camera-like scale drift across the hold"
  },
  splitSlide: {
    name: "splitSlide",
    defaultCurve: "snap",
    defaultInSec: 0.55,
    defaultOutSec: 0.4,
    usesTextAnimator: false,
    staggerUnit: "line",
    defaultStaggerMs: 90,
    holdScaleDriftPct: 0.8,
    description: "Opposing horizontal split-slide lockup around a central divider rule"
  },
  strokeDrawOn: {
    name: "strokeDrawOn",
    defaultCurve: "expoInOut",
    defaultInSec: 0.9,
    defaultOutSec: 0.45,
    usesTextAnimator: false,
    holdScaleDriftPct: 0.5,
    description: "Trim-paths stroke & accent rule draw-on paired with crisp headline reveal"
  },
  glitchIn: {
    name: "glitchIn",
    defaultCurve: "snap",
    defaultInSec: 0.45,
    defaultOutSec: 0.35,
    usesTextAnimator: true,
    staggerUnit: "character",
    defaultStaggerMs: 22,
    holdScaleDriftPct: 0,
    description: "Disciplined sci-fi micro-glitch entrance strictly clamped to ≤ 3 frames"
  },
  typeOn: {
    name: "typeOn",
    defaultCurve: "quintOut",
    defaultInSec: 0.85,
    defaultOutSec: 0.35,
    usesTextAnimator: true,
    staggerUnit: "character",
    defaultStaggerMs: 38,
    holdScaleDriftPct: 0,
    description: "Stepped monospace character type-on with clean cursor cadence"
  },
  rollCredits: {
    name: "rollCredits",
    defaultCurve: "smooth",
    defaultInSec: 0.5,
    defaultOutSec: 0.5,
    usesTextAnimator: false,
    holdScaleDriftPct: 0,
    description: "Constant integer-pixel/frame vertical end-credits scroll eliminating interlace judder"
  }
};

export interface CompiledChoreographyPlan {
  preset: ChoreographyPresetName;
  curve: string;
  easing: {
    inInfluence: number;
    outInfluence: number;
    inSpeed: number;
    outSpeed: number;
  };
  timing: ChoreographyTiming;
  staggerMs: number;
  staggerUnit?: "character" | "word" | "line";
  holdScaleDriftPct: number;
  maxGlitchFrames: number;
  usesTextAnimator: boolean;
}

/**
 * Resolves choreography timing obeying A1 bounds:
 * - Entrance clamped to [0.4, 1.2]s, exit to [0.3, 0.8]s
 * - Hold >= max(2.0, words / 3 + 1.0)
 * - Optional syncTo hit times land entrance peak on syncTo[0] and exit on next boundary
 */
export function resolveChoreographyTiming(options: {
  preset: ChoreographyPresetName;
  text: string;
  compDuration: number;
  timing?: "auto" | { in: number; hold: number; out: number };
  syncTo?: number[];
}): ChoreographyTiming {
  const spec = CHOREOGRAPHY_PRESETS[options.preset];
  const minHold = computeMinHoldSeconds(countWords(options.text));

  let inDur =
    options.timing && options.timing !== "auto"
      ? options.timing.in
      : spec.defaultInSec;
  let outDur =
    options.timing && options.timing !== "auto"
      ? options.timing.out
      : spec.defaultOutSec;

  inDur = Math.max(MOTION_RULES.entranceMinSec, Math.min(MOTION_RULES.entranceMaxSec, inDur));
  outDur = Math.max(MOTION_RULES.exitMinSec, Math.min(MOTION_RULES.exitMaxSec, outDur));

  let inStart = 0;
  let holdDur =
    options.timing && options.timing !== "auto"
      ? Math.max(minHold, options.timing.hold)
      : Math.max(minHold, Math.max(2.0, options.compDuration - inDur - outDur));

  let syncedToHits = false;
  if (Array.isArray(options.syncTo) && options.syncTo.length > 0) {
    const sortedHits = [...options.syncTo]
      .filter((t) => Number.isFinite(t) && t >= 0)
      .sort((a, b) => a - b);
    if (sortedHits.length > 0) {
      syncedToHits = true;
      const peakHit = sortedHits[0];
      inStart = Math.max(0, Math.round((peakHit - inDur) * 1000) / 1000);
      if (peakHit < inDur) {
        inDur = Math.max(MOTION_RULES.entranceMinSec, Math.min(inDur, Math.max(0.4, peakHit)));
        inStart = Math.max(0, peakHit - inDur);
      }
      // Look for next phrase boundary >= peakHit + minHold
      const exitHit = sortedHits.find((t) => t >= inStart + inDur + minHold);
      if (exitHit !== undefined) {
        holdDur = Math.max(minHold, exitHit - (inStart + inDur));
      }
    }
  }

  const inEnd = Math.round((inStart + inDur) * 1000) / 1000;
  const holdStart = inEnd;
  const holdEnd = Math.round((holdStart + holdDur) * 1000) / 1000;
  const outStart = holdEnd;
  const outEnd = Math.round((outStart + outDur) * 1000) / 1000;

  return {
    inStart,
    inEnd,
    holdStart,
    holdEnd,
    outStart,
    outEnd,
    inDuration: Math.round(inDur * 1000) / 1000,
    holdDuration: Math.round(holdDur * 1000) / 1000,
    outDuration: Math.round(outDur * 1000) / 1000,
    totalDuration: Math.max(options.compDuration, outEnd),
    syncedToHits
  };
}

export function compileChoreographyPlan(options: {
  preset: ChoreographyPresetName;
  text: string;
  compDuration: number;
  curve?: MotionCurveName;
  timing?: "auto" | { in: number; hold: number; out: number };
  staggerMs?: number;
  holdScaleDriftPct?: number;
  syncTo?: number[];
}): CompiledChoreographyPlan {
  const spec = CHOREOGRAPHY_PRESETS[options.preset];
  const resolvedCurveName =
    options.curve && options.curve !== "linear" ? options.curve : spec.defaultCurve;
  const easingDef = getCurveEasing(resolvedCurveName);
  const timing = resolveChoreographyTiming({
    preset: options.preset,
    text: options.text,
    compDuration: options.compDuration,
    timing: options.timing,
    syncTo: options.syncTo
  });

  // Clamp stagger to A1 bounds by unit
  let staggerMs = options.staggerMs ?? spec.defaultStaggerMs ?? 0;
  if (spec.staggerUnit === "character") {
    staggerMs = Math.max(
      MOTION_RULES.charStaggerMinMs,
      Math.min(MOTION_RULES.charStaggerMaxMs, staggerMs || 32)
    );
  } else if (spec.staggerUnit === "word" || spec.staggerUnit === "line") {
    staggerMs = Math.max(
      MOTION_RULES.wordStaggerMinMs,
      Math.min(MOTION_RULES.wordStaggerMaxMs, staggerMs || 100)
    );
  }

  const holdScaleDriftPct = Math.max(
    0,
    Math.min(
      MOTION_RULES.maxHoldScaleDriftPct,
      options.holdScaleDriftPct ?? spec.holdScaleDriftPct
    )
  );

  return {
    preset: options.preset,
    curve: easingDef.name,
    easing: {
      inInfluence: easingDef.inInfluence,
      outInfluence: easingDef.outInfluence,
      inSpeed: easingDef.inSpeed,
      outSpeed: easingDef.outSpeed
    },
    timing,
    staggerMs,
    staggerUnit: spec.staggerUnit,
    holdScaleDriftPct,
    maxGlitchFrames: MOTION_RULES.maxGlitchFrames,
    usesTextAnimator: spec.usesTextAnimator
  };
}
