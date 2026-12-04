import fs from "fs";
import path from "path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { compRefSchema, layerRefSchema, colorSchema, toolSuccess, toolError } from "./schemas.js";

export function registerEffectTools(server: McpServer): void {
  // 1. ae_list_installed_effects
  server.tool(
    "ae_list_installed_effects",
    "List all installed After Effects plugins and effects with display names, matchNames, and categories.",
    {
      filter: z.string().optional().describe("Case-insensitive keyword to filter effect names, matchNames, or categories")
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_installed_effects", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_add_effect
  server.tool(
    "ae_add_effect",
    "Add an effect to a layer in After Effects and optionally initialize its property values.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      effect: z.string().describe("Effect display name or matchName (e.g. 'Gaussian Blur' or 'ADBE Gaussian Blur 2')"),
      properties: z.record(z.any()).optional().describe("Initial property values to assign (e.g. { 'Blurriness': 25 })")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_effect", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_set_effect_property
  server.tool(
    "ae_set_effect_property",
    "Set the value of an effect parameter on a layer (supports numbers, arrays, booleans, hex colors, LAYER_INDEX, and MASK_INDEX; returns a clear error on CUSTOM_VALUE/NO_VALUE properties).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      effect: z.union([z.string(), z.number()]).describe("Effect display name, matchName, or 1-based index"),
      property: z.string().describe("Property name on the effect (e.g. 'Blurriness' or 'Color')"),
      value: z.union([
        z.number(),
        z.string(),
        z.boolean(),
        z.array(z.number())
      ]).describe("Value to assign (scalar, array, hex color, or 0/1-based integer for LAYER_INDEX/MASK_INDEX)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_set_effect_property", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_list_layer_effects
  server.tool(
    "ae_list_layer_effects",
    "List all effects applied to a layer including their enabled state, parameter values, and PropertyValueType safety metadata (unreadable CUSTOM_VALUE/NO_VALUE properties never throw).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer")
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_layer_effects", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_apply_preset
  server.tool(
    "ae_apply_preset",
    "Apply an After Effects .ffx Animation Preset file to a target layer via layer.applyPreset() (unlocks Layer Styles presets, complex Curves/Levels setups, and reusable effect stacks).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to apply the .ffx preset to"),
      presetPath: z.string().min(1).describe("Path to an After Effects .ffx Animation Preset file")
    },
    async (params) => {
      try {
        const resolvedPath = validateAllowedPath(params.presetPath, process.env.AE_BRIDGE_ALLOWED_DIRS);

        const ext = path.extname(resolvedPath).toLowerCase();
        if (ext !== ".ffx") {
          throw new Error(
            `Invalid preset file extension '${ext || "(none)"}': ae_apply_preset requires an '.ffx' After Effects Animation Preset file.`
          );
        }

        if (!fs.existsSync(resolvedPath)) {
          throw new Error(`Preset file not found: '${resolvedPath}'.`);
        }

        const stat = fs.statSync(resolvedPath);
        if (!stat.isFile()) {
          throw new Error(`Preset path is not a file: '${resolvedPath}'.`);
        }

        const result = await callAE("ae_apply_preset", {
          compRef: params.compRef,
          layerRef: params.layerRef,
          presetPath: resolvedPath
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_update_effect
  server.tool(
    "ae_update_effect",
    "Update an existing effect inside a layer's Effect Parade: toggle enabled state, rename the effect, or reorder its stack index via effect.moveTo(newIndex).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      effect: z.union([z.string().min(1), z.number().int().min(1)]).describe("Effect display name, matchName, or 1-based index"),
      enabled: z.boolean().optional().describe("Enable (true) or disable/bypass (false) the effect"),
      name: z.string().min(1).optional().describe("New display name for the effect"),
      newIndex: z.number().int().min(1).optional().describe("New 1-based stacking index in the layer's Effect Parade (uses effect.moveTo)")
    },
    async (params) => {
      try {
        if (params.enabled === undefined && params.name === undefined && params.newIndex === undefined) {
          throw new Error(
            "At least one update field ('enabled', 'name', or 'newIndex') must be provided for ae_update_effect."
          );
        }
        const result = await callAE("ae_update_effect", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_remove_effect
  server.tool(
    "ae_remove_effect",
    "Remove an effect from a layer by name or 1-based index.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      effect: z.union([z.string(), z.number()]).describe("Effect name, matchName, or 1-based index to remove")
    },
    async (params) => {
      try {
        const result = await callAE("ae_remove_effect", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. ae_key_screen
  server.tool(
    "ae_key_screen",
    "Apply a multi-stage VFX chroma-keying rig (Keylight 1.2 with Linear Color Key fallback, Advanced Spill Suppressor, and optional Simple Choker) to cleanly remove green, blue, or custom screen backgrounds.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Foreground footage layer to chroma-key"),
      screenColor: z
        .union([z.enum(["green", "blue"]), colorSchema])
        .optional()
        .default("green")
        .describe("Backdrop color preset ('green', 'blue') or exact hex/[r,g,b] screen color"),
      screenGain: z.number().min(0).max(200).optional().default(100).describe("Keylight screen gain (default 100)"),
      screenBalance: z.number().min(0).max(100).optional().default(50).describe("Keylight screen balance (default 50)"),
      clipBlack: z.number().min(0).max(100).optional().default(8).describe("Matte clip black threshold (0-100, default 8)"),
      clipWhite: z.number().min(0).max(100).optional().default(92).describe("Matte clip white threshold (0-100, default 92)"),
      screenShrinkGrow: z.number().min(-20).max(20).optional().default(-0.5).describe("Matte shrink/grow in pixels (default -0.5)"),
      screenSoftness: z.number().min(0).max(20).optional().default(0.5).describe("Matte edge softness in pixels (default 0.5)"),
      despill: z.boolean().optional().default(true).describe("Add Advanced Spill Suppressor after the keyer (default true)"),
      edgeChoke: z.number().min(-20).max(20).optional().default(0).describe("Optional Simple Choker edge choke pixels (0 = disabled)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_key_screen", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. ae_add_light_wrap
  server.tool(
    "ae_add_light_wrap",
    "Create a native VFX light-wrap layer above a keyed foreground subject that bleeds blurred background illumination softly around the subject silhouette edges using Screen blend and Set Matte.",
    {
      compRef: compRefSchema.optional(),
      foregroundLayerRef: layerRefSchema.describe("Keyed / transparent foreground subject layer"),
      backgroundLayerRef: layerRefSchema.describe("Background plate layer providing ambient edge spill"),
      name: z.string().optional().describe("Optional custom name for the created light wrap layer"),
      intensity: z.number().min(0).max(100).optional().default(45).describe("Light wrap layer opacity percentage (0-100, default 45)"),
      blurRadius: z.number().min(1).max(200).optional().default(35).describe("Background pre-blur radius in pixels (default 35)"),
      edgeSoftness: z.number().min(1).max(150).optional().default(18).describe("Inward edge wrap feather radius in pixels (default 18)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_light_wrap", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
