import sharp from "sharp";

export interface NormalizedRegion {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface GridOverlayOptions {
  /** Optional normalized [0..1000] crop region inside the captured AE window. */
  region?: NormalizedRegion;
  /** Render normalized [0..1000] coordinate grid lines and labels on top of the capture. */
  grid?: boolean;
  /** Maximum output width in pixels (default 1280 for crisp AE UI text legibility). */
  maxWidth?: number;
}

export interface ProcessedCaptureResult {
  buffer: Buffer;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  appliedRegion: NormalizedRegion;
  cropPx: { left: number; top: number; width: number; height: number };
  gridStep: number | null;
}

/**
 * Clamp and validate a normalized [0..1000] crop region.
 */
export function normalizeRegion(region?: NormalizedRegion): NormalizedRegion {
  if (!region) {
    return { x1: 0, y1: 0, x2: 1000, y2: 1000 };
  }
  const x1 = Math.max(0, Math.min(999, Math.min(region.x1, region.x2)));
  const x2 = Math.max(x1 + 1, Math.min(1000, Math.max(region.x1, region.x2)));
  const y1 = Math.max(0, Math.min(999, Math.min(region.y1, region.y2)));
  const y2 = Math.max(y1 + 1, Math.min(1000, Math.max(region.y1, region.y2)));
  return { x1, y1, x2, y2 };
}

/**
 * Compute pixel crop rectangle from a normalized [0..1000] region.
 */
export function regionToCropPx(
  imageWidth: number,
  imageHeight: number,
  region: NormalizedRegion
): { left: number; top: number; width: number; height: number } {
  const left = Math.max(0, Math.min(imageWidth - 1, Math.floor((region.x1 / 1000) * imageWidth)));
  const top = Math.max(0, Math.min(imageHeight - 1, Math.floor((region.y1 / 1000) * imageHeight)));
  const right = Math.max(left + 1, Math.min(imageWidth, Math.ceil((region.x2 / 1000) * imageWidth)));
  const bottom = Math.max(top + 1, Math.min(imageHeight, Math.ceil((region.y2 / 1000) * imageHeight)));
  return {
    left,
    top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top)
  };
}

/**
 * Build a crisp translucent SVG coordinate grid overlay whose labels always show
 * GLOBAL [0..1000] AE-window coordinates—even when zoomed into a sub-region—so
 * the agent can pass read-off values straight to gui_mouse_action with zero math.
 */
export function buildGridOverlaySvg(
  outWidth: number,
  outHeight: number,
  region: NormalizedRegion
): { svg: Buffer; step: number } {
  const spanX = region.x2 - region.x1;
  const spanY = region.y2 - region.y1;
  const maxSpan = Math.max(spanX, spanY);

  // Use finer grid spacing when zoomed into a sub-panel
  const step = maxSpan <= 250 ? 25 : maxSpan <= 550 ? 50 : 100;
  const minorStep = step / 2;

  const lines: string[] = [];
  const labels: string[] = [];

  const firstMinorX = Math.ceil(region.x1 / minorStep) * minorStep;
  for (let gx = firstMinorX; gx <= region.x2; gx += minorStep) {
    const px = ((gx - region.x1) / spanX) * outWidth;
    const isMajor = gx % step === 0;
    const stroke = isMajor ? "rgba(0,229,255,0.42)" : "rgba(0,229,255,0.16)";
    const width = isMajor ? 1 : 0.75;
    lines.push(
      `<line x1="${px.toFixed(1)}" y1="0" x2="${px.toFixed(1)}" y2="${outHeight}" stroke="${stroke}" stroke-width="${width}" />`
    );
    if (isMajor && px >= 22 && px <= outWidth - 22) {
      const lx = px.toFixed(1);
      labels.push(
        `<rect x="${(px - 16).toFixed(1)}" y="2" width="32" height="15" rx="3" fill="rgba(0,0,0,0.78)" />`,
        `<text x="${lx}" y="13" fill="#00E5FF" font-family="Consolas, monospace" font-size="10" font-weight="bold" text-anchor="middle">${gx}</text>`
      );
    }
  }

  const firstMinorY = Math.ceil(region.y1 / minorStep) * minorStep;
  for (let gy = firstMinorY; gy <= region.y2; gy += minorStep) {
    const py = ((gy - region.y1) / spanY) * outHeight;
    const isMajor = gy % step === 0;
    const stroke = isMajor ? "rgba(255,196,0,0.42)" : "rgba(255,196,0,0.16)";
    const width = isMajor ? 1 : 0.75;
    lines.push(
      `<line x1="0" y1="${py.toFixed(1)}" x2="${outWidth}" y2="${py.toFixed(1)}" stroke="${stroke}" stroke-width="${width}" />`
    );
    if (isMajor && py >= 22 && py <= outHeight - 14) {
      labels.push(
        `<rect x="2" y="${(py - 8).toFixed(1)}" width="30" height="15" rx="3" fill="rgba(0,0,0,0.78)" />`,
        `<text x="17" y="${(py + 3).toFixed(1)}" fill="#FFC400" font-family="Consolas, monospace" font-size="10" font-weight="bold" text-anchor="middle">${gy}</text>`
      );
    }
  }

  // Corner legend pill
  const legend =
    `<rect x="${Math.max(4, outWidth - 156)}" y="${Math.max(4, outHeight - 20)}" width="152" height="16" rx="3" fill="rgba(0,0,0,0.78)" />` +
    `<text x="${Math.max(8, outWidth - 80)}" y="${Math.max(15, outHeight - 9)}" fill="#E0F7FA" font-family="Consolas, monospace" font-size="9.5" text-anchor="middle">GRID [0..1000] step=${step}</text>`;

  const svgStr = `<svg xmlns="http://www.w3.org/2000/svg" width="${outWidth}" height="${outHeight}">${lines.join("")}${labels.join("")}${legend}</svg>`;
  return { svg: Buffer.from(svgStr, "utf8"), step };
}

/**
 * Crop, downscale, and optionally composite a [0..1000] coordinate grid onto a raw capture.
 */
export async function processCapturedWindow(
  inputPathOrBuffer: string | Buffer,
  options: GridOverlayOptions = {}
): Promise<ProcessedCaptureResult> {
  const base = sharp(inputPathOrBuffer);
  const meta = await base.metadata();
  const originalWidth = meta.width ?? 0;
  const originalHeight = meta.height ?? 0;
  if (originalWidth <= 0 || originalHeight <= 0) {
    throw new Error("Invalid captured image dimensions.");
  }

  const appliedRegion = normalizeRegion(options.region);
  const cropPx = regionToCropPx(originalWidth, originalHeight, appliedRegion);

  let pipeline = sharp(inputPathOrBuffer).extract(cropPx);

  const maxWidth = options.maxWidth ?? 1280;
  let outputWidth = cropPx.width;
  let outputHeight = cropPx.height;

  if (maxWidth > 0 && cropPx.width > maxWidth) {
    outputWidth = maxWidth;
    outputHeight = Math.max(1, Math.round((cropPx.height * maxWidth) / cropPx.width));
    pipeline = pipeline.resize({ width: outputWidth, height: outputHeight, fit: "fill" });
  }

  let gridStep: number | null = null;
  if (options.grid !== false) {
    const overlay = buildGridOverlaySvg(outputWidth, outputHeight, appliedRegion);
    gridStep = overlay.step;
    pipeline = pipeline.composite([{ input: overlay.svg, top: 0, left: 0 }]);
  }

  const buffer = await pipeline.png({ compressionLevel: 6 }).toBuffer();

  return {
    buffer,
    originalWidth,
    originalHeight,
    outputWidth,
    outputHeight,
    appliedRegion,
    cropPx,
    gridStep
  };
}
