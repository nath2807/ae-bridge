import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import {
  compRefSchema,
  layerRefSchema,
  colorSchema,
  toolSuccess,
  toolError
} from "./schemas.js";

export const textJustificationSchema = z
  .enum([
    "left",
    "center",
    "right",
    "fullJustifyLastLineLeft",
    "fullJustifyLastLineRight",
    "fullJustifyLastLineCenter",
    "fullJustifyLastLineFull"
  ])
  .describe("Paragraph text alignment / justification");

export function registerTextTools(server: McpServer): void {
  // 1. ae_get_text_document (read-only)
  server.tool(
    "ae_get_text_document",
    "Read the full TextDocument attributes of a text layer (text, font, fontSize, fill/stroke colors and flags, strokeWidth, strokeOverFill, tracking, leading, autoLeading, baselineShift, justification, fauxBold, fauxItalic, allCaps, smallCaps, boxText, boxTextSize).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target text layer to inspect"),
      time: z
        .number()
        .min(0)
        .optional()
        .describe("Optional composition time in seconds to sample keyframed Source Text")
    },
    async (params) => {
      try {
        const result = await callAE("ae_get_text_document", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_update_text (mutating)
  server.tool(
    "ae_update_text",
    "Update any subset of TextDocument character and paragraph attributes on an existing text layer without recreating it.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target text layer to update"),
      time: z
        .number()
        .min(0)
        .optional()
        .describe("Optional composition time in seconds to set a Source Text keyframe"),
      text: z.string().optional().describe("Updated text string content"),
      font: z.string().optional().describe("Font PostScript name (e.g. 'Arial-BoldMT')"),
      fontSize: z.number().positive().optional().describe("Font size in points"),
      fillColor: colorSchema
        .optional()
        .describe("Text fill color (automatically sets applyFill=true unless applyFill=false is passed)"),
      applyFill: z.boolean().optional().describe("Enable or disable text fill"),
      strokeColor: colorSchema
        .optional()
        .describe("Text stroke color (automatically sets applyStroke=true unless applyStroke=false is passed)"),
      applyStroke: z.boolean().optional().describe("Enable or disable text stroke"),
      strokeWidth: z.number().min(0).optional().describe("Stroke width in pixels"),
      strokeOverFill: z
        .boolean()
        .optional()
        .describe("Render stroke over fill (true) or fill over stroke (false)"),
      tracking: z.number().optional().describe("Tracking (letter spacing) value"),
      leading: z
        .number()
        .optional()
        .describe("Manual line leading in points (disables autoLeading unless autoLeading=true)"),
      autoLeading: z.boolean().optional().describe("Enable or disable automatic line leading"),
      baselineShift: z.number().optional().describe("Baseline shift offset in pixels"),
      justification: textJustificationSchema.optional(),
      fauxBold: z.boolean().optional().describe("Enable or disable faux bold (write requires AE 24.0+)"),
      fauxItalic: z.boolean().optional().describe("Enable or disable faux italic (write requires AE 24.0+)"),
      allCaps: z.boolean().optional().describe("Enable or disable All Caps (requires AE 24.0+ FontCapsOption)"),
      smallCaps: z.boolean().optional().describe("Enable or disable Small Caps (requires AE 24.0+ FontCapsOption)"),
      boxTextSize: z
        .array(z.number().positive())
        .min(2)
        .max(2)
        .optional()
        .describe("Paragraph box text dimensions [width, height] in pixels (box text layers only)"),
      perCharacter3D: z
        .boolean()
        .optional()
        .describe("Enable or disable per-character 3D transforms (layer.threeDPerChar)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_update_text", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_list_fonts (read-only, AE 24.0+)
  server.tool(
    "ae_list_fonts",
    "List installed system fonts or missing/substituted project fonts via AE 24.0+ app.fonts, with optional search, family filter, and missingOnly toggle.",
    {
      search: z
        .string()
        .optional()
        .describe("Case-insensitive substring matching postScriptName, familyName, styleName, or fullName"),
      family: z
        .string()
        .optional()
        .describe("Case-insensitive filter matching font familyName"),
      missingOnly: z
        .boolean()
        .optional()
        .default(false)
        .describe("When true, list only missing or substituted fonts referenced by the active project"),
      limit: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Optional maximum number of font entries to return")
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_fonts", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_set_text_path (mutating)
  server.tool(
    "ae_set_text_path",
    "Configure Text Path Options (ADBE Text Path Options) on a text layer to bind text to a mask path and adjust reverse, perpendicular, force align, and margin settings.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target text layer"),
      maskIndex: z
        .number()
        .int()
        .min(0)
        .optional()
        .describe("1-based mask index on the text layer to attach to, or 0 for None"),
      maskName: z
        .string()
        .optional()
        .describe("Name of a mask on the text layer to attach to (alternative to maskIndex)"),
      reversePath: z
        .boolean()
        .optional()
        .describe("Reverse text direction along the path (ADBE Text Reverse Path)"),
      perpendicularToPath: z
        .boolean()
        .optional()
        .describe("Keep characters perpendicular to the path (ADBE Text Perpendicular To Path)"),
      forceAlignPath: z
        .boolean()
        .optional()
        .describe("Force-align characters along the path between margins (ADBE Text Force Align Path)"),
      firstMargin: z
        .number()
        .optional()
        .describe("First margin offset along the path in pixels (ADBE Text First Margin)"),
      lastMargin: z
        .number()
        .optional()
        .describe("Last margin offset along the path in pixels (ADBE Text Last Margin)")
    },
    async (params) => {
      try {
        if (params.maskIndex !== undefined && params.maskName !== undefined) {
          throw new Error("Specify either maskIndex or maskName, not both.");
        }
        const result = await callAE("ae_set_text_path", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_style_text_range (mutating, AE 24.2/24.3+)
  server.tool(
    "ae_style_text_range",
    "Style a per-character sub-range on a text layer via TextDocument.characterRange (requires AE 24.2+/24.3+, guarded at runtime).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target text layer"),
      startIndex: z
        .number()
        .int()
        .min(0)
        .describe("0-based inclusive starting character index"),
      count: z
        .number()
        .int()
        .positive()
        .describe("Number of characters to style starting from startIndex"),
      text: z.string().optional().describe("Optional replacement text for the selected character range"),
      font: z.string().optional().describe("Font PostScript name for the range"),
      fontSize: z.number().positive().optional().describe("Font size in points for the range"),
      fillColor: colorSchema.optional().describe("Fill color for the range"),
      applyFill: z.boolean().optional().describe("Enable or disable fill for the range"),
      strokeColor: colorSchema.optional().describe("Stroke color for the range"),
      applyStroke: z.boolean().optional().describe("Enable or disable stroke for the range"),
      strokeWidth: z.number().min(0).optional().describe("Stroke width in pixels for the range"),
      strokeOverFill: z.boolean().optional().describe("Render stroke over fill for the range"),
      tracking: z.number().optional().describe("Tracking value for the range"),
      leading: z.number().optional().describe("Manual leading in points for the range"),
      autoLeading: z.boolean().optional().describe("Enable or disable auto leading for the range"),
      baselineShift: z.number().optional().describe("Baseline shift in pixels for the range"),
      fauxBold: z.boolean().optional().describe("Enable or disable faux bold for the range"),
      fauxItalic: z.boolean().optional().describe("Enable or disable faux italic for the range"),
      allCaps: z.boolean().optional().describe("Enable or disable All Caps for the range"),
      smallCaps: z.boolean().optional().describe("Enable or disable Small Caps for the range")
    },
    async (params) => {
      try {
        const result = await callAE("ae_style_text_range", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
