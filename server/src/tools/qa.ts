import fs from "fs";
import path from "path";
import { z } from "zod";
import sharp from "sharp";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { compRefSchema, toolSuccess, toolError } from "./schemas.js";
import { getPreviewDir, waitForStableFile } from "./preview.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import {
  evaluateCompAuditSnapshot,
  type CompAuditSnapshot
} from "../qa/auditComp.js";

export interface CompareFrameOptions {
  pixelThreshold?: number;
  includeDiffImage?: boolean;
  diffImageMode?: "diff" | "sideBySide";
  maxWidth?: number;
}

export interface FrameComparisonMetrics {
  width: number;
  height: number;
  dimensionMismatch: boolean;
  dimensionsA: { width: number; height: number };
  dimensionsB: { width: number; height: number };
  meanAbsDiff: number;
  rmse: number;
  psnr: number | null;
  changedPixelPercent: number;
  pixelThreshold: number;
  brightnessA: number;
  brightnessB: number;
  brightnessDelta: number;
  contrastA: number;
  contrastB: number;
  contrastDelta: number;
  identical: boolean;
}

export interface FrameComparisonResult {
  metrics: FrameComparisonMetrics;
  diffImageBuffer?: Buffer;
  diffImageMode?: "diff" | "sideBySide";
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export async function compareFrameBuffers(
  bufferA: Buffer,
  bufferB: Buffer,
  options: CompareFrameOptions = {}
): Promise<FrameComparisonResult> {
  const pixelThreshold = options.pixelThreshold ?? 5;
  const includeDiffImage = options.includeDiffImage ?? false;
  const diffImageMode = options.diffImageMode ?? "diff";
  const maxWidth = options.maxWidth ?? 1280;

  const metaA = await sharp(bufferA).metadata();
  const metaB = await sharp(bufferB).metadata();

  if (!metaA.width || !metaA.height) {
    throw new Error("Could not read valid dimensions for frame A.");
  }
  if (!metaB.width || !metaB.height) {
    throw new Error("Could not read valid dimensions for frame B.");
  }

  const widthA = metaA.width;
  const heightA = metaA.height;
  const widthB = metaB.width;
  const heightB = metaB.height;
  const dimensionMismatch = widthA !== widthB || heightA !== heightB;

  const width = widthA;
  const height = heightA;
  const pixelCount = width * height;

  const rawA = await sharp(bufferA)
    .flatten({ background: { r: 0, g: 0, b: 0 } })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer();

  let pipelineB = sharp(bufferB).flatten({ background: { r: 0, g: 0, b: 0 } });
  if (dimensionMismatch) {
    pipelineB = pipelineB.resize(width, height, { fit: "fill" });
  }
  const rawB = await pipelineB
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer();

  let sumAbsDiff = 0;
  let sumSqDiff = 0;
  let changedPixels = 0;
  let sumLumA = 0;
  let sumLumB = 0;

  const lumsA = new Float32Array(pixelCount);
  const lumsB = new Float32Array(pixelCount);
  const diffRgb = includeDiffImage && diffImageMode === "diff"
    ? Buffer.allocUnsafe(pixelCount * 3)
    : null;

  for (let i = 0; i < pixelCount; i++) {
    const idx = i * 4;
    const rA = rawA[idx];
    const gA = rawA[idx + 1];
    const bA = rawA[idx + 2];

    const rB = rawB[idx];
    const gB = rawB[idx + 1];
    const bB = rawB[idx + 2];

    const dr = Math.abs(rA - rB);
    const dg = Math.abs(gA - gB);
    const db = Math.abs(bA - bB);

    sumAbsDiff += dr + dg + db;
    sumSqDiff += dr * dr + dg * dg + db * db;

    const pixelMeanDiff = (dr + dg + db) / 3;
    if (pixelMeanDiff > pixelThreshold) {
      changedPixels++;
    }

    const lumA = 0.299 * rA + 0.587 * gA + 0.114 * bA;
    const lumB = 0.299 * rB + 0.587 * gB + 0.114 * bB;
    lumsA[i] = lumA;
    lumsB[i] = lumB;
    sumLumA += lumA;
    sumLumB += lumB;

    if (diffRgb) {
      const dIdx = i * 3;
      if (pixelMeanDiff > pixelThreshold) {
        diffRgb[dIdx] = Math.min(255, Math.round(90 + pixelMeanDiff * 4));
        diffRgb[dIdx + 1] = Math.min(255, Math.round(pixelMeanDiff * 2));
        diffRgb[dIdx + 2] = 32;
      } else {
        const bg = Math.round(lumA * 0.25);
        diffRgb[dIdx] = bg;
        diffRgb[dIdx + 1] = bg;
        diffRgb[dIdx + 2] = bg;
      }
    }
  }

  const totalChannels = pixelCount * 3;
  const meanAbsDiff = sumAbsDiff / totalChannels;
  const mse = sumSqDiff / totalChannels;
  const rmse = Math.sqrt(mse);
  const psnr = mse === 0 ? null : roundTo(20 * Math.log10(255 / rmse), 2);
  const changedPixelPercent = (changedPixels / pixelCount) * 100;

  const brightnessA = sumLumA / pixelCount;
  const brightnessB = sumLumB / pixelCount;

  let varSumA = 0;
  let varSumB = 0;
  for (let i = 0; i < pixelCount; i++) {
    const dA = lumsA[i] - brightnessA;
    const dB = lumsB[i] - brightnessB;
    varSumA += dA * dA;
    varSumB += dB * dB;
  }
  const contrastA = Math.sqrt(varSumA / pixelCount);
  const contrastB = Math.sqrt(varSumB / pixelCount);

  const metrics: FrameComparisonMetrics = {
    width,
    height,
    dimensionMismatch,
    dimensionsA: { width: widthA, height: heightA },
    dimensionsB: { width: widthB, height: heightB },
    meanAbsDiff: roundTo(meanAbsDiff, 3),
    rmse: roundTo(rmse, 3),
    psnr,
    changedPixelPercent: roundTo(changedPixelPercent, 2),
    pixelThreshold,
    brightnessA: roundTo(brightnessA, 2),
    brightnessB: roundTo(brightnessB, 2),
    brightnessDelta: roundTo(brightnessB - brightnessA, 2),
    contrastA: roundTo(contrastA, 2),
    contrastB: roundTo(contrastB, 2),
    contrastDelta: roundTo(contrastB - contrastA, 2),
    identical: mse === 0 && !dimensionMismatch
  };

  if (!includeDiffImage) {
    return { metrics };
  }

  let diffImageBuffer: Buffer;
  if (diffImageMode === "sideBySide") {
    const dividerWidth = 4;
    const halfMaxWidth = Math.max(1, Math.floor((maxWidth - dividerWidth) / 2));
    const panelWidth = Math.min(width, halfMaxWidth);
    const panelHeight = Math.max(1, Math.round((height * panelWidth) / width));

    const panelA = await sharp(bufferA)
      .resize(panelWidth, panelHeight, { fit: "fill" })
      .png()
      .toBuffer();
    const panelB = await sharp(bufferB)
      .resize(panelWidth, panelHeight, { fit: "fill" })
      .png()
      .toBuffer();
    const dividerSvg = Buffer.from(
      `<svg width="${dividerWidth}" height="${panelHeight}"><rect width="${dividerWidth}" height="${panelHeight}" fill="#38BDF8"/></svg>`
    );

    diffImageBuffer = await sharp({
      create: {
        width: panelWidth * 2 + dividerWidth,
        height: panelHeight,
        channels: 4,
        background: { r: 10, g: 12, b: 16, alpha: 1 }
      }
    })
      .composite([
        { input: panelA, left: 0, top: 0 },
        { input: dividerSvg, left: panelWidth, top: 0 },
        { input: panelB, left: panelWidth + dividerWidth, top: 0 }
      ])
      .png()
      .toBuffer();
  } else {
    let diffPipeline = sharp(diffRgb!, {
      raw: { width, height, channels: 3 }
    });
    if (width > maxWidth) {
      diffPipeline = diffPipeline.resize({ width: maxWidth, withoutEnlargement: true });
    }
    diffImageBuffer = await diffPipeline.png().toBuffer();
  }

  return {
    metrics,
    diffImageBuffer,
    diffImageMode
  };
}

export function registerQaTools(server: McpServer): void {
  // 1. ae_get_layer_bounds
  server.tool(
    "ae_get_layer_bounds",
    "Calculate composition-space 2D bounding boxes (left, top, right, bottom, width, height) and opacity for all visible/active layers at a specific time (or current playhead). 3D layers are flagged with approximate bounding box.",
    {
      compRef: compRefSchema.optional(),
      time: z.number().min(0).optional().describe("Time in seconds to evaluate layer boundaries. If omitted, uses current comp playhead time")
    },
    async (params) => {
      try {
        const result = await callAE("ae_get_layer_bounds", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_qa_check
  server.tool(
    "ae_qa_check",
    "Run an automated quality assurance inspection across a composition: checks action-safe (90% / 5% inset) and title-safe (80% / 10% inset) margins, off-screen or clipped typography, overlapping text layers, broken expressions, missing footage assets, AE 24.0+ missing/substituted fonts, comp delivery specs (pixelAspect, resolutionFactor, optional expectedFps/expectedResolution), disabled effects, wasted 0-opacity layers, out-of-bounds keyframes, rapid flicker (<4 frames), tiny text (<24px at 1080p), low contrast (<3:1), and static openings. Returns a structured report with severity, category, and actionable suggested fixes.",
    {
      compRef: compRefSchema.optional(),
      checkTimes: z.union([
        z.number().int().min(2).max(30).describe("Number of evenly spaced sample times to evaluate across duration (default 5)"),
        z.array(z.number()).describe("Explicit array of time points in seconds to check")
      ]).optional().describe("Sample times for layout and collision checks (defaults to 5 evenly spaced sample points)"),
      expectedFps: z.number().positive().optional().describe("Optional expected delivery frame rate in fps (e.g. 24, 29.97, 30, 60). Flags an error if composition frameRate does not match"),
      expectedResolution: z.tuple([
        z.number().int().positive(),
        z.number().int().positive()
      ]).optional().describe("Optional expected delivery resolution [width, height] in pixels (e.g. [1920, 1080]). Flags an error if composition dimensions do not match"),
      includePreview: z.boolean().optional().describe("If true, captures a rendered preview frame of the composition and includes it as an MCP image payload alongside the QA report")
    },
    async (params) => {
      try {
        const { includePreview, ...qaParams } = params;
        const result = await callAE("ae_qa_check", qaParams);

        if (includePreview) {
          try {
            const previewDir = getPreviewDir();
            const randId = Math.random().toString(36).slice(2, 9);
            const outPath = path.join(previewDir, `qa_preview_${Date.now()}_${randId}.png`).replace(/\\/g, "/");
            await callAE("ae_preview_frame", {
              compRef: params.compRef,
              outputPath: outPath
            });
            await waitForStableFile(outPath, 5000);
            const imgBuf = await fs.promises.readFile(outPath);
            return {
              content: [
                {
                  type: "text" as const,
                  text: typeof result === "string" ? result : JSON.stringify(result, null, 2)
                },
                {
                  type: "image" as const,
                  data: imgBuf.toString("base64"),
                  mimeType: "image/png"
                }
              ]
            };
          } catch (prevErr) {
            const reportWithWarning = typeof result === "object" && result !== null
              ? { ...result, previewWarning: `Preview capture skipped: ${(prevErr as Error).message}` }
              : result;
            return toolSuccess(reportWithWarning);
          }
        }

        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_timeline_summary
  server.tool(
    "ae_timeline_summary",
    "Generate a structured, human-readable timeline summary of the composition: layers in stacking order with their in/out times, layer types, 3D status, keyframed properties and ranges, active effects, and expressions. Provides a quick mental model of the entire composition.",
    {
      compRef: compRefSchema.optional()
    },
    async (params) => {
      try {
        const result = await callAE("ae_timeline_summary", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_lint_expressions (read-only)
  server.tool(
    "ae_lint_expressions",
    "Recursively walk all layer properties across a single composition or the entire project (read-only, no undo group or mutation) to audit expressions and report expression errors, enabled/disabled counts, property paths, matchNames, and expression snippets.",
    {
      compRef: compRefSchema.optional(),
      scope: z
        .enum(["comp", "project"])
        .optional()
        .describe("Scan scope: 'comp' (single composition) or 'project' (all compositions in project). Defaults to 'comp' when compRef is provided, otherwise 'project'"),
      includeDisabled: z
        .boolean()
        .optional()
        .describe("If true, includes a 'disabled' array of all disabled expressions (expressionEnabled === false). Expressions with non-empty expressionError are always reported in 'errors'"),
      includeAll: z
        .boolean()
        .optional()
        .describe("If true, includes an 'expressions' array listing all inspected expressions across the scanned scope (pass includeDisabled: false to limit to enabled expressions)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_lint_expressions", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_compare_frames (read-only)
  server.tool(
    "ae_compare_frames",
    "Compare two rendered frames pixel-by-pixel using sharp optical diff metrics (meanAbsDiff, rmse, psnr, changedPixelPercent, brightnessDelta, contrastDelta, dimensionMismatch). Compare two timestamps (timeA/timeB) of a comp, two comps (compRefA/compRefB), or two local image files (imagePathA/imagePathB validated against AE_BRIDGE_ALLOWED_DIRS). Optionally returns a diff heatmap or side-by-side image.",
    {
      compRef: compRefSchema.optional().describe("Shared composition reference when comparing two timestamps (timeA vs timeB). Uses active composition if omitted"),
      compRefA: compRefSchema.optional().describe("First composition reference for two-comp comparison (overrides compRef for frame A)"),
      compRefB: compRefSchema.optional().describe("Second composition reference for two-comp comparison (overrides compRef for frame B)"),
      timeA: z.number().min(0).optional().describe("Timestamp in seconds for frame A when capturing from After Effects"),
      timeB: z.number().min(0).optional().describe("Timestamp in seconds for frame B when capturing from After Effects"),
      imagePathA: z.string().optional().describe("File path to image A on disk (validated against AE_BRIDGE_ALLOWED_DIRS)"),
      imagePathB: z.string().optional().describe("File path to image B on disk (validated against AE_BRIDGE_ALLOWED_DIRS)"),
      pixelThreshold: z.number().min(0).max(255).optional().default(5).describe("Per-pixel mean RGB absolute difference threshold (0-255) above which a pixel counts as changed (default 5)"),
      includeDiffImage: z.boolean().optional().default(false).describe("If true, attaches a PNG diff heatmap or side-by-side composite image alongside the JSON metrics"),
      diffImageMode: z.enum(["diff", "sideBySide"]).optional().default("diff").describe("Visual output mode when includeDiffImage is true: 'diff' (amplified heatmap) or 'sideBySide' (Frame A | Frame B)"),
      maxWidth: z.number().int().positive().optional().default(1280).describe("Maximum width in pixels for the optional diff/side-by-side output image (default 1280)")
    },
    async (params) => {
      const tempFiles: string[] = [];
      try {
        const hasA = Boolean(params.imagePathA || params.compRefA || params.timeA !== undefined);
        const hasB = Boolean(params.imagePathB || params.compRefB || params.timeB !== undefined);
        if (!hasA || !hasB) {
          throw new Error(
            "Specify two frames to compare: provide (imagePathA & imagePathB), (timeA & timeB on compRef/active comp), or (compRefA & compRefB)."
          );
        }

        const resolveSide = async (
          label: "A" | "B",
          imagePath: string | undefined,
          compRefOverride: { compId?: number; compName?: string } | undefined,
          time: number | undefined
        ): Promise<{ buffer: Buffer; source: Record<string, unknown> }> => {
          if (imagePath !== undefined) {
            const safePath = validateAllowedPath(imagePath);
            if (!fs.existsSync(safePath)) {
              throw new Error(`Image ${label} not found at: ${safePath}`);
            }
            const buffer = await fs.promises.readFile(safePath);
            return {
              buffer,
              source: {
                type: "file",
                path: safePath.replace(/\\/g, "/")
              }
            };
          }

          const previewDir = getPreviewDir();
          const randId = Math.random().toString(36).slice(2, 9);
          const outPath = path
            .join(previewDir, `compare_${label}_${Date.now()}_${randId}.png`)
            .replace(/\\/g, "/");
          tempFiles.push(outPath);

          const aeResult = (await callAE("ae_preview_frame", {
            compRef: compRefOverride ?? params.compRef,
            time,
            outputPath: outPath
          })) as {
            compId?: number;
            compName?: string;
            time?: number;
            width?: number;
            height?: number;
          };

          await waitForStableFile(outPath, 10000);
          const buffer = await fs.promises.readFile(outPath);
          return {
            buffer,
            source: {
              type: "comp",
              compId: aeResult?.compId,
              compName: aeResult?.compName,
              time: aeResult?.time ?? time ?? null
            }
          };
        };

        const sideA = await resolveSide("A", params.imagePathA, params.compRefA, params.timeA);
        const sideB = await resolveSide("B", params.imagePathB, params.compRefB, params.timeB);

        const comparison = await compareFrameBuffers(sideA.buffer, sideB.buffer, {
          pixelThreshold: params.pixelThreshold,
          includeDiffImage: params.includeDiffImage,
          diffImageMode: params.diffImageMode,
          maxWidth: params.maxWidth
        });

        const payload = {
          sourceA: sideA.source,
          sourceB: sideB.source,
          ...comparison.metrics,
          ...(comparison.diffImageBuffer ? { diffImageMode: comparison.diffImageMode } : {})
        };

        if (comparison.diffImageBuffer) {
          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify(payload, null, 2)
              },
              {
                type: "image" as const,
                data: comparison.diffImageBuffer.toString("base64"),
                mimeType: "image/png"
              }
            ]
          };
        }

        return toolSuccess(payload);
      } catch (err) {
        return toolError(err);
      } finally {
        for (const f of tempFiles) {
          try {
            if (fs.existsSync(f)) {
              fs.unlinkSync(f);
            }
          } catch {
            // Ignore cleanup errors on temp preview files
          }
        }
      }
    }
  );

  // 6. ae_audit_comp (read-only DOM linter — renders ZERO frames)
  server.tool(
    "ae_audit_comp",
    "Read-only composition linter that renders ZERO frames. Detects silent misconfigurations: non-Full resolutionFactor, Draft 3D, unlinked layer-input effects (Camera Lens Blur, Displacement Map, Set Matte, Compound Blur), alpha-keyed Glow on opaque footage, broken track mattes, disabled/zero-opacity/trimmed layers, missing footage, and expression errors with suggested one-call fixes.",
    {
      compRef: compRefSchema.optional(),
      expectFinalQuality: z
        .boolean()
        .optional()
        .default(true)
        .describe("Flag non-Full comp resolution or Draft 3D mode (default true)"),
      checkTimes: z
        .array(z.number().min(0))
        .optional()
        .describe("Optional key timestamps (seconds) to sample layer opacity against; defaults to 5 evenly spaced times")
    },
    async (params) => {
      try {
        const snapshot = (await callAE("ae_audit_comp", {
          compRef: params.compRef,
          checkTimes: params.checkTimes
        })) as CompAuditSnapshot;

        const report = evaluateCompAuditSnapshot({
          ...snapshot,
          expectFinalQuality: params.expectFinalQuality !== false
        });
        return toolSuccess(report);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
