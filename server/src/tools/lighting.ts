import path from "path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { compRefSchema, layerRefSchema, colorSchema, toolSuccess, toolError } from "./schemas.js";
import { resolveOrFetchHdri } from "../blender/hdri.js";

export function registerLightingTools(server: McpServer): void {
  // 1. ae_setup_lighting
  server.tool(
    "ae_setup_lighting",
    "Deploy a complete 3D lighting rig preset ('threePoint', 'dramatic', 'neon', 'studio', 'sunset', 'moody', 'soft') with configured key, fill, rim lights and shadow parameters.",
    {
      compRef: compRefSchema.optional(),
      preset: z.enum([
        "threePoint",
        "dramatic",
        "neon",
        "studio",
        "sunset",
        "moody",
        "soft"
      ]).describe("Lighting aesthetic preset"),
      shadows: z.boolean().optional().default(true).describe("Whether scene lights should cast physical shadows")
    },
    async (params) => {
      try {
        const result = await callAE("ae_setup_lighting", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_set_light
  server.tool(
    "ae_set_light",
    "Fine-tune light parameters (intensity, color, cone angle, cone feather, shadows, shadow darkness, shadow diffusion) on any light layer.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target light layer"),
      intensity: z.number().min(0).optional().describe("Light intensity percentage (default 100%)"),
      color: colorSchema.optional().describe("Light emission color (hex string or [r, g, b] array)"),
      coneAngle: z.number().min(0).max(180).optional().describe("Spotlight cone angle in degrees (0 - 180)"),
      coneFeather: z.number().min(0).max(100).optional().describe("Spotlight cone edge feather percentage (0 - 100)"),
      castsShadows: z.boolean().optional().describe("Enable or disable shadow casting"),
      shadowDarkness: z.number().min(0).max(100).optional().describe("Shadow density percentage (0 - 100)"),
      shadowDiffusion: z.number().min(0).optional().describe("Soft shadow edge penumbra diffusion in pixels")
    },
    async (params) => {
      try {
        const result = await callAE("ae_set_light", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_add_environment_light
  server.tool(
    "ae_add_environment_light",
    "Add an Image-Based Lighting (IBL) Environment Light to illuminate 3D models and extruded objects with HDR reflections (requires After Effects 24.0+ Advanced 3D; footage lightSource binding requires AE 24.3+).",
    {
      compRef: compRefSchema.optional(),
      name: z.string().optional().describe("Optional custom name for the environment light layer (default 'Environment Light')"),
      hdriItemId: z.number().int().optional().describe("Backwards-compatible project item ID of an HDRI/EXR footage item to bind as lightSource (AE 24.3+)"),
      sourceItemId: z.number().int().optional().describe("Project item ID of a footage/comp item to bind to lightLayer.lightSource (AE 24.3+)"),
      sourceName: z.string().min(1).optional().describe("Project item name (or existing 2D layer name in the comp) to bind to lightLayer.lightSource (AE 24.3+)"),
      intensity: z.number().min(0).optional().default(100).describe("Environment lighting emission intensity percentage"),
      castsShadows: z.boolean().optional().describe("Optional flag to enable shadow casting on the environment light")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_environment_light", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_setup_hdri_lighting
  server.tool(
    "ae_setup_hdri_lighting",
    "One-click Image-Based Lighting (IBL) for After Effects Advanced 3D (AE 24.0+/24.3+): resolves or downloads a CC0 Poly Haven HDRI (or uses a local .hdr/.exr), switches the comp to Advanced 3D GPU ('ADBE Calder'), imports the HDRI map, and binds it to an Environment Light layer.",
    {
      compRef: compRefSchema.optional(),
      preset: z
        .string()
        .optional()
        .default("studio_small_08")
        .describe(
          "Studio HDRI alias ('studioSoft', 'studioDramatic', 'darkStudio', 'workshop', 'cityGlass', 'goldenSunset', 'naturalForest') or Poly Haven HDRI ID (e.g. 'studio_small_08')"
        ),
      hdriPath: z
        .string()
        .optional()
        .describe("Optional local .hdr or .exr file path (overrides preset and skips network fetch)"),
      resolution: z
        .enum(["1k", "2k"])
        .optional()
        .default("1k")
        .describe("Poly Haven HDRI resolution when downloading"),
      intensity: z
        .number()
        .min(0)
        .optional()
        .default(100)
        .describe("Environment light intensity percentage"),
      castsShadows: z
        .boolean()
        .optional()
        .default(true)
        .describe("Enable soft HDR shadow casting on the environment light"),
      name: z
        .string()
        .optional()
        .default("HDRI Environment Light")
        .describe("Layer name for the created Environment Light"),
      ensureAdvanced3d: z
        .boolean()
        .optional()
        .default(true)
        .describe("Automatically switch the comp 3D renderer to Advanced 3D GPU ('ADBE Calder')")
    },
    async (params) => {
      try {
        const resolved = await resolveOrFetchHdri({
          hdriPath: params.hdriPath,
          preset: params.preset,
          resolution: params.resolution
        });

        let rendererResult: any = null;
        let rendererWarning: string | null = null;
        if (params.ensureAdvanced3d !== false) {
          try {
            rendererResult = await callAE("ae_set_3d_renderer", {
              compRef: params.compRef,
              renderer: "advanced"
            });
          } catch (errRenderer) {
            rendererWarning =
              errRenderer instanceof Error ? errRenderer.message : String(errRenderer);
          }
        }

        const importResult = (await callAE("ae_import_files", {
          paths: [resolved.hdriPath],
          folderName: "HDRI Environments",
          asSequence: false
        })) as any;

        const firstItem =
          importResult && Array.isArray(importResult.items) && importResult.items.length > 0
            ? importResult.items[0]
            : null;
        const sourceItemId =
          firstItem && typeof firstItem.id === "number" ? firstItem.id : undefined;
        const sourceName =
          firstItem && typeof firstItem.name === "string"
            ? firstItem.name
            : path.basename(resolved.hdriPath);

        const envPayload: Record<string, unknown> = {
          compRef: params.compRef,
          name: params.name,
          intensity: params.intensity,
          castsShadows: params.castsShadows
        };
        if (sourceItemId !== undefined) {
          envPayload.sourceItemId = sourceItemId;
        } else {
          envPayload.sourceName = sourceName;
        }

        const envLightResult = await callAE("ae_add_environment_light", envPayload);

        return toolSuccess({
          hdriPath: resolved.hdriPath,
          name: resolved.name,
          source: resolved.source,
          downloaded: resolved.downloaded,
          bytes: resolved.bytes,
          renderer: rendererResult?.renderer ?? null,
          rendererWarning,
          importedItemId: sourceItemId ?? null,
          importedItemName: sourceName,
          environmentLight: envLightResult
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
