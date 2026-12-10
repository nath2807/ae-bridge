/**
 * Typesetter (A4 — v2.3).
 * Knuth–Plass balanced line breaking, widow suppression, binary-search auto-fit,
 * A1 tracking compensation, optical kerning pair table, and title/subtitle hierarchy rules.
 */

import {
  LEADING_RULES,
  TRACKING_RULES,
  type TextCaseMode
} from "./rules.js";

/** Words that should stay bound to the following word rather than dangling at line end. */
const NON_BREAKING_PREFIXES = new Set([
  "a",
  "an",
  "the",
  "of",
  "in",
  "to",
  "at",
  "by",
  "on",
  "for",
  "or",
  "as",
  "dr.",
  "mr.",
  "ms.",
  "mrs.",
  "st.",
  "no.",
  "#"
]);

/** Manual optical kerning pair offsets (in 1/1000 em) for display sizes when optical kerning is unavailable. */
export const OPTICAL_KERNING_PAIRS: Record<string, number> = {
  AV: -65,
  AW: -50,
  AT: -55,
  AY: -65,
  VA: -65,
  WA: -50,
  TA: -55,
  YA: -65,
  LT: -55,
  LV: -60,
  LW: -45,
  LY: -60,
  FA: -45,
  PA: -45,
  To: -40,
  Tr: -35,
  Yo: -45,
  Ty: -40,
  We: -30,
  Wo: -30
};

export interface KerningAdjustment {
  index: number;
  pair: string;
  deltaTracking: number;
}

export interface BalancedLinesResult {
  lines: string[];
  text: string;
  raggedness: number;
  widowPrevented: boolean;
}

export function applyTextCase(text: string, caseMode: TextCaseMode): string {
  if (caseMode === "uppercase") return text.toUpperCase();
  if (caseMode === "lowercase") return text.toLowerCase();
  if (caseMode === "titlecase") {
    return text.replace(/\b([a-zA-Z])([a-zA-Z']*)/g, (_m, first: string, rest: string) =>
      first.toUpperCase() + rest.toLowerCase()
    );
  }
  return text;
}

/**
 * Computes recommended tracking (1/1000 em) per A1 rules by case and font size.
 * All-caps display titles receive optical tracking compensation (+100..+400).
 */
export function computeRuleTracking(
  caseMode: TextCaseMode,
  fontSizePx: number,
  isCaption = false,
  preferredTracking?: number
): number {
  if (isCaption) {
    const base = preferredTracking ?? TRACKING_RULES.captions.default;
    return Math.max(TRACKING_RULES.captions.min, Math.min(TRACKING_RULES.captions.max, Math.round(base)));
  }
  if (caseMode === "uppercase") {
    // Larger display caps need slightly tighter optical tracking than smaller kickers
    const opticalBase =
      preferredTracking ?? (fontSizePx >= 110 ? 180 : fontSizePx >= 72 ? 220 : 260);
    return Math.max(
      TRACKING_RULES.allCapsDisplay.min,
      Math.min(TRACKING_RULES.allCapsDisplay.max, Math.round(opticalBase))
    );
  }
  const base = preferredTracking ?? TRACKING_RULES.mixedDisplay.default;
  return Math.max(
    TRACKING_RULES.mixedDisplay.min,
    Math.min(TRACKING_RULES.mixedDisplay.max, Math.round(base))
  );
}

/**
 * Computes leading (in px) adhering to A1 display (1.0–1.15x) or body (1.2–1.35x) ratios.
 */
export function computeRuleLeading(
  fontSizePx: number,
  kind: "display" | "body",
  preferredRatio?: number
): number {
  const rule = LEADING_RULES[kind];
  const ratio =
    preferredRatio !== undefined
      ? Math.max(rule.min, Math.min(rule.max, preferredRatio))
      : rule.default;
  return Math.round(fontSizePx * ratio * 10) / 10;
}

/**
 * Groups short articles, prepositions, titles, and numeric prefixes with their following token
 * so Knuth–Plass breaks never orphan them at the end of a line.
 */
function tokenizeWithGlue(rawText: string): string[] {
  const rawWords = rawText.trim().split(/\s+/).filter(Boolean);
  const tokens: string[] = [];
  let i = 0;
  while (i < rawWords.length) {
    const w = rawWords[i];
    const lower = w.toLowerCase();
    const isShortPrefix =
      NON_BREAKING_PREFIXES.has(lower) ||
      /^[0-9]+$/.test(w) ||
      /^[A-Z]\.$/.test(w);
    if (isShortPrefix && i + 1 < rawWords.length) {
      tokens.push(`${w} ${rawWords[i + 1]}`);
      i += 2;
    } else {
      tokens.push(w);
      i += 1;
    }
  }
  return tokens;
}

/**
 * Knuth–Plass-inspired dynamic-programming line balancer minimizing raggedness (sum of squared slack)
 * across lines while suppressing single-word widows on the final line.
 */
export function balanceLines(
  rawText: string,
  maxLineWidth: number,
  maxLines = 3,
  measureWidth: (str: string) => number = (s) => s.length
): BalancedLinesResult {
  const clean = rawText.replace(/\r?\n/g, " ").replace(/\s+/g, " ").trim();
  if (!clean) {
    return { lines: [""], text: "", raggedness: 0, widowPrevented: false };
  }

  const totalWidth = measureWidth(clean);
  if (maxLines <= 1 || totalWidth <= maxLineWidth) {
    return { lines: [clean], text: clean, raggedness: 0, widowPrevented: false };
  }

  const tokens = tokenizeWithGlue(clean);
  const rawWordCount = clean.split(/\s+/).length;
  const n = tokens.length;

  // Determine optimal target number of lines (between 2 and min(maxLines, n))
  const minLinesNeeded = Math.max(2, Math.ceil(totalWidth / Math.max(1, maxLineWidth)));
  const targetLines = Math.min(maxLines, n, Math.max(2, minLinesNeeded));
  const idealWidth = totalWidth / targetLines;

  // DP: dp[k][i] = min cost to split tokens[0..i) into k lines
  const INF = 1e18;
  const dp: number[][] = Array.from({ length: targetLines + 1 }, () =>
    Array<number>(n + 1).fill(INF)
  );
  const prev: number[][] = Array.from({ length: targetLines + 1 }, () =>
    Array<number>(n + 1).fill(-1)
  );
  dp[0][0] = 0;

  for (let k = 1; k <= targetLines; k++) {
    for (let i = k; i <= n; i++) {
      for (let j = k - 1; j < i; j++) {
        if (dp[k - 1][j] >= INF) continue;
        const lineStr = tokens.slice(j, i).join(" ");
        const w = measureWidth(lineStr);
        // Penalize overflowing maxLineWidth heavily unless single token exceeds it
        const overflow = w > maxLineWidth ? Math.pow(w - maxLineWidth, 2) * 100 : 0;
        const diff = w - idealWidth;
        let cost = diff * diff + overflow;

        // Strong widow penalty: avoid 1-word final line when input has >= 4 words
        if (k === targetLines && i === n && rawWordCount >= 4) {
          const finalWords = lineStr.split(/\s+/).filter(Boolean).length;
          if (finalWords === 1) {
            cost += idealWidth * idealWidth * 50 + 5000;
          }
        }

        const total = dp[k - 1][j] + cost;
        if (total < dp[k][i]) {
          dp[k][i] = total;
          prev[k][i] = j;
        }
      }
    }
  }

  // Reconstruct best split
  const lines: string[] = [];
  let idx = n;
  let k = targetLines;
  while (k > 0 && idx > 0) {
    const start = prev[k][idx];
    if (start < 0) break;
    lines.unshift(tokens.slice(start, idx).join(" "));
    idx = start;
    k--;
  }

  if (lines.length === 0) {
    lines.push(clean);
  }

  // Post-check widow rescue if rawWords >= 4 and last line has 1 word
  let widowPrevented = false;
  if (rawWordCount >= 4 && lines.length >= 2) {
    const lastWords = lines[lines.length - 1].split(/\s+/).filter(Boolean);
    const prevWords = lines[lines.length - 2].split(/\s+/).filter(Boolean);
    if (lastWords.length === 1 && prevWords.length >= 3) {
      const moved = prevWords.pop()!;
      lines[lines.length - 2] = prevWords.join(" ");
      lines[lines.length - 1] = `${moved} ${lastWords[0]}`;
      widowPrevented = true;
    }
  } else if (rawWordCount >= 4) {
    const lastWords = lines[lines.length - 1].split(/\s+/).filter(Boolean);
    widowPrevented = lastWords.length >= 2;
  }

  const widths = lines.map((l) => measureWidth(l));
  const avgW = widths.reduce((a, b) => a + b, 0) / Math.max(1, widths.length);
  const raggedness =
    Math.round(
      widths.reduce((acc, w) => acc + Math.pow(w - avgW, 2), 0) * 100
    ) / 100;

  return {
    lines,
    text: lines.join("\n"),
    raggedness,
    widowPrevented
  };
}

/**
 * Binary-search auto-fit solver that finds the largest font size within [minSize, maxSize]
 * whose measured bounding box fits inside (maxWidth, maxHeight).
 */
export function computeAutoFitFontSize(
  measureAtSize: (fontSize: number) => { width: number; height: number },
  maxWidth: number,
  maxHeight: number,
  minSize = 24,
  maxSize = 240,
  iterations = 12
): { fontSize: number; measured: { width: number; height: number }; fits: boolean } {
  let lo = Math.max(8, minSize);
  let hi = Math.max(lo, maxSize);
  let bestSize = lo;
  let bestMeasured = measureAtSize(lo);
  let fits = bestMeasured.width <= maxWidth && bestMeasured.height <= maxHeight;

  for (let i = 0; i < iterations; i++) {
    const mid = Math.round(((lo + hi) / 2) * 2) / 2;
    const m = measureAtSize(mid);
    if (m.width <= maxWidth && m.height <= maxHeight) {
      bestSize = mid;
      bestMeasured = m;
      fits = true;
      lo = mid;
    } else {
      hi = mid;
    }
    if (hi - lo < 0.75) break;
  }

  return {
    fontSize: Math.round(bestSize * 10) / 10,
    measured: bestMeasured,
    fits
  };
}

/**
 * Scans display text for problematic optical kerning pairs (AV, AW, TA, LY, etc.).
 */
export function computeOpticalKerningPairs(
  text: string,
  fontSizePx: number
): KerningAdjustment[] {
  if (fontSizePx < 48 || text.length < 2) return [];
  const adjustments: KerningAdjustment[] = [];
  for (let i = 0; i < text.length - 1; i++) {
    const pair = text.slice(i, i + 2);
    const delta = OPTICAL_KERNING_PAIRS[pair];
    if (delta !== undefined) {
      adjustments.push({ index: i, pair, deltaTracking: delta });
    }
  }
  return adjustments;
}

/**
 * Ensures title vs subtitle font sizes maintain at least `minRatio` (default 1.6x).
 */
export function enforceTitleSubtitleHierarchy(
  titleSize: number,
  subtitleSize: number,
  minRatio = 1.6,
  minSubtitleSize = 34
): { titleSize: number; subtitleSize: number; adjusted: boolean; ratio: number } {
  const currentRatio = titleSize / Math.max(1, subtitleSize);
  if (currentRatio >= minRatio) {
    return {
      titleSize,
      subtitleSize,
      adjusted: false,
      ratio: Math.round(currentRatio * 100) / 100
    };
  }
  // Prefer shrinking subtitle if it stays >= minSubtitleSize; otherwise lift titleSize
  const candidateSub = Math.floor(titleSize / minRatio);
  if (candidateSub >= minSubtitleSize) {
    return {
      titleSize,
      subtitleSize: candidateSub,
      adjusted: true,
      ratio: Math.round((titleSize / candidateSub) * 100) / 100
    };
  }
  const liftedTitle = Math.ceil(subtitleSize * minRatio);
  return {
    titleSize: liftedTitle,
    subtitleSize,
    adjusted: true,
    ratio: Math.round((liftedTitle / subtitleSize) * 100) / 100
  };
}

/**
 * Estimates character-width metrics in pixels when running offline (before AE sourceRectAtTime).
 */
export function estimateTextBoxPx(
  text: string,
  fontSizePx: number,
  tracking = 0,
  leadingRatio = 1.12
): { width: number; height: number; lines: number } {
  const lines = text.split(/\r?\n/);
  const trackingPx = (tracking / 1000) * fontSizePx;
  let maxW = 0;
  for (const line of lines) {
    const len = line.length;
    // Average glyph advance ~0.58em for sans/serif, slightly wider for uppercase
    const upperCount = (line.match(/[A-Z]/g) || []).length;
    const upperRatio = len > 0 ? upperCount / len : 0;
    const avgAdvance = fontSizePx * (0.54 + upperRatio * 0.09);
    const w = len > 0 ? len * avgAdvance + Math.max(0, len - 1) * trackingPx : 0;
    if (w > maxW) maxW = w;
  }
  const height =
    lines.length === 1
      ? fontSizePx * 1.05
      : fontSizePx + (lines.length - 1) * fontSizePx * leadingRatio;
  return {
    width: Math.round(maxW),
    height: Math.round(height),
    lines: lines.length
  };
}
