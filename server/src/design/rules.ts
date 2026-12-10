/**
 * Cinema Design & Art-Direction Rule Base (A1 — v2.3).
 * Versioned design craft constants used both to BUILD TitleSpecs and to SCORE comps in the rubric.
 */

export const DESIGN_RULES_VERSION = "2.3.0";

export type AspectPreset = "16:9" | "2.39:1" | "9:16" | "1:1" | "4:5";
export type SafeAreaProfile =
  | "broadcast_16x9"
  | "cinema_239"
  | "social_9x16"
  | "social_9x16_tiktok"
  | "social_9x16_reels"
  | "social_9x16_shorts"
  | "social_1x1"
  | "social_4x5";

export type FontRole =
  | "displaySerif"
  | "editorialSerif"
  | "didoneSerif"
  | "geometricSans"
  | "groteskSans"
  | "condensedDisplay"
  | "monoTech";

export type DesignGenre =
  | "drama"
  | "indie"
  | "scifi"
  | "thriller"
  | "blockbuster"
  | "horror"
  | "documentary"
  | "tech"
  | "luxury"
  | "sports"
  | "noir"
  | "series"
  | "creator"
  | "editorial"
  | "brand"
  | "social"
  | "event"
  | "comic";

export type TextCaseMode = "uppercase" | "mixed" | "titlecase" | "lowercase";

export interface SafeRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface SafeAreaSpec {
  actionSafeRatio: number;
  titleSafeRatio: number;
  /** Optional explicit normalized inset margins (top/bottom/left/right as fraction of comp dimension). */
  insets?: {
    top: number;
    bottom: number;
    left: number;
    right: number;
  };
  description: string;
}

/**
 * EBU R 95 & Social UI safe areas (Plan §A1 & §8.1).
 * 9:16 at 1080x1920 excludes top 250px (0.1302), bottom 480px (0.25), right 140px (0.1296), left 64px (0.0593).
 */
export const SAFE_AREA_SPECS: Record<SafeAreaProfile, SafeAreaSpec> = {
  broadcast_16x9: {
    actionSafeRatio: 0.93,
    titleSafeRatio: 0.9,
    insets: { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05 },
    description: "EBU R 95 16:9 broadcast/web safe zones (93% action, 90% title)"
  },
  cinema_239: {
    actionSafeRatio: 0.93,
    titleSafeRatio: 0.9,
    insets: { top: 0.14, bottom: 0.14, left: 0.06, right: 0.06 },
    description: "2.39:1 scope letterbox inside 16:9 keeping text inside scope aperture"
  },
  social_9x16: {
    actionSafeRatio: 0.94,
    titleSafeRatio: 0.88,
    insets: {
      top: 250 / 1920,
      bottom: 480 / 1920,
      left: 64 / 1080,
      right: 140 / 1080
    },
    description: "9:16 vertical social safe zone clearing top 250px, bottom 480px, right 140px at 1080x1920"
  },
  social_9x16_tiktok: {
    actionSafeRatio: 0.94,
    titleSafeRatio: 0.88,
    insets: {
      top: 250 / 1920,
      bottom: 500 / 1920,
      left: 64 / 1080,
      right: 150 / 1080
    },
    description: "TikTok 9:16 UI exclusion zone"
  },
  social_9x16_reels: {
    actionSafeRatio: 0.94,
    titleSafeRatio: 0.88,
    insets: {
      top: 260 / 1920,
      bottom: 480 / 1920,
      left: 64 / 1080,
      right: 140 / 1080
    },
    description: "Instagram Reels 9:16 UI exclusion zone"
  },
  social_9x16_shorts: {
    actionSafeRatio: 0.94,
    titleSafeRatio: 0.88,
    insets: {
      top: 240 / 1920,
      bottom: 460 / 1920,
      left: 64 / 1080,
      right: 140 / 1080
    },
    description: "YouTube Shorts 9:16 UI exclusion zone"
  },
  social_1x1: {
    actionSafeRatio: 0.95,
    titleSafeRatio: 0.9,
    insets: { top: 0.05, bottom: 0.05, left: 0.05, right: 0.05 },
    description: "1:1 square social feed (95% action, 90% title)"
  },
  social_4x5: {
    actionSafeRatio: 0.95,
    titleSafeRatio: 0.9,
    insets: { top: 0.05, bottom: 0.15, left: 0.05, right: 0.05 },
    description: "4:5 portrait feed reserving lower 15% for caption/CTA UI"
  }
};

export function inferSafeAreaProfile(
  width: number,
  height: number,
  aspect?: AspectPreset
): SafeAreaProfile {
  if (aspect === "2.39:1") return "cinema_239";
  if (aspect === "9:16") return "social_9x16";
  if (aspect === "1:1") return "social_1x1";
  if (aspect === "4:5") return "social_4x5";
  const ratio = width / Math.max(1, height);
  if (ratio < 0.7) return "social_9x16";
  if (ratio < 0.9) return "social_4x5";
  if (ratio < 1.15) return "social_1x1";
  if (ratio > 2.2) return "cinema_239";
  return "broadcast_16x9";
}

export function getTitleSafeRect(
  width: number,
  height: number,
  profile?: SafeAreaProfile,
  aspect?: AspectPreset
): SafeRect {
  const resolvedProfile = profile ?? inferSafeAreaProfile(width, height, aspect);
  const spec = SAFE_AREA_SPECS[resolvedProfile] ?? SAFE_AREA_SPECS.broadcast_16x9;
  const insets = spec.insets ?? {
    top: (1 - spec.titleSafeRatio) / 2,
    bottom: (1 - spec.titleSafeRatio) / 2,
    left: (1 - spec.titleSafeRatio) / 2,
    right: (1 - spec.titleSafeRatio) / 2
  };
  const left = Math.round(width * insets.left);
  const right = Math.round(width * (1 - insets.right));
  const top = Math.round(height * insets.top);
  const bottom = Math.round(height * (1 - insets.bottom));
  return {
    left,
    top,
    right,
    bottom,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top)
  };
}

export const MODULAR_TYPE_SCALES = [1.25, 1.333, 1.5, 1.618] as const;

export const LEADING_RULES = {
  display: { min: 1.0, max: 1.15, default: 1.08 },
  body: { min: 1.2, max: 1.35, default: 1.28 }
} as const;

/** Tracking ranges in AE units (1/1000 em). */
export const TRACKING_RULES = {
  allCapsDisplay: { min: 100, max: 400, default: 220 },
  mixedDisplay: { min: -10, max: 30, default: 5 },
  captions: { min: 0, max: 20, default: 10 },
  smallCaps: { min: 60, max: 220, default: 120 }
} as const;

/** Minimum text sizes at 1080p reference height (scale linearly with comp height / 1080). */
export const MIN_TEXT_SIZE_1080P = {
  body: 40,
  caption: 40,
  lowerThirdName: 54,
  lowerThirdRole: 34,
  kicker: 28,
  subtitle: 34,
  title: 68,
  credit: 32
} as const;

export function getMinTextSizeForComp(
  kind: keyof typeof MIN_TEXT_SIZE_1080P,
  compHeight: number,
  compWidth?: number
): number {
  const shortEdge = compWidth !== undefined ? Math.min(compWidth, compHeight) : compHeight;
  const scale = Math.max(0.4, shortEdge / 1080);
  return Math.round(MIN_TEXT_SIZE_1080P[kind] * scale);
}

export const FONT_DISCIPLINE = {
  maxFamilies: 2,
  maxWeights: 3,
  heavyTitleGenres: new Set<DesignGenre>(["blockbuster", "sports", "comic"])
} as const;

/**
 * Abstract font roles mapped to ordered cross-platform fallback PostScript names
 * (OFL / Adobe Fonts / Windows / macOS). Resolved dynamically via ae_list_fonts when connected.
 */
export const FONT_ROLE_FALLBACKS: Record<FontRole, string[]> = {
  displaySerif: [
    "Cinzel-Regular",
    "CormorantGaramond-SemiBold",
    "PlayfairDisplay-Regular",
    "TrajanPro3-Regular",
    "Georgia",
    "TimesNewRomanPSMT"
  ],
  editorialSerif: [
    "CormorantGaramond-Regular",
    "LibreBaskerville-Regular",
    "PlayfairDisplay-Regular",
    "Georgia",
    "Baskerville",
    "TimesNewRomanPSMT"
  ],
  didoneSerif: [
    "PlayfairDisplay-Regular",
    "BodoniSvtyTwoITCTT-Book",
    "Didot",
    "Cinzel-Regular",
    "Georgia",
    "TimesNewRomanPSMT"
  ],
  geometricSans: [
    "Montserrat-Regular",
    "Futura-Medium",
    "AvenirNext-Regular",
    "CenturyGothic",
    "SegoeUI",
    "ArialMT"
  ],
  groteskSans: [
    "Inter-Regular",
    "SpaceGrotesk-Regular",
    "HelveticaNeue",
    "SegoeUI",
    "ArialMT"
  ],
  condensedDisplay: [
    "BebasNeue-Regular",
    "Oswald-Bold",
    "DINCondensed-Bold",
    "Bahnschrift",
    "Impact",
    "Arial-BoldMT"
  ],
  monoTech: [
    "JetBrainsMono-Regular",
    "SpaceMono-Regular",
    "IBMPlexMono",
    "Consolas",
    "CourierNewPSMT"
  ]
};

export function resolveFontRole(
  role: FontRole,
  installedFonts?: string[]
): { font: string; fallbackUsed: boolean; matchedFromInstalled: boolean } {
  const chain = FONT_ROLE_FALLBACKS[role] ?? FONT_ROLE_FALLBACKS.groteskSans;
  if (installedFonts && installedFonts.length > 0) {
    const installedLower = new Map<string, string>();
    for (const f of installedFonts) {
      installedLower.set(f.toLowerCase(), f);
    }
    for (let i = 0; i < chain.length; i++) {
      const candidate = chain[i];
      const exact = installedLower.get(candidate.toLowerCase());
      if (exact) {
        return { font: exact, fallbackUsed: i > 0, matchedFromInstalled: true };
      }
      // Prefix / family stem match
      const stem = candidate.split("-")[0].toLowerCase();
      for (const [low, orig] of installedLower.entries()) {
        if (low.startsWith(stem)) {
          return { font: orig, fallbackUsed: i > 0, matchedFromInstalled: true };
        }
      }
    }
  }
  return { font: chain[0], fallbackUsed: false, matchedFromInstalled: false };
}

export const CONTRAST_RULES = {
  smallTextMinRatio: 4.5,
  largeDisplayMinRatio: 3.0,
  largeTextPxAt1080p: 48,
  hardFailMinRatio: 3.0
} as const;

export const MOTION_RULES = {
  entranceMinSec: 0.4,
  entranceMaxSec: 1.2,
  exitMinSec: 0.3,
  exitMaxSec: 0.8,
  charStaggerMinMs: 20,
  charStaggerMaxMs: 60,
  wordStaggerMinMs: 80,
  wordStaggerMaxMs: 150,
  maxHoldScaleDriftPct: 3.0,
  maxGlitchFrames: 3
} as const;

export const OPTICS_CAPS = {
  bloomThresholdMin: 0.8,
  halationRadiusMaxPctWidth: 0.015,
  grainAmountBase1080p: 1.0,
  vignetteMaxDarken: 0.25,
  chromaticAberrationCenterMaxPx: 2.0,
  maxStrokeRatioOfFontSize: 0.04,
  maxLightSweepPasses: 1
} as const;

export type OpticsProfileName = "restrained" | "filmic" | "blockbuster" | "vintage";

export interface OpticsProfileSpec {
  name: OpticsProfileName;
  bloomThreshold: number; // 0.80..1.0
  bloomIntensity: number; // 0..1
  bloomRadiusPx1080p: number;
  halationIntensity: number; // 0..1
  halationRadiusPctWidth: number; // <= 0.015
  grainIntensity: number; // 0..1
  vignetteDarken: number; // <= 0.25
  chromaticAberrationPx: number; // <= 2.0
  description: string;
}

export const OPTICS_PROFILES: Record<OpticsProfileName, OpticsProfileSpec> = {
  restrained: {
    name: "restrained",
    bloomThreshold: 0.92,
    bloomIntensity: 0.14,
    bloomRadiusPx1080p: 18,
    halationIntensity: 0.08,
    halationRadiusPctWidth: 0.006,
    grainIntensity: 0.18,
    vignetteDarken: 0.12,
    chromaticAberrationPx: 0,
    description: "Minimal prestige polish with subtle vignette and fine grain"
  },
  filmic: {
    name: "filmic",
    bloomThreshold: 0.86,
    bloomIntensity: 0.26,
    bloomRadiusPx1080p: 28,
    halationIntensity: 0.22,
    halationRadiusPctWidth: 0.011,
    grainIntensity: 0.32,
    vignetteDarken: 0.18,
    chromaticAberrationPx: 0.8,
    description: "35mm theatrical halation, soft highlight bloom, and natural grain"
  },
  blockbuster: {
    name: "blockbuster",
    bloomThreshold: 0.82,
    bloomIntensity: 0.42,
    bloomRadiusPx1080p: 42,
    halationIntensity: 0.25,
    halationRadiusPctWidth: 0.014,
    grainIntensity: 0.24,
    vignetteDarken: 0.22,
    chromaticAberrationPx: 1.4,
    description: "High-impact theatrical glow and subtle edge aberration within caps"
  },
  vintage: {
    name: "vintage",
    bloomThreshold: 0.84,
    bloomIntensity: 0.3,
    bloomRadiusPx1080p: 32,
    halationIntensity: 0.34,
    halationRadiusPctWidth: 0.015,
    grainIntensity: 0.48,
    vignetteDarken: 0.25,
    chromaticAberrationPx: 1.6,
    description: "Warm archival halation and tactile film grain clamped to broadcast caps"
  }
};

export function clampOpticsParams(
  profile: OpticsProfileSpec,
  intensity = 1.0,
  compWidth = 1920
): {
  bloomThreshold: number;
  bloomIntensity: number;
  bloomRadiusPx: number;
  halationIntensity: number;
  halationRadiusPx: number;
  grainAmount: number;
  vignetteDarken: number;
  chromaticAberrationPx: number;
} {
  const k = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 1));
  const widthScale = Math.max(0.5, compWidth / 1920);
  const maxHalationPx = compWidth * OPTICS_CAPS.halationRadiusMaxPctWidth;
  return {
    bloomThreshold: Math.max(OPTICS_CAPS.bloomThresholdMin, Math.min(0.99, profile.bloomThreshold)),
    bloomIntensity: Math.round(profile.bloomIntensity * k * 1000) / 1000,
    bloomRadiusPx: Math.round(profile.bloomRadiusPx1080p * widthScale * 10) / 10,
    halationIntensity: Math.round(profile.halationIntensity * k * 1000) / 1000,
    halationRadiusPx: Math.min(maxHalationPx, Math.round(compWidth * profile.halationRadiusPctWidth * 10) / 10),
    grainAmount: Math.round(profile.grainIntensity * k * widthScale * 1000) / 1000,
    vignetteDarken: Math.min(OPTICS_CAPS.vignetteMaxDarken, Math.round(profile.vignetteDarken * k * 1000) / 1000),
    chromaticAberrationPx: Math.min(
      OPTICS_CAPS.chromaticAberrationCenterMaxPx,
      Math.round(profile.chromaticAberrationPx * k * 100) / 100
    )
  };
}

/**
 * Reading-time rule: hold >= max(2.0 s, words / 3 + 1.0 s).
 */
export function computeMinHoldSeconds(wordCount: number): number {
  const words = Math.max(0, wordCount);
  return Math.round(Math.max(2.0, words / 3 + 1.0) * 100) / 100;
}

export function countWords(text: string): number {
  const trimmed = String(text || "").trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Parse hex color (#RGB or #RRGGBB) or [r,g,b] (0..1 or 0..255) into sRGB [0..255].
 */
export function parseColorToRgb255(color: string | number[]): [number, number, number] {
  if (Array.isArray(color)) {
    const r = Number(color[0] ?? 0);
    const g = Number(color[1] ?? 0);
    const b = Number(color[2] ?? 0);
    const maxC = Math.max(r, g, b);
    const mult = maxC <= 1.0 ? 255 : 1;
    return [
      Math.max(0, Math.min(255, Math.round(r * mult))),
      Math.max(0, Math.min(255, Math.round(g * mult))),
      Math.max(0, Math.min(255, Math.round(b * mult)))
    ];
  }
  let hex = String(color || "#FFFFFF").trim().replace(/^#/, "");
  if (hex.length === 3) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return [255, 255, 255];
  }
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16)
  ];
}

export function relativeLuminance(rgb255: [number, number, number]): number {
  const lin = rgb255.map((c) => {
    const s = Math.max(0, Math.min(1, c / 255));
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function wcagContrastRatio(
  fg: string | number[],
  bg: string | number[]
): number {
  const l1 = relativeLuminance(parseColorToRgb255(fg));
  const l2 = relativeLuminance(parseColorToRgb255(bg));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;
}

export function isHeavyFontName(fontName: string): boolean {
  return /\b(black|heavy|ultra|extrabold|extrablack|impact|poster)\b|-(black|heavy|ultra|extrabold)/i.test(
    fontName
  );
}
