import zlib from "zlib";
import sharp from "sharp";

export interface CaptureColorSettings {
  bitsPerChannel?: number; // 8 | 16 | 32
  workingSpace?: string;
  workingGamma?: number; // 2.2 | 2.4
  linearizeWorkingSpace?: boolean;
  linearBlending?: boolean;
  aeVersion?: string;
  /** Optional explicit HDR headroom multiplier (AE 26/27 32-bpc saveFrameToPng encodes 1.0 white at 0.10 => scale 10). */
  hdrHeadroomScale?: number;
}

export interface ColorNormalizedFrame {
  buffer: Buffer;
  appliedTransform: {
    applied: boolean;
    hdrScale: number;
    linearToDisplay: boolean;
    outputTransfer: "sRGB" | "Rec.709" | "passthrough";
    inputDepth: "uchar" | "ushort" | "unknown";
    hadEmbeddedProfile: boolean;
  };
}

/**
 * Standard IEC 61966-2-1 linear [0..1] -> sRGB display [0..1] transfer function.
 * Maps: 0.0 -> 0.0 (0), 0.5 -> ~0.7354 (188), 1.0 -> 1.0 (255).
 */
export function linearToSrgbChannel(linearVal: number): number {
  const c = Math.max(0, Math.min(1, linearVal));
  if (c <= 0.0031308) {
    return 12.92 * c;
  }
  return 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
}

/**
 * Inspects a PNG buffer header for dimensions, bit depth, color type, and embedded color profile chunks.
 */
export function inspectPngColorChunks(pngBuffer: Buffer): {
  isPng: boolean;
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  hasProfileChunk: boolean;
  chunks: string[];
} {
  if (
    pngBuffer.length < 33 ||
    pngBuffer[0] !== 0x89 ||
    pngBuffer[1] !== 0x50 ||
    pngBuffer[2] !== 0x4e ||
    pngBuffer[3] !== 0x47
  ) {
    return { isPng: false, width: 0, height: 0, bitDepth: 8, colorType: 6, hasProfileChunk: false, chunks: [] };
  }

  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  let hasProfileChunk = false;
  const chunks: string[] = [];

  while (off + 8 <= pngBuffer.length) {
    const len = pngBuffer.readUInt32BE(off);
    const type = pngBuffer.toString("ascii", off + 4, off + 8);
    chunks.push(type);
    if (type === "IHDR" && off + 21 <= pngBuffer.length) {
      width = pngBuffer.readUInt32BE(off + 8);
      height = pngBuffer.readUInt32BE(off + 12);
      bitDepth = pngBuffer[off + 16];
      colorType = pngBuffer[off + 17];
    }
    if (type === "sRGB" || type === "iCCP" || type === "cICP" || type === "gAMA") {
      hasProfileChunk = true;
    }
    if (type === "IDAT" || type === "IEND") {
      break;
    }
    off += 12 + len;
  }

  return { isPng: true, width, height, bitDepth, colorType, hasProfileChunk, chunks };
}

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/**
 * Bit-exact 16-bit PNG decoder (color types 0=Gray, 2=RGB, 4=GrayA, 6=RGBA).
 * Bypasses libvips/sharp's default 8-bit sRGB conversion so 16-bit and 32-bpc
 * AE saveFrameToPng captures preserve exact [0..65535] integer precision.
 */
export function decode16BitPngExact(pngBuffer: Buffer): {
  width: number;
  height: number;
  channels: number;
  samples: Uint16Array;
} | null {
  if (
    pngBuffer.length < 33 ||
    pngBuffer[0] !== 0x89 ||
    pngBuffer[1] !== 0x50 ||
    pngBuffer[2] !== 0x4e ||
    pngBuffer[3] !== 0x47
  ) {
    return null;
  }

  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idats: Buffer[] = [];

  while (off + 12 <= pngBuffer.length) {
    const len = pngBuffer.readUInt32BE(off);
    const type = pngBuffer.toString("ascii", off + 4, off + 8);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > pngBuffer.length) break;

    if (type === "IHDR" && len >= 13) {
      width = pngBuffer.readUInt32BE(dataStart);
      height = pngBuffer.readUInt32BE(dataStart + 4);
      bitDepth = pngBuffer[dataStart + 8];
      colorType = pngBuffer[dataStart + 9];
      interlace = pngBuffer[dataStart + 12];
    } else if (type === "IDAT") {
      idats.push(pngBuffer.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    off = dataEnd + 4;
  }

  if (bitDepth !== 16 || interlace !== 0 || width <= 0 || height <= 0 || idats.length === 0) {
    return null;
  }

  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 4 ? 2 : colorType === 0 ? 1 : 0;
  if (channels === 0) return null;

  const inflated = zlib.inflateSync(Buffer.concat(idats));
  const bpp = channels * 2;
  const stride = width * bpp;
  if (inflated.length < height * (stride + 1)) return null;

  const samples = new Uint16Array(width * height * channels);
  let prevRow = Buffer.alloc(stride);

  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    const filter = inflated[rowStart];
    const row = Buffer.allocUnsafe(stride);

    for (let i = 0; i < stride; i++) {
      let x = inflated[rowStart + 1 + i];
      const a = i >= bpp ? row[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      if (filter === 1) x = (x + a) & 0xff;
      else if (filter === 2) x = (x + b) & 0xff;
      else if (filter === 3) x = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) x = (x + paethPredictor(a, b, c)) & 0xff;
      row[i] = x;
    }

    const rowOutOffset = y * width * channels;
    for (let p = 0; p < width * channels; p++) {
      samples[rowOutOffset + p] = row.readUInt16BE(p * 2);
    }
    prevRow = row;
  }

  return { width, height, channels, samples };
}

function parseAeMajorVersion(aeVersion?: string): number | null {
  if (!aeVersion || typeof aeVersion !== "string") return null;
  const m = aeVersion.match(/^(\d+)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

/**
 * Converts a raw After Effects `saveFrameToPng` buffer into an accurate display-referred
 * 8-bit sRGB PNG that matches the final H.264 / PNG render output across 8-, 16-, and 32-bpc projects:
 *
 *  - Compensates for AE 26+/27+ 32-bpc `saveFrameToPng` HDR headroom encoding (1.0 float -> 6553/65535 = 0.10
 *    in untagged 16-bit PNGs).
 *  - Applies linear -> sRGB display OETF whenever `linearizeWorkingSpace` is active so white/mid-grey/black
 *    read accurately (~255 / ~188 / 0) instead of darkened linear light.
 *  - Leaves standard 8-bpc and non-linearized 16-bpc sRGB captures untouched (fast passthrough).
 */
export async function normalizeCapturedFrameToDisplaySrgb(
  pngBuffer: Buffer,
  colorSettings?: CaptureColorSettings
): Promise<ColorNormalizedFrame> {
  const pngInfo = inspectPngColorChunks(pngBuffer);
  const bpc = colorSettings?.bitsPerChannel ?? 8;
  const linearize = Boolean(colorSettings?.linearizeWorkingSpace);
  const aeMajor = parseAeMajorVersion(colorSettings?.aeVersion);

  let hdrScale = 1;
  if (
    typeof colorSettings?.hdrHeadroomScale === "number" &&
    Number.isFinite(colorSettings.hdrHeadroomScale) &&
    colorSettings.hdrHeadroomScale > 0
  ) {
    hdrScale = colorSettings.hdrHeadroomScale;
  } else if (
    bpc === 32 &&
    pngInfo.isPng &&
    pngInfo.bitDepth === 16 &&
    !pngInfo.hasProfileChunk &&
    (aeMajor === null || aeMajor >= 26)
  ) {
    // Verified on After Effects 27.0x78: 32-bpc saveFrameToPng encodes SDR 1.0 white at 0.10 (6553/65535)
    hdrScale = 10;
  }

  const needsLinearToDisplay = linearize;
  const needsTransform = hdrScale !== 1 || needsLinearToDisplay;

  if (!needsTransform) {
    return {
      buffer: pngBuffer,
      appliedTransform: {
        applied: false,
        hdrScale: 1,
        linearToDisplay: false,
        outputTransfer: "passthrough",
        inputDepth: pngInfo.bitDepth === 16 ? "ushort" : "uchar",
        hadEmbeddedProfile: pngInfo.hasProfileChunk
      }
    };
  }

  // Exact 16-bit decode path (avoids sharp/libvips 8-bit truncation & implicit sRGB conversion)
  if (pngInfo.isPng && pngInfo.bitDepth === 16) {
    const decoded = decode16BitPngExact(pngBuffer);
    if (decoded) {
      const { width, height, channels, samples } = decoded;
      const pixelCount = width * height;
      const outBuf = Buffer.allocUnsafe(pixelCount * channels);
      const hasAlpha = channels === 2 || channels === 4;
      const colorChannels = hasAlpha ? channels - 1 : channels;

      for (let i = 0; i < pixelCount; i++) {
        const base = i * channels;
        for (let c = 0; c < colorChannels; c++) {
          let norm = (samples[base + c] / 65535) * hdrScale;
          if (needsLinearToDisplay) {
            norm = linearToSrgbChannel(norm);
          } else {
            norm = Math.max(0, Math.min(1, norm));
          }
          outBuf[base + c] = Math.round(norm * 255);
        }
        if (hasAlpha) {
          outBuf[base + colorChannels] = Math.round((samples[base + colorChannels] / 65535) * 255);
        }
      }

      const convertedPng = await sharp(outBuf, {
        raw: { width, height, channels: channels as 1 | 2 | 3 | 4 }
      })
        .png()
        .toBuffer();

      return {
        buffer: convertedPng,
        appliedTransform: {
          applied: true,
          hdrScale,
          linearToDisplay: needsLinearToDisplay,
          outputTransfer: needsLinearToDisplay ? "sRGB" : "passthrough",
          inputDepth: "ushort",
          hadEmbeddedProfile: pngInfo.hasProfileChunk
        }
      };
    }
  }

  // 8-bit fallback path
  const { data, info } = await sharp(pngBuffer).raw().toBuffer({ resolveWithObject: true });
  const width = info.width;
  const height = info.height;
  const channels = info.channels;
  const pixelCount = width * height;
  const outBuf = Buffer.allocUnsafe(pixelCount * channels);
  const hasAlpha = channels === 2 || channels === 4;
  const colorChannels = hasAlpha ? channels - 1 : channels;

  for (let i = 0; i < pixelCount; i++) {
    const base = i * channels;
    for (let c = 0; c < colorChannels; c++) {
      let norm = (data[base + c] / 255) * hdrScale;
      if (needsLinearToDisplay) {
        norm = linearToSrgbChannel(norm);
      } else {
        norm = Math.max(0, Math.min(1, norm));
      }
      outBuf[base + c] = Math.round(norm * 255);
    }
    if (hasAlpha) {
      outBuf[base + colorChannels] = data[base + colorChannels];
    }
  }

  const convertedPng = await sharp(outBuf, {
    raw: { width, height, channels: channels as 1 | 2 | 3 | 4 }
  })
    .png()
    .toBuffer();

  return {
    buffer: convertedPng,
    appliedTransform: {
      applied: true,
      hdrScale,
      linearToDisplay: needsLinearToDisplay,
      outputTransfer: needsLinearToDisplay ? "sRGB" : "passthrough",
      inputDepth: "uchar",
      hadEmbeddedProfile: pngInfo.hasProfileChunk
    }
  };
}
