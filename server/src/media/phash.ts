/**
 * 64-bit Perceptual Difference Hash (dHash) for Near-Duplicate Shot Detection (B2 — v2.4).
 * Hamming distance <= 10 indicates a near-duplicate keyframe.
 */

import sharp from "sharp";

/**
 * Computes a 64-bit dHash as a 16-character lowercase hex string from any image buffer.
 */
export async function computeDHash64(imageBuffer: Buffer): Promise<string> {
  const { data } = await sharp(imageBuffer)
    .grayscale()
    .resize(9, 8, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let hi = 0;
  let lo = 0;
  let bitIdx = 0;

  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = data[y * 9 + x];
      const right = data[y * 9 + x + 1];
      if (left > right) {
        if (bitIdx < 32) {
          hi = (hi | (1 << (31 - bitIdx))) >>> 0;
        } else {
          lo = (lo | (1 << (63 - bitIdx))) >>> 0;
        }
      }
      bitIdx++;
    }
  }

  return hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
}

/**
 * Computes exact bit-level Hamming distance (0..64) between two 16-hex-char 64-bit dHashes.
 */
export function hammingDistance64(hashA: string, hashB: string): number {
  const a = String(hashA || "").trim().toLowerCase().padStart(16, "0");
  const b = String(hashB || "").trim().toLowerCase().padStart(16, "0");
  if (a.length !== 16 || b.length !== 16) return 64;

  const hiA = parseInt(a.slice(0, 8), 16) >>> 0;
  const loA = parseInt(a.slice(8, 16), 16) >>> 0;
  const hiB = parseInt(b.slice(0, 8), 16) >>> 0;
  const loB = parseInt(b.slice(8, 16), 16) >>> 0;

  let xHi = (hiA ^ hiB) >>> 0;
  let xLo = (loA ^ loB) >>> 0;
  let dist = 0;

  while (xHi !== 0) {
    xHi &= xHi - 1;
    dist++;
  }
  while (xLo !== 0) {
    xLo &= xLo - 1;
    dist++;
  }
  return dist;
}

export function areNearDuplicateHashes(
  hashA: string,
  hashB: string,
  threshold = 10
): boolean {
  return hammingDistance64(hashA, hashB) <= threshold;
}
