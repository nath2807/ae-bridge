import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import {
  compRefSchema,
  layerRefSchema,
  propertyPathSchema,
  keyframeItemSchema,
  spatialTangentSchema,
  toolSuccess,
  toolError
} from "./schemas.js";

export function registerAnimationTools(server: McpServer): void {
  // 1. ae_list_properties
  server.tool(
    "ae_list_properties",
    "List animatable properties and groups of a layer in After Effects up to a given depth.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to inspect"),
      path: propertyPathSchema.optional().describe("Optional property or group path to start from"),
      depth: z.number().int().min(1).max(10).optional().default(2).describe("Traversal depth for child groups (default 2)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_properties", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_get_property
  server.tool(
    "ae_get_property",
    "Get detailed information, current value, keyframe list (including spatial tangents and roving for spatial properties), expression, expressionEnabled, and expressionError for a property.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      path: propertyPathSchema.describe("Property path (e.g. ['Transform', 'Position'] or shortcut 'position')")
    },
    async (params) => {
      try {
        const result = await callAE("ae_get_property", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_set_property
  server.tool(
    "ae_set_property",
    "Set the static value of an After Effects property (number, array, hex color, boolean, or string).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      path: propertyPathSchema.describe("Property path (e.g. ['Transform', 'Opacity'] or shortcut 'opacity')"),
      value: z.union([
        z.number(),
        z.string(),
        z.boolean(),
        z.array(z.number())
      ]).describe("Value to assign (scalar, number array, or hex color string)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_set_property", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_add_keyframes
  server.tool(
    "ae_add_keyframes",
    "Add or update keyframes on a property with easing curves (linear, easeIn, easeOut, easyEase, hold, bezier), optional separate inType/outType interpolation, and optional spatial tangents and roving.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      path: propertyPathSchema.describe("Property path (e.g. ['Transform', 'Position'] or 'scale')"),
      keyframes: z.array(keyframeItemSchema).min(1).describe("List of keyframes to set with time, value, and optional easing, split inType/outType, or spatial parameters")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_keyframes", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4b. ae_set_spatial_keyframe
  server.tool(
    "ae_set_spatial_keyframe",
    "Configure spatial motion-path tangents, auto-Bezier, continuous handles, and roving on an existing keyframe of a spatial property (TwoD_SPATIAL or ThreeD_SPATIAL).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      path: propertyPathSchema.describe("Spatial property path (e.g. 'position', 'anchorPoint', or ['Transform', 'Position'])"),
      keyIndex: z.number().int().min(1).optional().describe("1-based keyframe index on the property (provide keyIndex or time)"),
      time: z.number().min(0).optional().describe("Keyframe time in seconds matched within 0.001s (provide keyIndex or time)"),
      inTangent: spatialTangentSchema.optional().describe("Incoming spatial motion-path tangent vector [x, y] (2D) or [x, y, z] (3D)"),
      outTangent: spatialTangentSchema.optional().describe("Outgoing spatial motion-path tangent vector [x, y] (2D) or [x, y, z] (3D)"),
      autoBezier: z.boolean().optional().describe("Enable or disable spatial auto-Bezier on the keyframe"),
      continuous: z.boolean().optional().describe("Enable or disable continuous (collinear) spatial tangents on the keyframe"),
      roving: z.boolean().optional().describe("Enable or disable roving across time (spatial intermediate keyframes only; invalid on first or last keyframe)")
    },
    async (params) => {
      try {
        if (params.keyIndex === undefined && params.time === undefined) {
          throw new Error("Either 'keyIndex' or 'time' must be provided for ae_set_spatial_keyframe.");
        }
        if (
          params.inTangent === undefined &&
          params.outTangent === undefined &&
          params.autoBezier === undefined &&
          params.continuous === undefined &&
          params.roving === undefined
        ) {
          throw new Error(
            "At least one spatial setting ('inTangent', 'outTangent', 'autoBezier', 'continuous', or 'roving') must be provided."
          );
        }
        const result = await callAE("ae_set_spatial_keyframe", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_remove_keyframes
  server.tool(
    "ae_remove_keyframes",
    "Remove keyframes from an After Effects property by times or clear all keyframes.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      path: propertyPathSchema.describe("Property path"),
      times: z.array(z.number()).optional().describe("Optional array of keyframe times in seconds to delete. If omitted, all keyframes are removed.")
    },
    async (params) => {
      try {
        const result = await callAE("ae_remove_keyframes", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_set_expression
  server.tool(
    "ae_set_expression",
    "Set, remove, or enable/disable an expression on an After Effects property. Pass an empty string to remove, or pass only 'enabled' to toggle prop.expressionEnabled without wiping the expression text.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer"),
      path: propertyPathSchema.describe("Property path"),
      expression: z.string().optional().describe("Expression script string to assign, or empty string to remove. Omit when only toggling 'enabled'."),
      enabled: z.boolean().optional().describe("Optional toggle for prop.expressionEnabled without wiping existing expression text")
    },
    async (params) => {
      try {
        if (params.expression === undefined && params.enabled === undefined) {
          throw new Error("At least one of 'expression' or 'enabled' must be provided for ae_set_expression.");
        }
        const result = await callAE("ae_set_expression", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6b. ae_autofix_expressions
  server.tool(
    "ae_autofix_expressions",
    "Repair broken expressions project-wide using After Effects' app.project.autoFixExpressions(oldText, newText) and optionally scan for remaining expressionError properties.",
    {
      oldText: z.string().min(1).describe("Substring in broken expressions to replace"),
      newText: z.string().describe("Replacement text to test in broken expressions"),
      scanErrors: z.boolean().optional().default(true).describe("Scan compositions for remaining expressionError properties before and after auto-fix (default true)"),
      compRef: compRefSchema.optional().describe("Optional composition to scope the post-fix expressionError scan (defaults to all compositions in the project)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_autofix_expressions", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_animate
  server.tool(
    "ae_animate",
    "Apply quick professional motion presets ('fadeIn', 'fadeOut', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown', 'scalePop', 'spinIn', 'blurIn', 'typewriter') with snappy ease-out curves.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to animate"),
      preset: z.enum([
        "fadeIn",
        "fadeOut",
        "slideInLeft",
        "slideInRight",
        "slideInUp",
        "slideInDown",
        "scalePop",
        "spinIn",
        "blurIn",
        "typewriter"
      ]).describe("Motion graphics animation preset"),
      startTime: z.number().min(0).optional().default(0).describe("Animation start time in seconds (default 0)"),
      duration: z.number().positive().optional().default(0.6).describe("Animation duration in seconds (default 0.6)"),
      options: z.record(z.any()).optional().describe("Optional preset parameters (e.g. { distance: 1920, rotations: 2, blurriness: 80 })")
    },
    async (params) => {
      try {
        const result = await callAE("ae_animate", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. ae_describe_property_tree
  server.tool(
    "ae_describe_property_tree",
    "Deeply inspect and introspect a layer's entire property hierarchy: match names, types, current values, expressions, keyframe counts, modification states, and property paths.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to inspect"),
      path: propertyPathSchema.optional().describe("Optional property or group path to start from (e.g. ['Transform'] or ['Effects'])"),
      maxDepth: z.number().int().min(1).max(10).optional().default(5).describe("Maximum recursion depth (default 5)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_describe_property_tree", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. ae_loop_property
  server.tool(
    "ae_loop_property",
    "Apply a verified After Effects loopOut() or loopIn() expression ('cycle', 'pingpong', 'offset', or 'continue') to any keyframed property.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer containing the animated property"),
      path: propertyPathSchema.describe("Property path (e.g. 'position', 'rotation', 'scale', or ['Transform', 'Opacity'])"),
      direction: z.enum(["out", "in"]).optional().default("out").describe("Loop direction: 'out' (loopOut after last keyframe) or 'in' (loopIn before first keyframe)"),
      type: z.enum(["cycle", "pingpong", "offset", "continue"]).optional().default("cycle").describe("Loop interpolation mode"),
      numKeyframes: z.number().int().min(0).optional().default(0).describe("Number of keyframe segments to loop (0 = all keyframes)")
    },
    async (params) => {
      try {
        const fnName = params.direction === "in" ? "loopIn" : "loopOut";
        const expr =
          params.type === "continue"
            ? `${fnName}("continue")`
            : `${fnName}("${params.type}", ${params.numKeyframes ?? 0})`;
        const result = await callAE("ae_set_expression", {
          compRef: params.compRef,
          layerRef: params.layerRef,
          path: params.path,
          expression: expr,
          enabled: true
        });
        return toolSuccess({
          expression: expr,
          direction: params.direction ?? "out",
          type: params.type ?? "cycle",
          numKeyframes: params.numKeyframes ?? 0,
          result
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
