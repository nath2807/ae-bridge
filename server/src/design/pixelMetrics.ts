/**
 * Pixel Metrics Engine (A7 — v2.3).
 * Computes local WCAG contrast per text box, 64x64 spectral-residual 2D-FFT saliency maps,
 * rule-of-thirds / center alignment, negative-space ratio, CIEDE2000 palette distance,
 * and highlight/saturation clipping using sharp + pure TypeScript DSP.
 */

import sharp from "sharp";
import { parseColorToRgb255, relativeLuminance } from "./rules.js";

export interface TextBoxRect {
  role: string;
  layerName: string;
  left: number;
  top: number;
  width: number;
  height: number;
  fontSize?: number;
}

export interface TextBoxPixelMetric {
  role: string;
  layerName: string;
  contrastRatio: number;
  clippedPixelPct: number;
  fgLuminance: number;
  bgLuminance: number;
  saliencyOverlap: number;
}

export interface SaliencyResult {
  gridSize: number;
  centroidX: number; // normalized 0..1
  centroidY: number; // normalized 0..1
  peakX: number; // normalized 0..1
  peakY: number; // normalized 0..1
  thirdsAlignmentScore: number; // 0..100
  centerAlignmentScore: number; // 0..100
  map: Float32Array;
}

export interface FramePixelMetrics {
  width: number;
  height: number;
  highlightClipPct: number;
  saturationClipPct: number;
  negativeSpaceRatio: number;
  saliency: Omit<SaliencyResult, "map">;
  paletteDeltaE: number | null;
  textBoxes: TextBoxPixelMetric[];
  minTextContrast: number | null;
  maxTextBoxClipPct: number;
}

// ---------------------------------------------------------------------------
// Pure TypeScript 1D / 2D Radix-2 FFT (for 64x64 Spectral-Residual Saliency)
// ---------------------------------------------------------------------------

function fft1d(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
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
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const ang = (sign * 2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let j = 0; j < half; j++) {
        const u = i + j;
        const v = u + half;
        const tRe = wRe * re[v] - wIm * im[v];
        const tIm = wRe * im[v] + wIm * re[v];
        re[v] = re[u] - tRe;
        im[v] = im[u] - tIm;
        re[u] += tRe;
        im[u] += tIm;
        const nextRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextRe;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i++) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

function fft2d(re: Float64Array, im: Float64Array, size: number, inverse = false): void {
  const rowRe = new Float64Array(size);
  const rowIm = new Float64Array(size);
  // Rows
  for (let y = 0; y < size; y++) {
    const off = y * size;
    for (let x = 0; x < size; x++) {
      rowRe[x] = re[off + x];
      rowIm[x] = im[off + x];
    }
    fft1d(rowRe, rowIm, inverse);
    for (let x = 0; x < size; x++) {
      re[off + x] = rowRe[x];
      im[off + x] = rowIm[x];
    }
  }
  // Columns
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      rowRe[y] = re[y * size + x];
      rowIm[y] = im[y * size + x];
    }
    fft1d(rowRe, rowIm, inverse);
    for (let y = 0; y < size; y++) {
      re[y * size + x] = rowRe[y];
      im[y * size + x] = rowIm[y];
    }
  }
}

/**
 * Hou & Zhang (2007) Spectral Residual Saliency on a 64x64 grayscale image.
 */
export function computeSpectralResidualSaliency(
  gray64: Uint8Array | Float32Array,
  size = 64
): SaliencyResult {
  const n = size * size;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    re[i] = (gray64[i] ?? 0) / 255;
  }

  fft2d(re, im, size, false);

  const logAmp = new Float64Array(n);
  const phase = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const mag = Math.hypot(re[i], im[i]);
    logAmp[i] = Math.log(mag + 1e-2);
    phase[i] = Math.atan2(im[i], re[i]);
  }

  // 3x3 periodic local average of log amplitude -> spectral residual (Hou & Zhang 2007)
  const residual = new Float64Array(n);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = (y + dy + size) % size;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = (x + dx + size) % size;
          sum += logAmp[ny * size + nx];
        }
      }
      const res = logAmp[y * size + x] - sum / 9;
      residual[y * size + x] = Math.max(-3, Math.min(3, res));
    }
  }

  // Reconstruct spatial saliency via inverse 2D FFT
  for (let i = 0; i < n; i++) {
    const amp = Math.exp(residual[i]);
    re[i] = amp * Math.cos(phase[i]);
    im[i] = amp * Math.sin(phase[i]);
  }
  fft2d(re, im, size, true);

  const rawSal = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    rawSal[i] = re[i] * re[i] + im[i] * im[i];
  }

  // Smooth with a 5x5 Gaussian-weighted kernel
  const map = new Float32Array(n);
  const gKernel = [1, 4, 6, 4, 1];
  let maxVal = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = 0;
      let wSum = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= size) continue;
        const wy = gKernel[dy + 2];
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= size) continue;
          const w = wy * gKernel[dx + 2];
          acc += rawSal[ny * size + nx] * w;
          wSum += w;
        }
      }
      const val = wSum > 0 ? acc / wSum : 0;
      map[y * size + x] = val;
      if (val > maxVal) maxVal = val;
    }
  }

  let sumW = 0;
  let sumX = 0;
  let sumY = 0;
  let peakX = 0.5;
  let peakY = 0.5;
  let peakVal = -1;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const normVal = maxVal > 1e-12 ? map[idx] / maxVal : 0;
      map[idx] = normVal;
      if (normVal > peakVal) {
        peakVal = normVal;
        peakX = (x + 0.5) / size;
        peakY = (y + 0.5) / size;
      }
      // Weight centroid towards upper saliency regions (above mean)
      const weight = normVal > 0.25 ? normVal : 0;
      sumW += weight;
      sumX += weight * ((x + 0.5) / size);
      sumY += weight * ((y + 0.5) / size);
    }
  }

  const centroidX = sumW > 0 ? sumX / sumW : 0.5;
  const centroidY = sumW > 0 ? sumY / sumW : 0.5;

  // Rule-of-thirds intersections (1/3, 2/3)
  const thirdsPts: Array<[number, number]> = [
    [1 / 3, 1 / 3],
    [2 / 3, 1 / 3],
    [1 / 3, 2 / 3],
    [2 / 3, 2 / 3]
  ];
  let minThirdsDist = 1;
  for (const [tx, ty] of thirdsPts) {
    const d = Math.hypot(centroidX - tx, centroidY - ty);
    if (d < minThirdsDist) minThirdsDist = d;
  }
  const thirdsAlignmentScore = Math.max(0, Math.min(100, Math.round((1 - minThirdsDist / 0.45) * 100)));
  const centerDist = Math.hypot(centroidX - 0.5, centroidY - 0.5);
  const centerAlignmentScore = Math.max(0, Math.min(100, Math.round((1 - centerDist / 0.5) * 100)));

  return {
    gridSize: size,
    centroidX: Math.round(centroidX * 1000) / 1000,
    centroidY: Math.round(centroidY * 1000) / 1000,
    peakX: Math.round(peakX * 1000) / 1000,
    peakY: Math.round(peakY * 1000) / 1000,
    thirdsAlignmentScore,
    centerAlignmentScore,
    map
  };
}

// ---------------------------------------------------------------------------
// CIE Lab & CIEDE2000 Color Distance
// ---------------------------------------------------------------------------

export function rgb255ToLab(rgb: [number, number, number]): [number, number, number] {
  const lin = rgb.map((c) => {
    const s = Math.max(0, Math.min(1, c / 255));
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const x = (lin[0] * 0.4124564 + lin[1] * 0.3575761 + lin[2] * 0.1804375) / 0.95047;
  const y = lin[0] * 0.2126729 + lin[1] * 0.7151522 + lin[2] * 0.072175;
  const z = (lin[0] * 0.0193339 + lin[1] * 0.119192 + lin[2] * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE2000(
  lab1: [number, number, number],
  lab2: [number, number, number]
): number {
  const [L1, a1, b1] = lab1;
  const [L2, a2, b2] = lab2;
  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;

  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);

  const hp = (ap: number, b: number) => {
    if (ap === 0 && b === 0) return 0;
    const h = Math.atan2(b, ap) * deg;
    return h >= 0 ? h : h + 360;
  };
  const h1p = hp(a1p, b1);
  const h2p = hp(a2p, b2);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);

  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;
  let hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbarp /= 2;
    else if (h1p + h2p < 360) hbarp = (h1p + h2p + 360) / 2;
    else hbarp = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((hbarp - 30) * rad) +
    0.24 * Math.cos(2 * hbarp * rad) +
    0.32 * Math.cos((3 * hbarp + 6) * rad) -
    0.2 * Math.cos((4 * hbarp - 63) * rad);

  const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)));
  const Lbarp50Sq = Math.pow(Lbarp - 50, 2);
  const SL = 1 + (0.015 * Lbarp50Sq) / Math.sqrt(20 + Lbarp50Sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * rad) * RC;

  const termL = dLp / SL;
  const termC = dCp / SC;
  const termH = dHp / SH;
  const dE = Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH);
  return Math.round(dE * 100) / 100;
}

/**
 * Evaluates a PNG/JPEG frame buffer for all A7 pixel metrics.
 */
export async function analyzeDesignFramePixels(
  imageBuffer: Buffer,
  options?: {
    textBoxes?: TextBoxRect[];
    compWidth?: number;
    compHeight?: number;
    targetPaletteHex?: string[];
  }
): Promise<FramePixelMetrics> {
  const { data: rgba, info } = await sharp(imageBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const totalPixels = Math.max(1, width * height);

  // 1. Global highlight & saturation clipping + negative space (low gradient fraction)
  let clippedHigh = 0;
  let clippedSat = 0;
  let lowGradPixels = 0;
  const luma = new Float32Array(totalPixels);

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sampleCount = 0;
  const stride = Math.max(1, Math.floor(Math.sqrt(totalPixels / 1600)));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const p = i * 4;
      const r = rgba[p];
      const g = rgba[p + 1];
      const b = rgba[p + 2];
      luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (r >= 252 && g >= 252 && b >= 252) clippedHigh++;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      if (maxC >= 250 && maxC - minC >= 235) clippedSat++;
      if (x % stride === 0 && y % stride === 0) {
        sumR += r;
        sumG += g;
        sumB += b;
        sampleCount++;
      }
    }
  }

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx = Math.abs(luma[i + 1] - luma[i - 1]);
      const gy = Math.abs(luma[i + width] - luma[i - width]);
      if (gx + gy < 12) lowGradPixels++;
    }
  }
  const interiorPixels = Math.max(1, (width - 2) * (height - 2));
  const negativeSpaceRatio = Math.round((lowGradPixels / interiorPixels) * 1000) / 1000;

  // 2. 64x64 Spectral-Residual Saliency
  const gray64Buf = await sharp(imageBuffer)
    .grayscale()
    .resize(64, 64, { fit: "fill" })
    .raw()
    .toBuffer();
  const saliencyFull = computeSpectralResidualSaliency(gray64Buf, 64);

  // 3. Palette ΔE2000 against target palette (nearest palette swatch from mean + sampled clusters)
  let paletteDeltaE: number | null = null;
  if (options?.targetPaletteHex && options.targetPaletteHex.length > 0 && sampleCount > 0) {
    const targetLabs = options.targetPaletteHex.map((hex) => rgb255ToLab(parseColorToRgb255(hex)));
    let totalMinDe = 0;
    let evalCount = 0;
    const step = Math.max(1, Math.floor(Math.sqrt(totalPixels / 256)));
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const p = (y * width + x) * 4;
        const pxLab = rgb255ToLab([rgba[p], rgba[p + 1], rgba[p + 2]]);
        let best = Infinity;
        for (const tLab of targetLabs) {
          const de = deltaE2000(pxLab, tLab);
          if (de < best) best = de;
        }
        totalMinDe += best;
        evalCount++;
      }
    }
    paletteDeltaE = evalCount > 0 ? Math.round((totalMinDe / evalCount) * 100) / 100 : null;
  }

  // 4. Per-text-box local WCAG contrast & clipped pixel %
  const scaleX = width / Math.max(1, options?.compWidth ?? width);
  const scaleY = height / Math.max(1, options?.compHeight ?? height);
  const textBoxMetrics: TextBoxPixelMetric[] = [];

  for (const box of options?.textBoxes ?? []) {
    const bx0 = Math.max(0, Math.min(width - 1, Math.floor(box.left * scaleX)));
    const by0 = Math.max(0, Math.min(height - 1, Math.floor(box.top * scaleY)));
    const bx1 = Math.max(bx0 + 1, Math.min(width, Math.ceil((box.left + box.width) * scaleX)));
    const by1 = Math.max(by0 + 1, Math.min(height, Math.ceil((box.top + box.height) * scaleY)));

    // Collect luminance samples inside the box and in an outer ring for background baseline
    const innerLums: number[] = [];
    let boxClipped = 0;
    let boxCount = 0;
    for (let y = by0; y < by1; y++) {
      for (let x = bx0; x < bx1; x++) {
        const p = (y * width + x) * 4;
        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        innerLums.push(relativeLuminance([r, g, b]));
        if (r >= 253 && g >= 253 && b >= 253) boxClipped++;
        boxCount++;
      }
    }

    const pad = Math.max(4, Math.round(Math.min(width, height) * 0.02));
    const rx0 = Math.max(0, bx0 - pad);
    const ry0 = Math.max(0, by0 - pad);
    const rx1 = Math.min(width, bx1 + pad);
    const ry1 = Math.min(height, by1 + pad);
    const ringLums: number[] = [];
    for (let y = ry0; y < ry1; y++) {
      for (let x = rx0; x < rx1; x++) {
        if (x >= bx0 && x < bx1 && y >= by0 && y < by1) continue;
        const p = (y * width + x) * 4;
        ringLums.push(relativeLuminance([rgba[p], rgba[p + 1], rgba[p + 2]]));
      }
    }

    innerLums.sort((a, b) => a - b);
    ringLums.sort((a, b) => a - b);

    const bgLum =
      ringLums.length > 0
        ? ringLums[Math.floor(ringLums.length * 0.5)]
        : innerLums.length > 0
          ? innerLums[Math.floor(innerLums.length * 0.2)]
          : 0;

    // Foreground text is whichever tail (top 95th or bottom 5th) differs most from local bg
    const p95 = innerLums.length > 0 ? innerLums[Math.min(innerLums.length - 1, Math.floor(innerLums.length * 0.95))] : bgLum;
    const p05 = innerLums.length > 0 ? innerLums[Math.floor(innerLums.length * 0.05)] : bgLum;
    const fgLum = Math.abs(p95 - bgLum) >= Math.abs(p05 - bgLum) ? p95 : p05;

    const lighter = Math.max(fgLum, bgLum);
    const darker = Math.min(fgLum, bgLum);
    const contrastRatio = Math.round(((lighter + 0.05) / (darker + 0.05)) * 100) / 100;

    // Average saliency inside text box in 64x64 grid
    const sx0 = Math.max(0, Math.min(63, Math.floor((bx0 / width) * 64)));
    const sx1 = Math.max(sx0 + 1, Math.min(64, Math.ceil((bx1 / width) * 64)));
    const sy0 = Math.max(0, Math.min(63, Math.floor((by0 / height) * 64)));
    const sy1 = Math.max(sy0 + 1, Math.min(64, Math.ceil((by1 / height) * 64)));
    let salSum = 0;
    let salN = 0;
    for (let sy = sy0; sy < sy1; sy++) {
      for (let sx = sx0; sx < sx1; sx++) {
        salSum += saliencyFull.map[sy * 64 + sx];
        salN++;
      }
    }

    textBoxMetrics.push({
      role: box.role,
      layerName: box.layerName,
      contrastRatio,
      clippedPixelPct: boxCount > 0 ? Math.round((boxClipped / boxCount) * 10000) / 100 : 0,
      fgLuminance: Math.round(fgLum * 1000) / 1000,
      bgLuminance: Math.round(bgLum * 1000) / 1000,
      saliencyOverlap: salN > 0 ? Math.round((salSum / salN) * 1000) / 1000 : 0
    });
  }

  const minTextContrast =
    textBoxMetrics.length > 0
      ? Math.min(...textBoxMetrics.map((t) => t.contrastRatio))
      : null;
  const maxTextBoxClipPct =
    textBoxMetrics.length > 0
      ? Math.max(...textBoxMetrics.map((t) => t.clippedPixelPct))
      : 0;

  const { map: _omitMap, ...saliencySummary } = saliencyFull;

  return {
    width,
    height,
    highlightClipPct: Math.round((clippedHigh / totalPixels) * 10000) / 100,
    saturationClipPct: Math.round((clippedSat / totalPixels) * 10000) / 100,
    negativeSpaceRatio,
    saliency: saliencySummary,
    paletteDeltaE,
    textBoxes: textBoxMetrics,
    minTextContrast,
    maxTextBoxClipPct
  };
}
