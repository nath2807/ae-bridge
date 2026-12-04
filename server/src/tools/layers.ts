import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { compRefSchema, layerRefSchema, colorSchema, toolSuccess, toolError } from "./schemas.js";

export function registerLayerTools(server: McpServer): void {
  // 1. ae_add_solid
  server.tool(
    "ae_add_solid",
    "Add a colored solid or adjustment layer to a composition.",
    {
      compRef: compRefSchema.optional(),
      name: z.string().describe("Name of the solid layer"),
      color: colorSchema.describe("Color of the solid layer"),
      width: z.number().int().positive().optional().describe("Width in pixels (defaults to comp width)"),
      height: z.number().int().positive().optional().describe("Height in pixels (defaults to comp height)"),
      adjustment: z.boolean().optional().default(false).describe("Whether to create as an adjustment layer")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_solid", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_add_null
  server.tool(
    "ae_add_null",
    "Add a null object layer to a composition for parenting, rigging, and motion control.",
    {
      compRef: compRefSchema.optional(),
      name: z.string().describe("Name of the null layer")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_null", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_add_text
  server.tool(
    "ae_add_text",
    "Add a point or paragraph (box) text layer with formatting, font, size, fill/stroke styling, tracking, leading, baseline shift, and alignment to a composition.",
    {
      compRef: compRefSchema.optional(),
      text: z.string().describe("Text string content to display"),
      font: z.string().optional().describe("Font family or PostScript font name"),
      fontSize: z.number().positive().optional().default(100).describe("Font size in points (default 100)"),
      fillColor: colorSchema.optional().describe("Text fill color"),
      justification: z
        .enum([
          "left",
          "center",
          "right",
          "fullJustifyLastLineLeft",
          "fullJustifyLastLineRight",
          "fullJustifyLastLineCenter",
          "fullJustifyLastLineFull"
        ])
        .optional()
        .describe("Paragraph text alignment"),
      position: z.array(z.number()).min(2).max(3).optional().describe("2D/3D position [x, y] or [x, y, z] in pixels (defaults to comp center)"),
      boxSize: z
        .array(z.number().positive())
        .min(2)
        .max(2)
        .optional()
        .describe("Optional paragraph box text dimensions [width, height] in pixels (uses addBoxText when provided)"),
      tracking: z.number().optional().describe("Tracking (letter spacing) value"),
      leading: z.number().optional().describe("Manual line leading in points"),
      strokeColor: colorSchema.optional().describe("Text stroke color (enables stroke unless applyStroke=false)"),
      strokeWidth: z.number().min(0).optional().describe("Stroke width in pixels"),
      applyStroke: z.boolean().optional().describe("Enable or disable text stroke"),
      baselineShift: z.number().optional().describe("Baseline shift offset in pixels"),
      fauxBold: z.boolean().optional().describe("Enable or disable faux bold (AE 24.0+)"),
      fauxItalic: z.boolean().optional().describe("Enable or disable faux italic (AE 24.0+)"),
      allCaps: z.boolean().optional().describe("Enable or disable All Caps (AE 24.0+ FontCapsOption)"),
      perCharacter3D: z.boolean().optional().describe("Enable per-character 3D transforms (layer.threeDPerChar) for 3D character animation")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_text", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_add_shape
  server.tool(
    "ae_add_shape",
    "Add a parametric shape layer (rectangle, ellipse, star, or polygon) with optional fill, stroke, and roundness.",
    {
      compRef: compRefSchema.optional(),
      name: z.string().describe("Name of the shape layer"),
      shape: z.enum(["rectangle", "ellipse", "star", "polygon"]).describe("Parametric shape geometry"),
      size: z.array(z.number()).min(2).max(2).describe("Shape dimensions [width, height] in pixels"),
      fillColor: colorSchema.optional().describe("Shape fill color"),
      strokeColor: colorSchema.optional().describe("Shape stroke color"),
      strokeWidth: z.number().min(0).optional().describe("Stroke width in pixels"),
      roundness: z.number().min(0).optional().describe("Corner roundness in pixels")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_shape", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_add_camera
  server.tool(
    "ae_add_camera",
    "Add a 3D camera layer to a composition with an optional lens preset and 3D position.",
    {
      compRef: compRefSchema.optional(),
      name: z.string().describe("Name of the camera layer"),
      preset: z.enum(["35mm", "50mm", "85mm"]).optional().describe("Lens focal length preset"),
      cameraType: z.enum(["twoNode", "oneNode"]).optional().default("twoNode").describe("Camera rig mode: 'twoNode' (Point of Interest target) or 'oneNode' (free pan/tilt rotation)"),
      position: z.array(z.number()).min(3).max(3).optional().describe("Initial 3D position [x, y, z] in pixels")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_camera", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_add_light
  server.tool(
    "ae_add_light",
    "Add a light layer (point, spot, parallel, or ambient) to illuminate 3D layers in a composition.",
    {
      compRef: compRefSchema.optional(),
      name: z.string().describe("Name of the light layer"),
      type: z.enum(["point", "spot", "parallel", "ambient"]).describe("Type of light"),
      color: colorSchema.optional().describe("Color of emitted light"),
      intensity: z.number().optional().describe("Light intensity percentage (default 100)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_light", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_list_layers
  server.tool(
    "ae_list_layers",
    "List all layers in a composition with summaries of their types, switches, timing, track matte, and parent hierarchy.",
    {
      compRef: compRefSchema.optional()
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_layers", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. ae_update_layer
  server.tool(
    "ae_update_layer",
    "Update layer properties including switches (motionBlur, guideLayer, collapseTransformation, adjustmentLayer, audioEnabled), timing, blend mode, label color, and parent link (with optional setParentWithJump).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to update"),
      name: z.string().optional().describe("New layer name"),
      enabled: z.boolean().optional().describe("Layer visibility switch"),
      solo: z.boolean().optional().describe("Layer solo switch"),
      locked: z.boolean().optional().describe("Layer lock switch"),
      shy: z.boolean().optional().describe("Layer shy switch"),
      threeD: z.boolean().optional().describe("Layer 3D switch"),
      motionBlur: z.boolean().optional().describe("Layer motion blur switch (AVLayer only)"),
      guideLayer: z.boolean().optional().describe("Layer guide layer switch (AVLayer only)"),
      collapseTransformation: z.boolean().optional().describe("Collapse transformations / continuously rasterize switch (AVLayer only, requires canSetCollapseTransformation)"),
      adjustmentLayer: z.boolean().optional().describe("Adjustment layer switch (AVLayer only)"),
      audioEnabled: z.boolean().optional().describe("Layer audio enabled switch (AVLayer only)"),
      inPoint: z.number().optional().describe("Layer in-point time in seconds"),
      outPoint: z.number().optional().describe("Layer out-point time in seconds"),
      startTime: z.number().optional().describe("Layer start time in seconds"),
      parent: layerRefSchema.nullable().optional().describe("Parent layer reference, or null to unparent"),
      parentLayerRef: layerRefSchema.nullable().optional().describe("Alias for parent: parent layer reference, or null to unparent"),
      parentWithJump: z.boolean().optional().describe("When true and parent/parentLayerRef is specified, calls layer.setParentWithJump(parent) so local transform values are preserved"),
      blendMode: z.string().optional().describe("Layer blending mode ('normal', 'add', 'screen', 'multiply', 'overlay', 'softLight', etc.)"),
      autoOrient: z.enum(["off", "alongPath", "towardsCamera"]).optional().describe("Layer auto-orientation mode ('off', 'alongPath', or 'towardsCamera')"),
      label: z.number().int().min(0).max(16).optional().describe("Label color index (0-16)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_update_layer", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. ae_set_transform
  server.tool(
    "ae_set_transform",
    "Set static transform values (anchorPoint, position, scale, rotation, opacity) on a layer.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to modify transform on"),
      anchorPoint: z.array(z.number()).optional().describe("Anchor point [x, y] or [x, y, z] in pixels"),
      position: z.array(z.number()).optional().describe("Position [x, y] or [x, y, z] in pixels"),
      scale: z.union([z.number(), z.array(z.number())]).optional().describe("Scale percentage as uniform number or [x, y, z] array"),
      rotation: z.number().optional().describe("Rotation angle in degrees (Z-axis rotation for 3D layers)"),
      rotationX: z.number().optional().describe("X-axis rotation angle in degrees for 3D layers"),
      rotationY: z.number().optional().describe("Y-axis rotation angle in degrees for 3D layers"),
      rotationZ: z.number().optional().describe("Z-axis rotation angle in degrees for 3D layers"),
      orientation: z.array(z.number()).min(3).max(3).optional().describe("3D orientation [x, y, z] in degrees"),
      opacity: z.number().min(0).max(100).optional().describe("Opacity percentage (0-100)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_set_transform", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 10. ae_duplicate_layer
  server.tool(
    "ae_duplicate_layer",
    "Duplicate an existing layer within a composition.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to duplicate")
    },
    async (params) => {
      try {
        const result = await callAE("ae_duplicate_layer", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 11. ae_delete_layer
  server.tool(
    "ae_delete_layer",
    "Delete a layer from a composition.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to delete")
    },
    async (params) => {
      try {
        const result = await callAE("ae_delete_layer", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 12. ae_reorder_layer
  server.tool(
    "ae_reorder_layer",
    "Change the stacking order index of a layer in a composition.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to move"),
      newIndex: z.number().int().positive().describe("Target 1-based index in the layer stack")
    },
    async (params) => {
      try {
        const result = await callAE("ae_reorder_layer", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 13. ae_set_track_matte
  server.tool(
    "ae_set_track_matte",
    "Set or remove a layer's track matte (ALPHA, ALPHA_INVERTED, LUMA, LUMA_INVERTED, or NONE). Supports arbitrary matte layer selection via setTrackMatte() on AE 23.0+; on AE < 23.0 supports adjacent-layer legacy trackMatteType and returns an explicit unsupported version error for non-adjacent matteLayerRef.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target AVLayer to apply or remove a track matte on"),
      matteType: z
        .enum(["ALPHA", "ALPHA_INVERTED", "LUMA", "LUMA_INVERTED", "NONE"])
        .describe("Track matte mode: 'ALPHA', 'ALPHA_INVERTED', 'LUMA', 'LUMA_INVERTED', or 'NONE' to remove"),
      matteLayerRef: layerRefSchema
        .optional()
        .describe("Source matte layer reference (any AVLayer in AE 23.0+; in AE < 23.0 only the layer directly above is supported; omitted defaults to the layer directly above)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_set_track_matte", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  const layerStyleNameSchema = z
    .enum([
      "dropShadow",
      "innerShadow",
      "outerGlow",
      "innerGlow",
      "bevelEmboss",
      "satin",
      "colorOverlay",
      "gradientOverlay",
      "stroke"
    ])
    .describe("Layer Style identifier under 'ADBE Layer Styles'");

  // 14. ae_get_layer_styles
  server.tool(
    "ae_get_layer_styles",
    "Read already-present Layer Styles and their property values under 'ADBE Layer Styles' on a layer. Note: AE ExtendScript cannot add new Layer Styles via addProperty(); use ae_apply_preset with an .ffx preset to add styles first.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to inspect Layer Styles on"),
      style: layerStyleNameSchema
        .optional()
        .describe("Optional specific Layer Style to inspect (returns an error if not present on the layer; omit to list all present styles)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_get_layer_styles", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 15. ae_set_layer_style
  server.tool(
    "ae_set_layer_style",
    "Update properties or enabled state of an ALREADY-PRESENT Layer Style under 'ADBE Layer Styles' (dropShadow, innerShadow, outerGlow, innerGlow, bevelEmboss, satin, colorOverlay, gradientOverlay, stroke). Returns a clear error if the style is not present on the layer because AE ExtendScript cannot call addProperty() on 'ADBE Layer Styles' (apply an .ffx preset via ae_apply_preset first).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer containing the already-present Layer Style"),
      style: layerStyleNameSchema.describe("Target Layer Style to update (must already be present on the layer)"),
      enabled: z.boolean().optional().describe("Optional toggle to enable or disable the Layer Style"),
      properties: z
        .record(
          z.string(),
          z.union([z.number(), z.boolean(), z.string(), z.array(z.number())])
        )
        .optional()
        .describe("Map of style property aliases, display names, or matchNames to values (e.g., { color: '#000000', opacity: 75, distance: 12, blur: 20 })")
    },
    async (params) => {
      try {
        const hasProps = params.properties !== undefined && Object.keys(params.properties).length > 0;
        if (params.enabled === undefined && !hasProps) {
          return toolError(
            new Error("Validation error: ae_set_layer_style requires at least 'enabled' or a non-empty 'properties' map.")
          );
        }
        const result = await callAE("ae_set_layer_style", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
