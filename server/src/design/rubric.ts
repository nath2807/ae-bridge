/**
 * Art-Direction Rubric Engine (A7 — v2.3).
 * 7 weighted criteria (0–100), hard-fail checks, pass threshold (>= 85, no criterion < 60, 0 hard fails).
 * Works in DOM-only mode (0 frames, ae_design_audit) and DOM + Pixel mode (ae_art_direct_score).
 */

import {
  CONTRAST_RULES,
  FONT_DISCIPLINE,
  MOTION_RULES,
  OPTICS_CAPS,
  TRACKING_RULES,
  computeMinHoldSeconds,
  countWords,
  getMinTextSizeForComp,
  getTitleSafeRect,
  inferSafeAreaProfile,
  isHeavyFontName,
  wcagContrastRatio,
  type AspectPreset,
  type DesignGenre,
  type SafeAreaProfile
} from "./rules.js";
import type { FramePixelMetrics } from "./pixelMetrics.js";

export interface DesignLayerSnapshot {
  index: number;
  name: string;
  type: string;
  role?: string;
  comment?: string;
  enabled: boolean;
  inPoint: number;
  outPoint: number;
  text?: string;
  font?: string;
  fontFamily?: string;
  fontStyle?: string;
  fontSize?: number;
  tracking?: number;
  leading?: number;
  fillColor?: string | number[];
  strokeWidth?: number;
  kerningMode?: "optical" | "metrics" | "manual";
  hasWidow?: boolean;
  bounds?: { left: number; top: number; width: number; height: number };
  hasLinearSpatialKeyframes?: boolean;
  entranceDuration?: number;
  holdDuration?: number;
  exitDuration?: number;
  staggerMs?: number;
  staggerUnit?: "character" | "word" | "line";
  holdScaleDriftPct?: number;
  motionBlurDuringHold?: boolean;
  effects?: Array<{
    name: string;
    matchName: string;
    enabled: boolean;
    bloomThreshold?: number;
    halationRadiusPx?: number;
    vignetteDarken?: number;
    caPx?: number;
    isLightSweep?: boolean;
  }>;
  layerStyles?: {
    dropShadow?: boolean;
    bevelEmboss?: boolean;
    outerGlow?: boolean;
  };
}

export interface DesignCompSnapshot {
  compId?: number;
  compName: string;
  width: number;
  height: number;
  fps: number;
  duration: number;
  aspect?: AspectPreset;
  genre?: DesignGenre;
  safeAreaProfile?: SafeAreaProfile;
  backgroundColor?: string | number[];
  requiredRoles?: string[];
  targetPaletteHex?: string[];
  layers: DesignLayerSnapshot[];
}

export type RubricCriterionKey =
  | "hierarchy"
  | "legibilityContrast"
  | "layoutSafeArea"
  | "typographyCraft"
  | "colorPaletteHarmony"
  | "opticalRestraint"
  | "motionPacing";

export interface RubricCriterionScore {
  criterion: RubricCriterionKey;
  label: string;
  weight: number;
  score: number; // 0..100
  measuredBy: "dom" | "pixels" | "dom+pixels";
  deductions: Array<{ code: string; penalty: number; message: string; layerName?: string }>;
}

export interface RubricHardFail {
  code:
    | "OUTSIDE_TITLE_SAFE"
    | "CONTRAST_BELOW_3_TO_1"
    | "HOLD_BELOW_READING_TIME"
    | "TEXT_BOX_CLIPPED_PIXELS"
    | "MISSING_REQUIRED_ROLE";
  criterion: RubricCriterionKey;
  layerName?: string;
  message: string;
}

export interface DesignRubricReport {
  compName: string;
  mode: "dom" | "dom+pixels";
  renderedFrames: number;
  totalScore: number; // 0..100 (0 if hardFails > 0)
  rawWeightedScore: number; // weighted score before hard-fail zeroing
  passed: boolean;
  minCriterionScore: number;
  hardFails: RubricHardFail[];
  criteria: Record<RubricCriterionKey, RubricCriterionScore>;
  pixelSummary?: FramePixelMetrics;
  critiquePrompt?: {
    schema: "{ criterion: string; issue: string; fix: string }[]";
    instructions: string;
  };
}

export const RUBRIC_WEIGHTS: Record<RubricCriterionKey, number> = {
  hierarchy: 15,
  legibilityContrast: 20,
  layoutSafeArea: 15,
  typographyCraft: 15,
  colorPaletteHarmony: 10,
  opticalRestraint: 10,
  motionPacing: 15
};

function detectWidowInText(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return false;
  const totalWords = countWords(text);
  if (totalWords < 4) return false;
  const lastLineWords = countWords(lines[lines.length - 1]);
  return lastLineWords === 1;
}

/**
 * Evaluates a composition DOM snapshot (and optional pixel metrics) against the A7 7-criterion rubric.
 */
export function evaluateDesignRubric(
  snapshot: DesignCompSnapshot,
  pixelMetrics?: FramePixelMetrics
): DesignRubricReport {
  const safeProfile =
    snapshot.safeAreaProfile ??
    inferSafeAreaProfile(snapshot.width, snapshot.height, snapshot.aspect);
  const safeRect = getTitleSafeRect(snapshot.width, snapshot.height, safeProfile, snapshot.aspect);
  const bgColor = snapshot.backgroundColor ?? "#0A0C10";
  const textLayers = snapshot.layers.filter((l) => l.enabled && l.type === "text");
  const hardFails: RubricHardFail[] = [];

  const mkCriterion = (
    criterion: RubricCriterionKey,
    label: string,
    measuredBy: "dom" | "pixels" | "dom+pixels"
  ): RubricCriterionScore => ({
    criterion,
    label,
    weight: RUBRIC_WEIGHTS[criterion],
    score: 100,
    measuredBy,
    deductions: []
  });

  const deduct = (
    c: RubricCriterionScore,
    code: string,
    penalty: number,
    message: string,
    layerName?: string
  ) => {
    c.score = Math.max(0, c.score - penalty);
    c.deductions.push({ code, penalty, message, layerName });
  };

  // -------------------------------------------------------------------------
  // 1. Hierarchy (weight 15, DOM)
  // -------------------------------------------------------------------------
  const hierarchy = mkCriterion("hierarchy", "Hierarchy", "dom");
  if (textLayers.length === 0) {
    deduct(hierarchy, "NO_TEXT_LAYERS", 60, "No enabled text layers found in composition.");
  } else {
    const titleLayer = textLayers.find((l) => l.role === "title" || l.role === "name") ?? textLayers[0];
    const subLayer = textLayers.find((l) => l.role === "subtitle" || l.role === "role");
    if (titleLayer && subLayer && titleLayer.fontSize && subLayer.fontSize) {
      const ratio = titleLayer.fontSize / Math.max(1, subLayer.fontSize);
      if (ratio < 1.6) {
        deduct(
          hierarchy,
          "WEAK_TITLE_SUBTITLE_RATIO",
          25,
          `Title/subtitle size ratio is ${ratio.toFixed(2)}x (minimum 1.60x).`,
          subLayer.name
        );
      }
    }
    // Check focal point clutter: > 4 text layers with nearly identical sizes (>0.85 of max)
    const maxSize = Math.max(...textLayers.map((l) => l.fontSize ?? 0));
    const competingFocal = textLayers.filter((l) => (l.fontSize ?? 0) >= maxSize * 0.85);
    if (competingFocal.length > 2) {
      deduct(
        hierarchy,
        "COMPETING_FOCAL_POINTS",
        20,
        `${competingFocal.length} text layers compete at hero size without clear visual hierarchy.`
      );
    }
  }

  for (const reqRole of snapshot.requiredRoles ?? []) {
    const present = textLayers.some(
      (l) => l.role === reqRole || l.name.toLowerCase().includes(reqRole.toLowerCase())
    );
    if (!present) {
      hardFails.push({
        code: "MISSING_REQUIRED_ROLE",
        criterion: "hierarchy",
        message: `Required role '${reqRole}' is missing from composition.`
      });
      deduct(hierarchy, "MISSING_REQUIRED_ROLE", 50, `Required role '${reqRole}' is missing.`);
    }
  }

  // -------------------------------------------------------------------------
  // 2. Legibility & Contrast (weight 20, DOM + pixels)
  // -------------------------------------------------------------------------
  const legibility = mkCriterion(
    "legibilityContrast",
    "Legibility & contrast",
    pixelMetrics ? "dom+pixels" : "dom"
  );
  const largePxThreshold = Math.round(
    CONTRAST_RULES.largeTextPxAt1080p * (Math.min(snapshot.width, snapshot.height) / 1080)
  );

  for (const l of textLayers) {
    const minRoleKind =
      l.role === "name"
        ? "lowerThirdName"
        : l.role === "role"
          ? "lowerThirdRole"
          : l.role === "kicker"
            ? "kicker"
            : l.role === "subtitle"
              ? "subtitle"
              : "body";
    const minPx = getMinTextSizeForComp(minRoleKind, snapshot.height, snapshot.width);
    if (l.fontSize !== undefined && l.fontSize < minPx) {
      deduct(
        legibility,
        "TEXT_TOO_SMALL",
        20,
        `Layer '${l.name}' font size ${l.fontSize}px is below ${minPx}px minimum at ${snapshot.height}p.`,
        l.name
      );
    }
    if (l.motionBlurDuringHold) {
      deduct(
        legibility,
        "MOTION_BLUR_DURING_HOLD",
        15,
        `Layer '${l.name}' exhibits motion blur during the reading hold.`,
        l.name
      );
    }

    // Contrast check (pixels override DOM if available)
    const pxMatch = pixelMetrics?.textBoxes.find(
      (tb) => tb.layerName === l.name || (l.role && tb.role === l.role)
    );
    const ratio = pxMatch
      ? pxMatch.contrastRatio
      : l.fillColor !== undefined
        ? wcagContrastRatio(l.fillColor, bgColor)
        : 12;
    const isLarge = (l.fontSize ?? 64) >= largePxThreshold;
    const requiredMin = isLarge
      ? CONTRAST_RULES.largeDisplayMinRatio
      : CONTRAST_RULES.smallTextMinRatio;

    if (ratio < CONTRAST_RULES.hardFailMinRatio) {
      hardFails.push({
        code: "CONTRAST_BELOW_3_TO_1",
        criterion: "legibilityContrast",
        layerName: l.name,
        message: `Layer '${l.name}' WCAG contrast ratio is ${ratio}:1 (hard fail below 3.0:1).`
      });
      deduct(legibility, "CONTRAST_BELOW_3_TO_1", 50, `Contrast ${ratio}:1 < 3.0:1`, l.name);
    } else if (ratio < requiredMin) {
      deduct(
        legibility,
        "CONTRAST_BELOW_TARGET",
        18,
        `Layer '${l.name}' WCAG contrast ${ratio}:1 is below ${requiredMin}:1 for ${l.fontSize ?? "?"}px text.`,
        l.name
      );
    }

    if (pxMatch && pxMatch.clippedPixelPct > 2.0) {
      hardFails.push({
        code: "TEXT_BOX_CLIPPED_PIXELS",
        criterion: "legibilityContrast",
        layerName: l.name,
        message: `Layer '${l.name}' has ${pxMatch.clippedPixelPct}% clipped pixels inside text box (> 2% hard fail).`
      });
      deduct(
        legibility,
        "TEXT_BOX_CLIPPED_PIXELS",
        40,
        `${pxMatch.clippedPixelPct}% clipped pixels inside text box`,
        l.name
      );
    }
  }

  // -------------------------------------------------------------------------
  // 3. Layout & Safe Area (weight 15, DOM + pixels)
  // -------------------------------------------------------------------------
  const layout = mkCriterion(
    "layoutSafeArea",
    "Layout & safe area",
    pixelMetrics ? "dom+pixels" : "dom"
  );
  for (const l of textLayers) {
    if (l.bounds) {
      const right = l.bounds.left + l.bounds.width;
      const bottom = l.bounds.top + l.bounds.height;
      const tolerance = 2; // 2px subpixel rounding allowance
      if (
        l.bounds.left < safeRect.left - tolerance ||
        l.bounds.top < safeRect.top - tolerance ||
        right > safeRect.right + tolerance ||
        bottom > safeRect.bottom + tolerance
      ) {
        hardFails.push({
          code: "OUTSIDE_TITLE_SAFE",
          criterion: "layoutSafeArea",
          layerName: l.name,
          message: `Layer '${l.name}' bounds [${Math.round(l.bounds.left)},${Math.round(l.bounds.top)}..${Math.round(right)},${Math.round(bottom)}] exceed title-safe [${safeRect.left},${safeRect.top}..${safeRect.right},${safeRect.bottom}].`
        });
        deduct(layout, "OUTSIDE_TITLE_SAFE", 50, `Text outside title-safe zone`, l.name);
      }
    }
  }
  if (pixelMetrics) {
    if (pixelMetrics.negativeSpaceRatio < 0.25) {
      deduct(
        layout,
        "LOW_NEGATIVE_SPACE",
        15,
        `Negative space ratio ${(pixelMetrics.negativeSpaceRatio * 100).toFixed(1)}% is overcrowded (< 25%).`
      );
    }
    const bestAlign = Math.max(
      pixelMetrics.saliency.centerAlignmentScore,
      pixelMetrics.saliency.thirdsAlignmentScore
    );
    if (bestAlign < 40) {
      deduct(
        layout,
        "POOR_VISUAL_BALANCE",
        12,
        `Visual weight centroid (${pixelMetrics.saliency.centroidX}, ${pixelMetrics.saliency.centroidY}) is off center/rule-of-thirds axes.`
      );
    }
  }

  // -------------------------------------------------------------------------
  // 4. Typography Craft (weight 15, DOM)
  // -------------------------------------------------------------------------
  const typography = mkCriterion("typographyCraft", "Typography craft", "dom");
  const families = new Set<string>();
  const weights = new Set<string>();

  for (const l of textLayers) {
    const fam = (l.fontFamily ?? (l.font ? l.font.split("-")[0] : "")).trim();
    if (fam) families.add(fam.toLowerCase());
    const styleKey = (l.fontStyle ?? (l.font && l.font.includes("-") ? l.font.split("-")[1] : "Regular")).trim();
    if (styleKey) weights.add(styleKey.toLowerCase());

    if (
      l.font &&
      isHeavyFontName(l.font) &&
      snapshot.genre &&
      !FONT_DISCIPLINE.heavyTitleGenres.has(snapshot.genre)
    ) {
      deduct(
        typography,
        "HEAVY_FONT_GENRE_MISMATCH",
        15,
        `Heavy weight '${l.font}' is reserved for blockbuster/sports/comic genres, not '${snapshot.genre}'.`,
        l.name
      );
    }

    if (l.text && l.tracking !== undefined) {
      const letters = l.text.replace(/[^A-Za-z]/g, "");
      const isAllCaps = letters.length >= 3 && letters === letters.toUpperCase();
      if (isAllCaps && (l.fontSize ?? 0) >= 36) {
        if (l.tracking < TRACKING_RULES.allCapsDisplay.min || l.tracking > TRACKING_RULES.allCapsDisplay.max) {
          deduct(
            typography,
            "TRACKING_OUT_OF_RANGE",
            12,
            `All-caps display layer '${l.name}' tracking ${l.tracking} outside [${TRACKING_RULES.allCapsDisplay.min}, ${TRACKING_RULES.allCapsDisplay.max}].`,
            l.name
          );
        }
      }
    }

    if (l.hasWidow || (l.text && detectWidowInText(l.text))) {
      deduct(
        typography,
        "WIDOW_LINE",
        15,
        `Layer '${l.name}' leaves a single-word widow on its final line.`,
        l.name
      );
    }

    if (l.kerningMode === "metrics" && (l.fontSize ?? 0) >= 72) {
      deduct(
        typography,
        "NON_OPTICAL_KERNING",
        8,
        `Large display layer '${l.name}' uses metrics kerning instead of optical/pair kerning.`,
        l.name
      );
    }
  }

  if (families.size > FONT_DISCIPLINE.maxFamilies) {
    deduct(
      typography,
      "TOO_MANY_FONT_FAMILIES",
      25,
      `${families.size} font families used (max ${FONT_DISCIPLINE.maxFamilies}).`
    );
  }
  if (weights.size > FONT_DISCIPLINE.maxWeights) {
    deduct(
      typography,
      "TOO_MANY_FONT_WEIGHTS",
      15,
      `${weights.size} font weights used (max ${FONT_DISCIPLINE.maxWeights}).`
    );
  }

  // -------------------------------------------------------------------------
  // 5. Colour & Palette Harmony (weight 10, DOM / pixels)
  // -------------------------------------------------------------------------
  const colorHarmony = mkCriterion(
    "colorPaletteHarmony",
    "Colour & palette harmony",
    pixelMetrics ? "pixels" : "dom"
  );
  if (pixelMetrics) {
    if (pixelMetrics.paletteDeltaE !== null && pixelMetrics.paletteDeltaE > 24) {
      deduct(
        colorHarmony,
        "PALETTE_DRIFT",
        Math.min(35, Math.round((pixelMetrics.paletteDeltaE - 20) * 1.5)),
        `Mean CIEDE2000 palette distance ${pixelMetrics.paletteDeltaE} exceeds style harmony threshold (24).`
      );
    }
    if (pixelMetrics.saturationClipPct > 5) {
      deduct(
        colorHarmony,
        "SATURATION_CLIPPING",
        20,
        `${pixelMetrics.saturationClipPct}% saturated pixels clipped (> 5%).`
      );
    }
  } else {
    // DOM fallback: count unique text fill colors (keep palette restrained <= 4 hues)
    const fillSet = new Set(
      textLayers
        .map((l) => (typeof l.fillColor === "string" ? l.fillColor.toUpperCase() : JSON.stringify(l.fillColor)))
        .filter(Boolean)
    );
    if (fillSet.size > 4) {
      deduct(colorHarmony, "TOO_MANY_TEXT_COLORS", 20, `${fillSet.size} distinct text colors dilute palette unity.`);
    }
  }

  // -------------------------------------------------------------------------
  // 6. Optical Restraint (weight 10, DOM + pixels)
  // -------------------------------------------------------------------------
  const optics = mkCriterion(
    "opticalRestraint",
    "Optical restraint",
    pixelMetrics ? "dom+pixels" : "dom"
  );
  let totalLightSweeps = 0;

  for (const l of snapshot.layers) {
    if (!l.enabled) continue;
    // Anti-pattern: drop shadow + bevel + outer glow combined
    if (l.layerStyles?.dropShadow && l.layerStyles?.bevelEmboss && l.layerStyles?.outerGlow) {
      deduct(
        optics,
        "TRIPLE_LAYER_STYLE_ANTIPATTERN",
        35,
        `Layer '${l.name}' combines Drop Shadow + Bevel + Outer Glow anti-pattern.`,
        l.name
      );
    }
    // Stroke > 4% of font size
    if (l.type === "text" && l.strokeWidth && l.fontSize) {
      const ratio = l.strokeWidth / l.fontSize;
      if (ratio > OPTICS_CAPS.maxStrokeRatioOfFontSize) {
        deduct(
          optics,
          "EXCESSIVE_TEXT_STROKE",
          20,
          `Layer '${l.name}' stroke width (${l.strokeWidth}px) exceeds 4% of font size (${l.fontSize}px).`,
          l.name
        );
      }
    }
    for (const fx of l.effects ?? []) {
      if (!fx.enabled) continue;
      if (fx.isLightSweep || /light\s*sweep/i.test(fx.name) || /CC Light Sweep/i.test(fx.matchName)) {
        totalLightSweeps++;
      }
      if (fx.bloomThreshold !== undefined && fx.bloomThreshold < OPTICS_CAPS.bloomThresholdMin) {
        deduct(
          optics,
          "BLOOM_THRESHOLD_TOO_LOW",
          18,
          `Bloom threshold ${fx.bloomThreshold} on '${l.name}' is below 0.80 cap.`,
          l.name
        );
      }
      if (
        fx.halationRadiusPx !== undefined &&
        fx.halationRadiusPx > snapshot.width * OPTICS_CAPS.halationRadiusMaxPctWidth + 0.5
      ) {
        deduct(
          optics,
          "HALATION_RADIUS_TOO_LARGE",
          15,
          `Halation radius ${fx.halationRadiusPx}px exceeds 1.5% of frame width.`,
          l.name
        );
      }
      if (fx.vignetteDarken !== undefined && fx.vignetteDarken > OPTICS_CAPS.vignetteMaxDarken + 0.01) {
        deduct(
          optics,
          "VIGNETTE_TOO_HEAVY",
          15,
          `Vignette darkening ${(fx.vignetteDarken * 100).toFixed(0)}% exceeds 25% cap.`,
          l.name
        );
      }
      if (fx.caPx !== undefined && fx.caPx > OPTICS_CAPS.chromaticAberrationCenterMaxPx) {
        deduct(
          optics,
          "EXCESSIVE_CA",
          20,
          `Chromatic aberration ${fx.caPx}px exceeds 2.0px center cap.`,
          l.name
        );
      }
    }
  }
  if (totalLightSweeps > OPTICS_CAPS.maxLightSweepPasses) {
    deduct(
      optics,
      "MULTIPLE_LIGHT_SWEEPS",
      20,
      `${totalLightSweeps} light-sweep passes detected (max ${OPTICS_CAPS.maxLightSweepPasses}).`
    );
  }
  if (pixelMetrics && pixelMetrics.highlightClipPct > 5.0) {
    deduct(
      optics,
      "HIGHLIGHT_CLIPPING",
      20,
      `Global highlight clipping ${pixelMetrics.highlightClipPct}% exceeds 5% optical cap.`
    );
  }

  // -------------------------------------------------------------------------
  // 7. Motion & Pacing (weight 15, DOM)
  // -------------------------------------------------------------------------
  const motion = mkCriterion("motionPacing", "Motion & pacing", "dom");
  const allWords = textLayers.reduce((acc, l) => acc + countWords(l.text ?? ""), 0);
  const requiredHold = computeMinHoldSeconds(allWords);

  for (const l of textLayers) {
    if (l.hasLinearSpatialKeyframes) {
      deduct(
        motion,
        "LINEAR_HERO_KEYFRAMES",
        25,
        `Hero text layer '${l.name}' uses linear spatial keyframes instead of an eased curve.`,
        l.name
      );
    }
    if (
      l.entranceDuration !== undefined &&
      (l.entranceDuration < MOTION_RULES.entranceMinSec - 0.02 ||
        l.entranceDuration > MOTION_RULES.entranceMaxSec + 0.02)
    ) {
      deduct(
        motion,
        "ENTRANCE_TIMING_OUT_OF_RANGE",
        12,
        `Layer '${l.name}' entrance ${l.entranceDuration}s outside [0.4, 1.2]s.`,
        l.name
      );
    }
    if (
      l.exitDuration !== undefined &&
      (l.exitDuration < MOTION_RULES.exitMinSec - 0.02 ||
        l.exitDuration > MOTION_RULES.exitMaxSec + 0.02)
    ) {
      deduct(
        motion,
        "EXIT_TIMING_OUT_OF_RANGE",
        10,
        `Layer '${l.name}' exit ${l.exitDuration}s outside [0.3, 0.8]s.`,
        l.name
      );
    }
    if (l.holdScaleDriftPct !== undefined && l.holdScaleDriftPct > MOTION_RULES.maxHoldScaleDriftPct) {
      deduct(
        motion,
        "EXCESSIVE_HOLD_DRIFT",
        12,
        `Layer '${l.name}' ambient hold drift ${l.holdScaleDriftPct}% exceeds 3% cap.`,
        l.name
      );
    }
    if (l.staggerMs !== undefined && l.staggerMs > 0) {
      if (
        l.staggerUnit === "character" &&
        (l.staggerMs < MOTION_RULES.charStaggerMinMs || l.staggerMs > MOTION_RULES.charStaggerMaxMs)
      ) {
        deduct(
          motion,
          "STAGGER_OUT_OF_RANGE",
          10,
          `Character stagger ${l.staggerMs}ms outside [20, 60]ms.`,
          l.name
        );
      }
      if (
        (l.staggerUnit === "word" || l.staggerUnit === "line") &&
        (l.staggerMs < MOTION_RULES.wordStaggerMinMs || l.staggerMs > MOTION_RULES.wordStaggerMaxMs)
      ) {
        deduct(
          motion,
          "STAGGER_OUT_OF_RANGE",
          10,
          `Word/line stagger ${l.staggerMs}ms outside [80, 150]ms.`,
          l.name
        );
      }
    }
  }

  // Reading-time hold check on primary title layer (or comp duration minus entrance/exit)
  const primaryText = textLayers.find((l) => l.role === "title" || l.role === "name") ?? textLayers[0];
  if (primaryText) {
    const measuredHold =
      primaryText.holdDuration ??
      Math.max(
        0,
        (primaryText.outPoint - primaryText.inPoint) -
          (primaryText.entranceDuration ?? 0.7) -
          (primaryText.exitDuration ?? 0.5)
      );
    if (measuredHold < requiredHold - 0.05) {
      hardFails.push({
        code: "HOLD_BELOW_READING_TIME",
        criterion: "motionPacing",
        layerName: primaryText.name,
        message: `Hold duration ${measuredHold.toFixed(2)}s is shorter than required reading time ${requiredHold.toFixed(2)}s (${allWords} words).`
      });
      deduct(
        motion,
        "HOLD_BELOW_READING_TIME",
        50,
        `Hold ${measuredHold.toFixed(2)}s < reading time ${requiredHold.toFixed(2)}s`,
        primaryText.name
      );
    }
  }

  const criteria: Record<RubricCriterionKey, RubricCriterionScore> = {
    hierarchy,
    legibilityContrast: legibility,
    layoutSafeArea: layout,
    typographyCraft: typography,
    colorPaletteHarmony: colorHarmony,
    opticalRestraint: optics,
    motionPacing: motion
  };

  const allScores = Object.values(criteria);
  const rawWeightedScore =
    Math.round(
      allScores.reduce((acc, c) => acc + (c.score * c.weight) / 100, 0) * 100
    ) / 100;
  const minCriterionScore = Math.min(...allScores.map((c) => c.score));
  const totalScore = hardFails.length > 0 ? 0 : rawWeightedScore;
  const passed = hardFails.length === 0 && totalScore >= 85 && minCriterionScore >= 60;

  return {
    compName: snapshot.compName,
    mode: pixelMetrics ? "dom+pixels" : "dom",
    renderedFrames: pixelMetrics ? 3 : 0,
    totalScore,
    rawWeightedScore,
    passed,
    minCriterionScore,
    hardFails,
    criteria,
    pixelSummary: pixelMetrics,
    critiquePrompt: pixelMetrics
      ? {
          schema: "{ criterion: string; issue: string; fix: string }[]",
          instructions:
            "Inspect the contact sheet alongside the deterministic rubric scores above. " +
            "Return a JSON array of { criterion, issue, fix } critiques focusing on typographic craft, " +
            "visual hierarchy, lighting restraint, and framing balance."
        }
      : undefined
  };
}
