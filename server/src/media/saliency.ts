/**
 * Shot Saliency Tracking & Critically-Damped Spring Smoothing (B2 & B7 — v2.4/v2.5).
 * Feeds smart reframing (9:16, 1:1, 4:5) and shot composition scoring.
 */

import sharp from "sharp";
import { computeSpectralResidualSaliency } from "../design/pixelMetrics.js";

export interface SaliencyPoint {
  time: number;
  cx: number; // normalized 0..1
  cy: number; // normalized 0..1
  thirdsScore: number;
  centerScore: number;
}

/**
 * Computes saliency centroid & composition alignment for a single frame buffer.
 */
export async function analyzeFrameSaliency(
  frameBuffer: Buffer,
  time: number
): Promise<SaliencyPoint> {
  const gray64 = await sharp(frameBuffer)
    .grayscale()
    .resize(64, 64, { fit: "fill" })
    .raw()
    .toBuffer();
  const sal = computeSpectralResidualSaliency(gray64, 64);
  return {
    time: Math.round(time * 1000) / 1000,
    cx: sal.centroidX,
    cy: sal.centroidY,
    thirdsScore: sal.thirdsAlignmentScore,
    centerScore: sal.centerAlignmentScore
  };
}

/**
 * Smooths a saliency track using a critically-damped spring filter so reframing pans
 * feel organic with zero micro-jitter and stay clamped inside [margin, 1 - margin].
 */
export function smoothSaliencyTrack(
  points: SaliencyPoint[],
  options?: { stiffness?: number; clampMinX?: number; clampMaxX?: number }
): SaliencyPoint[] {
  if (points.length <= 1) return points.map((p) => ({ ...p }));
  const omega = Math.max(0.5, options?.stiffness ?? 3.5);
  const minX = options?.clampMinX ?? 0.15;
  const maxX = options?.clampMaxX ?? 0.85;

  const out: SaliencyPoint[] = [];
  let x = Math.max(minX, Math.min(maxX, points[0].cx));
  let y = Math.max(0.15, Math.min(0.85, points[0].cy));
  let vx = 0;
  let vy = 0;

  out.push({ ...points[0], cx: round3(x), cy: round3(y) });

  for (let i = 1; i < points.length; i++) {
    const dt = Math.max(0.016, Math.min(1.0, points[i].time - points[i - 1].time));
    const targetX = Math.max(minX, Math.min(maxX, points[i].cx));
    const targetY = Math.max(0.15, Math.min(0.85, points[i].cy));

    // Critically damped spring analytical integration: x'' + 2*w*x' + w^2*(x - target) = 0
    const exp = Math.exp(-omega * dt);
    const dx = x - targetX;
    const dy = y - targetY;
    const c1x = dx;
    const c2x = vx + omega * dx;
    const c1y = dy;
    const c2y = vy + omega * dy;

    x = targetX + (c1x + c2x * dt) * exp;
    vx = (c2x - omega * (c1x + c2x * dt)) * exp;
    y = targetY + (c1y + c2y * dt) * exp;
    vy = (c2y - omega * (c1y + c2y * dt)) * exp;

    x = Math.max(minX, Math.min(maxX, x));
    y = Math.max(0.15, Math.min(0.85, y));

    out.push({
      ...points[i],
      cx: round3(x),
      cy: round3(y)
    });
  }

  return out;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
