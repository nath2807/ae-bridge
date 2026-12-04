import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { requireDestructiveConfirm } from "../utils/toolSafety.js";
import { compRefSchema, layerRefSchema, colorSchema, toolSuccess, toolError } from "./schemas.js";

export const point2DSchema = z
  .array(z.number().finite())
  .min(2)
  .max(2)
  .describe("2D point [x, y] in pixels");

export const maskModeSchema = z
  .enum(["ADD", "SUBTRACT", "INTERSECT", "LIGHTEN", "DARKEN", "DIFFERENCE", "NONE"])
  .describe("Mask blending mode");

export const maskRefObjectSchema = z.object({
  maskIndex: z.number().int().positive().optional().describe("1-based index of the mask on the layer"),
  maskName: z.string().min(1).optional().describe("Exact name of the mask on the layer")
});

export const maskRefSchema = z
  .union([
    z.number().int().positive().describe("1-based mask index"),
    z.string().min(1).describe("Exact mask name"),
    maskRefObjectSchema
  ])
  .describe("Reference to a mask by 1-based index, exact name, or { maskIndex, maskName }");

export const maskBoundsSchema = z
  .object({
    x: z.number().finite().describe("Left X coordinate in layer space"),
    y: z.number().finite().describe("Top Y coordinate in layer space"),
    width: z.number().finite().positive().describe("Mask width in pixels"),
    height: z.number().finite().positive().describe("Mask height in pixels")
  })
  .describe("Bounding box { x, y, width, height } in layer coordinates for 'rectangle' or 'ellipse' masks");

export const maskFeatherSchema = z
  .union([
    z.number().finite().min(0).describe("Uniform feather radius in pixels"),
    z.array(z.number().finite().min(0)).min(2).max(2).describe("Non-uniform [featherX, featherY] in pixels")
  ])
  .describe("Mask feather in pixels: scalar (uniform) or [featherX, featherY]");

export const shapeFillSchema = z
  .object({
    color: colorSchema.describe("Fill color as [r, g, b] or hex string"),
    opacity: z.number().finite().min(0).max(100).optional().describe("Fill opacity percentage (0-100, default 100)")
  })
  .describe("Vector shape fill configuration");

export const shapeStrokeSchema = z
  .object({
    color: colorSchema.optional().describe("Stroke color as [r, g, b] or hex string (default white)"),
    width: z.number().finite().min(0).optional().describe("Stroke width in pixels (default 2)"),
    opacity: z.number().finite().min(0).max(100).optional().describe("Stroke opacity percentage (0-100, default 100)"),
    lineCap: z.enum(["butt", "round", "projecting"]).optional().describe("Stroke line cap style"),
    lineJoin: z.enum(["miter", "round", "bevel"]).optional().describe("Stroke line join style"),
    dashes: z
      .array(z.number().finite().positive())
      .min(1)
      .max(6)
      .optional()
      .describe("Dash/gap pattern [dash1, gap1, dash2, gap2, dash3, gap3] in pixels (1-6 values)"),
    dashOffset: z.number().finite().optional().describe("Stroke dash offset in pixels (used when dashes is provided)")
  })
  .describe("Vector shape stroke configuration");

export const shapeOperatorTypeSchema = z
  .enum([
    "trim",
    "repeater",
    "merge",
    "wiggle",
    "offset",
    "roundCorners",
    "zigZag",
    "puckerBloat",
    "twist",
    "wiggleTransform"
  ])
  .describe("Shape Layer path operator type");

export const trimOperatorSettingsSchema = z
  .object({
    start: z.number().finite().min(0).max(100).optional().describe("Trim start percentage (0-100)"),
    end: z.number().finite().min(0).max(100).optional().describe("Trim end percentage (0-100)"),
    offset: z.number().finite().optional().describe("Trim offset angle in degrees"),
    trimMultipleShapes: z
      .enum(["simultaneously", "individually"])
      .optional()
      .describe("How Trim Paths processes multiple shapes ('simultaneously' or 'individually')")
  })
  .strict();

export const repeaterOperatorSettingsSchema = z
  .object({
    copies: z.number().finite().min(0).optional().describe("Number of repeated copies"),
    offset: z.number().finite().optional().describe("Copy index offset"),
    composite: z.enum(["below", "above"]).optional().describe("Composite stacking order ('below' or 'above')"),
    position: point2DSchema.optional().describe("Per-copy transform position offset [x, y]"),
    scale: z
      .union([z.number().finite(), point2DSchema])
      .optional()
      .describe("Per-copy transform scale percentage (uniform number or [sx, sy])"),
    rotation: z.number().finite().optional().describe("Per-copy transform rotation in degrees"),
    startOpacity: z.number().finite().min(0).max(100).optional().describe("Start opacity percentage (0-100)"),
    endOpacity: z.number().finite().min(0).max(100).optional().describe("End opacity percentage (0-100)")
  })
  .strict();

export const mergeOperatorSettingsSchema = z
  .object({
    mode: z
      .enum(["merge", "add", "subtract", "intersect", "excludeIntersections"])
      .optional()
      .describe("Boolean merge mode")
  })
  .strict();

export const wiggleOperatorSettingsSchema = z
  .object({
    size: z.number().finite().min(0).optional().describe("Wiggle displacement size in pixels"),
    detail: z.number().finite().min(0).optional().describe("Wiggle detail (segments per unit)"),
    points: z.enum(["corner", "smooth"]).optional().describe("Generated vertex style ('corner' or 'smooth')"),
    wigglesPerSecond: z.number().finite().min(0).optional().describe("Animation frequency in wiggles per second"),
    correlation: z.number().finite().min(0).max(100).optional().describe("Correlation percentage (0-100)"),
    randomSeed: z.number().finite().optional().describe("Random seed value")
  })
  .strict();

export const offsetOperatorSettingsSchema = z
  .object({
    amount: z.number().finite().optional().describe("Offset amount in pixels (positive expands, negative contracts)"),
    lineJoin: z.enum(["miter", "round", "bevel"]).optional().describe("Corner join style"),
    miterLimit: z.number().finite().min(1).optional().describe("Miter limit when lineJoin is 'miter'"),
    copies: z.number().finite().min(1).optional().describe("Number of offset copies (requires AE 17.5+)"),
    copyOffset: z.number().finite().optional().describe("Offset spacing between copies in pixels (requires AE 17.5+)")
  })
  .strict();

export const roundCornersOperatorSettingsSchema = z
  .object({
    radius: z.number().finite().min(0).optional().describe("Corner rounding radius in pixels")
  })
  .strict();

export const zigZagOperatorSettingsSchema = z
  .object({
    size: z.number().finite().min(0).optional().describe("Zig Zag amplitude size in pixels"),
    ridgesPerSegment: z.number().finite().min(0).optional().describe("Number of zig-zag ridges per path segment"),
    points: z.enum(["corner", "smooth"]).optional().describe("Zig Zag ridge vertex style ('corner' or 'smooth')")
  })
  .strict();

export const puckerBloatOperatorSettingsSchema = z
  .object({
    amount: z.number().finite().optional().describe("Pucker (<0) or Bloat (>0) percentage amount")
  })
  .strict();

export const twistOperatorSettingsSchema = z
  .object({
    angle: z.number().finite().optional().describe("Twist angle in degrees"),
    center: point2DSchema.optional().describe("Twist pivot center [x, y] in shape coordinates")
  })
  .strict();

export const wiggleTransformOperatorSettingsSchema = z
  .object({
    wigglesPerSecond: z.number().finite().min(0).optional().describe("Wiggle frequency per second"),
    correlation: z.number().finite().min(0).max(100).optional().describe("Correlation percentage (0-100)"),
    position: point2DSchema.optional().describe("Maximum position wiggle range [x, y]"),
    scale: z.union([z.number().finite(), point2DSchema]).optional().describe("Maximum scale wiggle range (% or [sx, sy])"),
    rotation: z.number().finite().optional().describe("Maximum rotation wiggle range in degrees"),
    randomSeed: z.number().finite().optional().describe("Random seed value")
  })
  .strict();

export const OPERATOR_SETTINGS_SCHEMAS = {
  trim: trimOperatorSettingsSchema,
  repeater: repeaterOperatorSettingsSchema,
  merge: mergeOperatorSettingsSchema,
  wiggle: wiggleOperatorSettingsSchema,
  offset: offsetOperatorSettingsSchema,
  roundCorners: roundCornersOperatorSettingsSchema,
  zigZag: zigZagOperatorSettingsSchema,
  puckerBloat: puckerBloatOperatorSettingsSchema,
  twist: twistOperatorSettingsSchema,
  wiggleTransform: wiggleTransformOperatorSettingsSchema
} as const;

const combinedOperatorSettingsShape = z
  .object({
    // trim
    start: z.number().finite().min(0).max(100).optional().describe("Trim Paths: start percentage (0-100)"),
    end: z.number().finite().min(0).max(100).optional().describe("Trim Paths: end percentage (0-100)"),
    offset: z.number().finite().optional().describe("Trim Paths / Repeater: offset value"),
    trimMultipleShapes: z
      .enum(["simultaneously", "individually"])
      .optional()
      .describe("Trim Paths: 'simultaneously' or 'individually'"),
    // repeater & offset
    copies: z.number().finite().min(0).optional().describe("Repeater / Offset Paths: number of copies"),
    composite: z.enum(["below", "above"]).optional().describe("Repeater: composite order ('below' or 'above')"),
    position: point2DSchema.optional().describe("Repeater: transform position [x, y]"),
    scale: z.union([z.number().finite(), point2DSchema]).optional().describe("Repeater: transform scale (% or [sx, sy])"),
    rotation: z.number().finite().optional().describe("Repeater: transform rotation in degrees"),
    startOpacity: z.number().finite().min(0).max(100).optional().describe("Repeater: start opacity (0-100)"),
    endOpacity: z.number().finite().min(0).max(100).optional().describe("Repeater: end opacity (0-100)"),
    // merge
    mode: z
      .enum(["merge", "add", "subtract", "intersect", "excludeIntersections"])
      .optional()
      .describe("Merge Paths: boolean mode"),
    // wiggle
    size: z.number().finite().min(0).optional().describe("Wiggle Paths: displacement size"),
    detail: z.number().finite().min(0).optional().describe("Wiggle Paths: detail level"),
    points: z.enum(["corner", "smooth"]).optional().describe("Wiggle Paths: 'corner' or 'smooth'"),
    wigglesPerSecond: z.number().finite().min(0).optional().describe("Wiggle Paths: wiggles per second"),
    correlation: z.number().finite().min(0).max(100).optional().describe("Wiggle Paths: correlation (0-100)"),
    randomSeed: z.number().finite().optional().describe("Wiggle Paths: random seed"),
    // offset
    amount: z.number().finite().optional().describe("Offset Paths: amount in pixels"),
    lineJoin: z.enum(["miter", "round", "bevel"]).optional().describe("Offset Paths: line join ('miter', 'round', 'bevel')"),
    miterLimit: z.number().finite().min(1).optional().describe("Offset Paths: miter limit"),
    copyOffset: z.number().finite().optional().describe("Offset Paths: spacing between copies (AE 17.5+)"),
    // roundCorners
    radius: z.number().finite().min(0).optional().describe("Round Corners: radius in pixels"),
    // zigZag
    ridgesPerSegment: z.number().finite().min(0).optional().describe("Zig Zag: ridges per segment"),
    // twist
    angle: z.number().finite().optional().describe("Twist: twist angle in degrees"),
    center: point2DSchema.optional().describe("Twist: twist center point [x, y]")
  })
  .strict()
  .describe("Operator-specific settings validated strictly against the chosen operator type");

function isValidMaskRef(maskRef: z.infer<typeof maskRefSchema>): boolean {
  if (typeof maskRef === "number" || typeof maskRef === "string") {
    return true;
  }
  return maskRef.maskIndex !== undefined || maskRef.maskName !== undefined;
}

function validateTangentsMatchVertices(
  ctx: z.RefinementCtx,
  verticesLength: number,
  inTangents?: number[][],
  outTangents?: number[][]
): void {
  if (inTangents && inTangents.length > 0 && inTangents.length !== verticesLength) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["inTangents"],
      message: `inTangents length (${inTangents.length}) must match vertices length (${verticesLength}).`
    });
  }
  if (outTangents && outTangents.length > 0 && outTangents.length !== verticesLength) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["outTangents"],
      message: `outTangents length (${outTangents.length}) must match vertices length (${verticesLength}).`
    });
  }
}

// Raw Zod shapes for MCP tool registration (kept flat so zodToJsonSchema works cleanly)
const listMasksRawShape = {
  compRef: compRefSchema.optional(),
  layerRef: layerRefSchema.describe("Target layer whose masks will be listed"),
  time: z
    .number()
    .finite()
    .min(0)
    .optional()
    .describe("Optional comp time in seconds at which to evaluate animated mask properties (defaults to current comp time)")
};

const addMaskRawShape = {
  compRef: compRefSchema.optional(),
  layerRef: layerRefSchema.describe("Target layer to add the mask to"),
  shapeType: z
    .enum(["rectangle", "ellipse", "path"])
    .optional()
    .default("rectangle")
    .describe("Mask shape geometry: 'rectangle', 'ellipse', or custom Bezier 'path'"),
  bounds: maskBoundsSchema.optional(),
  vertices: z
    .array(point2DSchema)
    .min(2)
    .optional()
    .describe("2D [x, y] vertices in layer coordinates (required when shapeType is 'path')"),
  inTangents: z
    .array(point2DSchema)
    .optional()
    .describe("Optional incoming Bezier tangent offsets [dx, dy] per vertex (must match vertices length)"),
  outTangents: z
    .array(point2DSchema)
    .optional()
    .describe("Optional outgoing Bezier tangent offsets [dx, dy] per vertex (must match vertices length)"),
  closed: z.boolean().optional().default(true).describe("Whether the mask path is closed (default true)"),
  maskMode: maskModeSchema.optional().default("ADD"),
  inverted: z.boolean().optional().default(false).describe("Whether the mask is inverted"),
  feather: maskFeatherSchema.optional(),
  expansion: z.number().finite().optional().describe("Mask expansion in pixels (positive expands, negative contracts)"),
  opacity: z.number().finite().min(0).max(100).optional().describe("Mask opacity percentage (0-100)"),
  name: z.string().min(1).optional().describe("Optional display name for the mask")
};

const updateMaskRawShape = {
  compRef: compRefSchema.optional(),
  layerRef: layerRefSchema.describe("Target layer containing the mask"),
  maskRef: maskRefSchema,
  name: z.string().min(1).optional().describe("New display name for the mask"),
  vertices: z
    .array(point2DSchema)
    .min(2)
    .optional()
    .describe("Updated 2D [x, y] path vertices in layer coordinates"),
  inTangents: z
    .array(point2DSchema)
    .optional()
    .describe("Updated incoming Bezier tangent offsets [dx, dy] per vertex"),
  outTangents: z
    .array(point2DSchema)
    .optional()
    .describe("Updated outgoing Bezier tangent offsets [dx, dy] per vertex"),
  closed: z.boolean().optional().describe("Whether the mask path is closed"),
  maskMode: maskModeSchema.optional(),
  inverted: z.boolean().optional().describe("Whether the mask is inverted"),
  feather: maskFeatherSchema.optional(),
  expansion: z.number().finite().optional().describe("Mask expansion in pixels"),
  opacity: z.number().finite().min(0).max(100).optional().describe("Mask opacity percentage (0-100)")
};

const removeMaskRawShape = {
  compRef: compRefSchema.optional(),
  layerRef: layerRefSchema.describe("Target layer containing the mask"),
  maskRef: maskRefSchema,
  confirm: z
    .boolean()
    .optional()
    .describe("Must be set to true to confirm permanently removing the mask")
};

const addShapePathRawShape = {
  compRef: compRefSchema.optional(),
  layerRef: layerRefSchema
    .optional()
    .describe("Existing Shape Layer to append a new ADBE Vector Group to; omit to create a new Shape Layer"),
  name: z
    .string()
    .min(1)
    .optional()
    .describe("Layer name when creating a new Shape Layer (ignored when layerRef is provided)"),
  groupName: z
    .string()
    .min(1)
    .optional()
    .describe("Name for the created ADBE Vector Group"),
  vertices: z
    .array(point2DSchema)
    .min(2)
    .describe("Array of 2D [x, y] Bezier vertices in shape layer coordinates"),
  inTangents: z
    .array(point2DSchema)
    .optional()
    .describe("Optional incoming Bezier tangent offsets [dx, dy] per vertex"),
  outTangents: z
    .array(point2DSchema)
    .optional()
    .describe("Optional outgoing Bezier tangent offsets [dx, dy] per vertex"),
  closed: z.boolean().optional().default(true).describe("Whether the vector path is closed (default true)"),
  fill: shapeFillSchema.optional(),
  stroke: shapeStrokeSchema.optional()
};

const addShapeOperatorRawShape = {
  compRef: compRefSchema.optional(),
  layerRef: layerRefSchema.describe("Target Shape Layer"),
  groupName: z
    .string()
    .min(1)
    .optional()
    .describe("Optional name of an ADBE Vector Group inside the Shape Layer; omit to add at the Shape Layer root"),
  name: z.string().min(1).optional().describe("Optional custom display name for the operator"),
  operator: shapeOperatorTypeSchema,
  settings: combinedOperatorSettingsShape.optional()
};

// Full validated schemas with cross-field refinements
export const listMasksSchema = z.object(listMasksRawShape);

export const addMaskSchema = z.object(addMaskRawShape).superRefine((data, ctx) => {
  if (data.shapeType === "path") {
    if (!data.vertices || data.vertices.length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["vertices"],
        message: "vertices with at least 2 [x, y] points is required when shapeType is 'path'."
      });
      return;
    }
    validateTangentsMatchVertices(ctx, data.vertices.length, data.inTangents, data.outTangents);
  } else if (data.vertices) {
    validateTangentsMatchVertices(ctx, data.vertices.length, data.inTangents, data.outTangents);
  }
});

export const updateMaskSchema = z.object(updateMaskRawShape).superRefine((data, ctx) => {
  if (!isValidMaskRef(data.maskRef)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["maskRef"],
      message: "maskRef object must specify at least maskIndex or maskName."
    });
  }
  if (data.vertices) {
    validateTangentsMatchVertices(ctx, data.vertices.length, data.inTangents, data.outTangents);
  }
});

export const removeMaskSchema = z.object(removeMaskRawShape).superRefine((data, ctx) => {
  if (!isValidMaskRef(data.maskRef)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["maskRef"],
      message: "maskRef object must specify at least maskIndex or maskName."
    });
  }
});

export const addShapePathSchema = z.object(addShapePathRawShape).superRefine((data, ctx) => {
  validateTangentsMatchVertices(ctx, data.vertices.length, data.inTangents, data.outTangents);
});

export const addShapeOperatorSchema = z.object(addShapeOperatorRawShape).superRefine((data, ctx) => {
  if (data.settings !== undefined) {
    const specificSchema = OPERATOR_SETTINGS_SCHEMAS[data.operator];
    const parsed = specificSchema.safeParse(data.settings);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          ...issue,
          path: ["settings", ...issue.path]
        });
      }
    }
  }
});

export function registerShapeTools(server: McpServer): void {
  // 1. ae_list_masks (read-only)
  server.tool(
    "ae_list_masks",
    "List all masks on a layer including index, name, maskMode, inverted, opacity, feather, expansion, Bezier vertices, tangents, and closed state.",
    listMasksRawShape,
    async (params) => {
      try {
        const validated = listMasksSchema.parse(params);
        const result = await callAE("ae_list_masks", validated);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_add_mask (mutating)
  server.tool(
    "ae_add_mask",
    "Add a mask to a layer via ADBE Mask Parade supporting rectangle, ellipse, or custom Bezier path geometry with mode, inversion, feather, expansion, opacity, and name.",
    addMaskRawShape,
    async (params) => {
      try {
        const validated = addMaskSchema.parse(params);
        const result = await callAE("ae_add_mask", validated);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_update_mask (mutating)
  server.tool(
    "ae_update_mask",
    "Update an existing mask on a layer by index or name (Bezier vertices/tangents/closed, maskMode, inverted, feather, expansion, opacity, or name).",
    updateMaskRawShape,
    async (params) => {
      try {
        const validated = updateMaskSchema.parse(params);
        const result = await callAE("ae_update_mask", validated);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_remove_mask (mutating, destructive)
  server.tool(
    "ae_remove_mask",
    "Permanently remove a mask from a layer by index or name. Destructive action: requires confirm=true.",
    removeMaskRawShape,
    async (params) => {
      try {
        const validated = removeMaskSchema.parse(params);
        requireDestructiveConfirm(
          validated.confirm,
          "ae_remove_mask",
          "permanently removes a mask from the target layer"
        );
        const result = await callAE("ae_remove_mask", validated);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_add_shape_path (mutating)
  server.tool(
    "ae_add_shape_path",
    "Add a custom Bezier vector path on a new Shape Layer (or as a new ADBE Vector Group on an existing Shape Layer when layerRef is provided) with optional fill and stroke (including lineCap, lineJoin, and dashes).",
    addShapePathRawShape,
    async (params) => {
      try {
        const validated = addShapePathSchema.parse(params);
        const result = await callAE("ae_add_shape_path", validated);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_add_shape_operator (mutating)
  server.tool(
    "ae_add_shape_operator",
    "Add and configure a Shape Layer path operator (trim, repeater, merge, wiggle, offset, roundCorners, zigZag, puckerBloat, twist, or wiggleTransform) at the Shape Layer root or inside a named ADBE Vector Group.",
    addShapeOperatorRawShape,
    async (params) => {
      try {
        const validated = addShapeOperatorSchema.parse(params);
        const result = await callAE("ae_add_shape_operator", validated);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_add_shape_gradient (mutating)
  server.tool(
    "ae_add_shape_gradient",
    "Add a linear or radial Gradient Fill (ADBE Vector Graphic - G-Fill) or Gradient Stroke (ADBE Vector Graphic - G-Stroke) to a Shape Layer root or named vector group.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target Shape Layer"),
      groupName: z.string().min(1).optional().describe("Optional vector group name inside the Shape Layer"),
      name: z.string().min(1).optional().describe("Optional display name for the gradient property"),
      target: z.enum(["fill", "stroke"]).optional().default("fill").describe("Gradient Fill ('fill') or Gradient Stroke ('stroke')"),
      gradientType: z.enum(["linear", "radial"]).optional().default("linear").describe("Gradient geometry ('linear' or 'radial')"),
      startPoint: point2DSchema.optional().describe("Gradient start point [x, y] in shape coordinates"),
      endPoint: point2DSchema.optional().describe("Gradient end point [x, y] in shape coordinates"),
      highlightLength: z.number().finite().min(-100).max(100).optional().describe("Radial gradient highlight length (-100 to 100)"),
      highlightAngle: z.number().finite().optional().describe("Radial gradient highlight angle in degrees"),
      opacity: z.number().finite().min(0).max(100).optional().describe("Gradient opacity percentage (0-100)"),
      strokeWidth: z.number().finite().min(0).optional().describe("Stroke width in pixels (when target='stroke')")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_shape_gradient", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
