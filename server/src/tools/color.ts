import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import sharp from "sharp";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { compRefSchema, layerRefSchema, toolSuccess, toolError } from "./schemas.js";

export interface ShotColorStats {
  rMean: number;
  gMean: number;
  bMean: number;
  rStd: number;
  gStd: number;
  bStd: number;
  lumaMean: number;
  lumaStd: number;
  warmCool: number;
  greenMagenta: number;
  chromaMean: number;
}

export interface MatchedLumetriParams {
  exposure: number;
  contrast: number;
  temperature: number;
  tint: number;
  saturation: number;
}

export async function computeShotColorStats(imageInput: string | Buffer): Promise<ShotColorStats> {
  const { data, info } = await sharp(imageInput)
    .resize(128, 128, { fit: "inside" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = Math.max(1, info.width * info.height);
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumL = 0;
  let sumChroma = 0;

  for (let i = 0; i < data.length; i += 3) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    sumR += r;
    sumG += g;
    sumB += b;
    sumL += l;
    sumChroma += maxC - minC;
  }

  const rMean = sumR / pixels;
  const gMean = sumG / pixels;
  const bMean = sumB / pixels;
  const lumaMean = sumL / pixels;
  const chromaMean = sumChroma / pixels;

  let varR = 0;
  let varG = 0;
  let varB = 0;
  let varL = 0;
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    varR += (r - rMean) * (r - rMean);
    varG += (g - gMean) * (g - gMean);
    varB += (b - bMean) * (b - bMean);
    varL += (l - lumaMean) * (l - lumaMean);
  }

  const rStd = Math.sqrt(varR / pixels);
  const gStd = Math.sqrt(varG / pixels);
  const bStd = Math.sqrt(varB / pixels);
  const lumaStd = Math.sqrt(varL / pixels);

  return {
    rMean: Number(rMean.toFixed(4)),
    gMean: Number(gMean.toFixed(4)),
    bMean: Number(bMean.toFixed(4)),
    rStd: Number(rStd.toFixed(4)),
    gStd: Number(gStd.toFixed(4)),
    bStd: Number(bStd.toFixed(4)),
    lumaMean: Number(lumaMean.toFixed(4)),
    lumaStd: Number(lumaStd.toFixed(4)),
    warmCool: Number((rMean - bMean).toFixed(4)),
    greenMagenta: Number(((rMean + bMean) * 0.5 - gMean).toFixed(4)),
    chromaMean: Number(chromaMean.toFixed(4))
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function computeColorMatchGrade(
  target: ShotColorStats,
  reference: ShotColorStats,
  strength = 0.85
): MatchedLumetriParams {
  const s = clamp(strength, 0, 1);

  // Exposure in photographic stops via log2 luminance ratio
  const safeTargetLuma = Math.max(0.02, target.lumaMean);
  const safeRefLuma = Math.max(0.02, reference.lumaMean);
  const rawStops = Math.log2(safeRefLuma / safeTargetLuma);
  const exposure = Number(clamp(rawStops * s, -2.5, 2.5).toFixed(2));

  // Contrast via standard-deviation ratio
  const safeTargetStd = Math.max(0.02, target.lumaStd);
  const safeRefStd = Math.max(0.02, reference.lumaStd);
  const rawContrast = ((safeRefStd / safeTargetStd) - 1) * 45;
  const contrast = Number(clamp(rawContrast * s, -60, 60).toFixed(1));

  // White balance temperature & tint deltas mapped to Lumetri [-100..+100]
  const tempDelta = (reference.warmCool - target.warmCool) * 140;
  const temperature = Number(clamp(tempDelta * s, -60, 60).toFixed(1));

  const tintDelta = (reference.greenMagenta - target.greenMagenta) * 140;
  const tint = Number(clamp(tintDelta * s, -50, 50).toFixed(1));

  // Saturation ratio mapped around 100% neutral
  const safeTargetChroma = Math.max(0.02, target.chromaMean);
  const safeRefChroma = Math.max(0.02, reference.chromaMean);
  const chromaRatio = clamp(safeRefChroma / safeTargetChroma, 0.2, 2.0);
  const saturation = Number(clamp(100 + (chromaRatio - 1) * 100 * s, 20, 180).toFixed(1));

  return { exposure, contrast, temperature, tint, saturation };
}

export function registerColorTools(server: McpServer): void {
  // 1. ae_color_grade
  server.tool(
    "ae_color_grade",
    "Apply cinematic Lumetri color grading parameters (exposure, contrast, highlights, shadows, saturation, temperature, tint, vibrance) to any clip or adjustment layer.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target video clip or adjustment layer to grade"),
      exposure: z.number().optional().describe("Exposure compensation in stops (e.g. -1.0 to +1.0)"),
      contrast: z.number().optional().describe("Contrast adjustment (-100 to +100)"),
      highlights: z.number().optional().describe("Highlight recovery/boost (-100 to +100)"),
      shadows: z.number().optional().describe("Shadow lift/crush (-100 to +100)"),
      saturation: z.number().min(0).optional().describe("Color saturation percentage (0 = black & white, 100 = neutral, 200 = hyper-saturated)"),
      temperature: z.number().optional().describe("White balance color temperature (-100 cool/blue to +100 warm/amber)"),
      tint: z.number().optional().describe("White balance tint (-100 green to +100 magenta)"),
      vibrance: z.number().optional().describe("Smart skin-tone protective vibrance (-100 to +100)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_color_grade", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_apply_lut
  server.tool(
    "ae_apply_lut",
    "Load and apply a 3D LUT (.cube, .3dl, .look) file to a layer using After Effects' native Apply Color LUT effect.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target video clip or adjustment layer"),
      lutPath: z.string().describe("Absolute file path to the 3D LUT file (.cube, .3dl)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_apply_lut", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_add_adjustment_grade
  server.tool(
    "ae_add_adjustment_grade",
    "Add a master adjustment layer on top of the composition with a curated cinematic color look preset.",
    {
      compRef: compRefSchema.optional(),
      look: z.enum([
        "cinematic",
        "tealOrange",
        "warm",
        "cool",
        "bw",
        "vintage",
        "highContrast"
      ]).describe("Curated color grading aesthetic preset")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_adjustment_grade", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_match_color
  server.tool(
    "ae_match_color",
    "Automatically color-match a target layer to a reference layer, reference comp frame, or local reference image by measuring optical RGB/luminance statistics with sharp and applying calibrated Lumetri Color offsets.",
    {
      compRef: compRefSchema.optional(),
      targetLayerRef: layerRefSchema.describe("Target clip/layer to color-match"),
      referenceLayerRef: layerRefSchema.optional().describe("Reference layer in the comp to match against"),
      referenceCompRef: compRefSchema.optional().describe("Optional separate reference composition (defaults to compRef)"),
      referenceImagePath: z.string().optional().describe("Optional local reference image (.png/.jpg) instead of a comp layer"),
      time: z.number().min(0).optional().default(0).describe("Timestamp in seconds to sample target and reference frames"),
      strength: z.number().min(0).max(1).optional().default(0.85).describe("Color match blend strength (0.0 = none, 1.0 = full match, default 0.85)"),
      dryRun: z.boolean().optional().default(false).describe("When true, computes and reports matched Lumetri values without mutating the layer")
    },
    async (params) => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-colormatch-"));
      try {
        const targetPng = path.join(tmpDir, `target_${crypto.randomBytes(3).toString("hex")}.png`).replace(/\\/g, "/");
        await callAE("ae_preview_layer_isolated", {
          compRef: params.compRef,
          layerRef: params.targetLayerRef,
          time: params.time ?? 0,
          outputPath: targetPng
        });

        let refPath: string;
        if (params.referenceImagePath) {
          refPath = validateAllowedPath(params.referenceImagePath);
          if (!fs.existsSync(refPath)) {
            throw new Error(`Reference image not found at: ${refPath}`);
          }
        } else {
          refPath = path.join(tmpDir, `ref_${crypto.randomBytes(3).toString("hex")}.png`).replace(/\\/g, "/");
          if (params.referenceLayerRef) {
            await callAE("ae_preview_layer_isolated", {
              compRef: params.referenceCompRef ?? params.compRef,
              layerRef: params.referenceLayerRef,
              time: params.time ?? 0,
              outputPath: refPath
            });
          } else {
            await callAE("ae_preview_frame", {
              compRef: params.referenceCompRef ?? params.compRef,
              time: params.time ?? 0,
              outputPath: refPath
            });
          }
        }

        const targetStats = await computeShotColorStats(targetPng);
        const referenceStats = await computeShotColorStats(refPath);
        const matchedGrade = computeColorMatchGrade(targetStats, referenceStats, params.strength ?? 0.85);

        let appliedResult: unknown = null;
        if (!params.dryRun) {
          appliedResult = await callAE("ae_color_grade", {
            compRef: params.compRef,
            layerRef: params.targetLayerRef,
            ...matchedGrade
          });
        }

        return toolSuccess({
          dryRun: Boolean(params.dryRun),
          strength: params.strength ?? 0.85,
          targetStats,
          referenceStats,
          matchedGrade,
          applied: appliedResult
        });
      } catch (err) {
        return toolError(err);
      } finally {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {}
      }
    }
  );
}
