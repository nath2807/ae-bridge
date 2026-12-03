import fs from "fs";
import path from "path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { compRefSchema, layerRefSchema, propertyPathSchema, colorSchema, toolSuccess, toolError } from "./schemas.js";
import { getDefaultRenderDir, RENDER_PRESETS } from "./render.js";
import { validateAllowedPath } from "../utils/toolSafety.js";

const alternateSourceSchema = z
  .object({
    itemId: z.number().int().optional().describe("Project item ID of the replacement FootageItem or CompItem"),
    itemName: z.string().min(1).optional().describe("Project item name of the replacement FootageItem or CompItem")
  })
  .describe("Project FootageItem or CompItem reference to assign via setAlternateSource (AE 22.0+)");

async function resolveValidatedMogrtPath(params: {
  compRef?: { compId?: number; compName?: string };
  outputPath?: string;
}): Promise<string> {
  if (params.outputPath && params.outputPath.trim().length > 0) {
    return validateAllowedPath(params.outputPath).replace(/\\/g, "/");
  }

  const comp = (await callAE("getComp", { compRef: params.compRef })) as { name: string };
  const safeName = comp.name.replace(/[<>:"/\\|?*]/g, "_");
  const defaultDir = getDefaultRenderDir();
  const defaultTarget = path.join(defaultDir, `${safeName}.mogrt`);
  return validateAllowedPath(defaultTarget).replace(/\\/g, "/");
}

async function resolveCsvContent(csvData: string): Promise<string> {
  // Multiline strings are always inline CSV data, never file paths
  if (csvData.includes("\n") || csvData.includes("\r")) {
    return csvData;
  }

  const trimmed = csvData.trim();
  const looksLikePath =
    path.isAbsolute(trimmed) ||
    /[\\/]/.test(trimmed) ||
    /^\.\.?$/.test(trimmed) ||
    /\.csv$/i.test(trimmed);

  if (looksLikePath) {
    const validatedPath = validateAllowedPath(trimmed);
    if (fs.existsSync(validatedPath)) {
      return fs.promises.readFile(validatedPath, "utf-8");
    }
    return csvData;
  }

  if (trimmed.length > 0 && fs.existsSync(trimmed)) {
    const validatedPath = validateAllowedPath(trimmed);
    return fs.promises.readFile(validatedPath, "utf-8");
  }

  return csvData;
}

export function parseCsvData(
  csvContent: string,
  suffixCol = "id"
): Array<{ suffix: string; texts: Record<string, string>; colors?: Record<string, any> }> {
  const lines = csvContent.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(",").map((h) => h.trim().replace(/^["']|["']$/g, ""));
  const suffixIdx = headers.findIndex((h) => h.toLowerCase() === suffixCol.toLowerCase());

  const rows: Array<{ suffix: string; texts: Record<string, string>; colors?: Record<string, any> }> = [];

  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(",").map((v) => v.trim().replace(/^["']|["']$/g, ""));
    const rowSuffix = suffixIdx !== -1 && values[suffixIdx] ? values[suffixIdx] : `row_${i}`;
    const texts: Record<string, string> = {};
    const colors: Record<string, any> = {};

    headers.forEach((hdr, colIdx) => {
      if (colIdx === suffixIdx) return;
      const val = values[colIdx];
      if (val !== undefined && val !== "") {
        if (/^#[0-9a-f]{3,8}$/i.test(val)) {
          colors[hdr] = val;
        } else {
          texts[hdr] = val;
        }
      }
    });

    rows.push({
      suffix: rowSuffix,
      texts,
      ...(Object.keys(colors).length > 0 ? { colors } : {})
    });
  }

  return rows;
}

export function registerTemplateTools(server: McpServer): void {
  // 1. ae_add_to_essential_graphics
  server.tool(
    "ae_add_to_essential_graphics",
    "Add a layer property (source text, color, slider, position, scale, opacity) or an AVLayer Media Replacement dropzone (AE 18.0+, by omitting path or setting mediaReplacement: true) into the composition's Essential Graphics panel, and optionally set comp.motionGraphicsTemplateName (AE 15.0+).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer containing the property, or AVLayer to expose as a Media Replacement dropzone"),
      path: propertyPathSchema
        .optional()
        .describe("Path to animatable property (e.g. ['Text', 'Source Text'] or 'opacity'). Omit (or set mediaReplacement: true) to add the AVLayer as an Essential Graphics Media Replacement dropzone (AE 18.0+)."),
      mediaReplacement: z
        .boolean()
        .optional()
        .describe("When true (or when path is omitted), adds the target AVLayer as an Essential Graphics Media Replacement dropzone (AE 18.0+)."),
      label: z.string().optional().describe("Display label in Essential Graphics panel (defaults to property name or layer name for media replacement)"),
      templateName: z
        .string()
        .min(1)
        .optional()
        .describe("Optional template name to assign to comp.motionGraphicsTemplateName (AE 15.0+).")
    },
    async (params) => {
      try {
        const hasPath =
          params.path !== undefined &&
          !(typeof params.path === "string" && params.path === "") &&
          !(Array.isArray(params.path) && params.path.length === 0);

        if (params.mediaReplacement === false && !hasPath) {
          throw new Error("Property path is required for ae_add_to_essential_graphics when mediaReplacement is false.");
        }

        const result = await callAE("ae_add_to_essential_graphics", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 1b. ae_list_essential_properties
  server.tool(
    "ae_list_essential_properties",
    "Inspect Essential Properties (ADBE Layer Overrides) on a precomp AVLayer, returning structured index, name, matchName, value, valueType, isModified, canSetAlternateSource, and AE 22.0+ sourceLayerName/sourcePropertyName.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target precomp AVLayer whose Essential Properties should be listed")
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_essential_properties", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 1c. ae_set_essential_property
  server.tool(
    "ae_set_essential_property",
    "Override an Essential Property inside a precomp AVLayer's ADBE Layer Overrides by index or name: set a value, expression, expressionEnabled flag, or alternate footage/comp media source (AE 22.0+ setAlternateSource).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target precomp AVLayer containing Essential Properties"),
      propertyIndex: z
        .number()
        .int()
        .min(1)
        .optional()
        .describe("1-based index of the Essential Property inside ADBE Layer Overrides (provide propertyIndex or propertyName)"),
      propertyName: z
        .string()
        .min(1)
        .optional()
        .describe("Display name or matchName of the Essential Property inside ADBE Layer Overrides (provide propertyIndex or propertyName)"),
      value: z
        .union([z.number(), z.string(), z.boolean(), z.array(z.number())])
        .optional()
        .describe("Static override value to set on the Essential Property (numbers, arrays, hex/RGB colors, booleans, or text strings)"),
      expression: z
        .string()
        .optional()
        .describe("Expression string to assign to the Essential Property (pass empty string '' to clear)"),
      expressionEnabled: z
        .boolean()
        .optional()
        .describe("Optional flag to enable or disable the expression on the Essential Property"),
      alternateSource: alternateSourceSchema.optional()
    },
    async (params) => {
      try {
        if (params.propertyIndex === undefined && !params.propertyName) {
          throw new Error("Must specify either propertyIndex or propertyName for ae_set_essential_property.");
        }
        if (
          params.value === undefined &&
          params.expression === undefined &&
          params.expressionEnabled === undefined &&
          params.alternateSource === undefined
        ) {
          throw new Error("Must specify at least one of value, expression, expressionEnabled, or alternateSource.");
        }
        if (
          params.alternateSource !== undefined &&
          params.alternateSource.itemId === undefined &&
          !params.alternateSource.itemName
        ) {
          throw new Error("alternateSource must specify itemId or itemName.");
        }

        const result = await callAE("ae_set_essential_property", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_export_mogrt
  server.tool(
    "ae_export_mogrt",
    "Export a composition packaged with Essential Graphics controls as a Motion Graphics Template (.mogrt) for Premiere Pro.",
    {
      compRef: compRefSchema.optional(),
      outputPath: z.string().optional().describe("Target .mogrt file path. Defaults to <Videos>/ae-bridge-renders/<compName>.mogrt")
    },
    async (params) => {
      try {
        const targetPath = await resolveValidatedMogrtPath(params);
        const result = await callAE("ae_export_mogrt", {
          compRef: params.compRef,
          outputPath: targetPath
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_replace_text_batch
  server.tool(
    "ae_replace_text_batch",
    "Perform atomic batch text replacement across multiple text layers within a composition in a single operation.",
    {
      compRef: compRefSchema.optional(),
      replacements: z.array(
        z.object({
          layerRef: layerRefSchema.describe("Target text layer"),
          text: z.string().describe("New text content to insert")
        })
      ).min(1).describe("List of text layer replacements")
    },
    async (params) => {
      try {
        const result = await callAE("ae_replace_text_batch", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_generate_versions
  server.tool(
    "ae_generate_versions",
    "Data-driven versioning: duplicate a master composition per row, apply text and color overrides, organize into a 'Versions' folder, and optionally queue all versions for rendering.",
    {
      compRef: compRefSchema.optional(),
      rows: z.array(
        z.object({
          suffix: z.string().describe("Suffix identifier for generated comp (e.g. 'clientA', 'es_ES')"),
          texts: z.record(z.string()).describe("Map of layer names to replacement text strings"),
          colors: z.record(colorSchema).optional().describe("Map of layer names to replacement color overrides")
        })
      ).min(1).describe("Data rows to generate versions for"),
      render: z.object({
        preset: z.enum(RENDER_PRESETS).describe("Render preset to queue versions for export")
      }).optional().describe("Optional rendering configuration to queue all versions")
    },
    async (params) => {
      try {
        const result = (await callAE("ae_generate_versions", {
          compRef: params.compRef,
          rows: params.rows
        })) as {
          folder: string;
          folderId: number;
          totalGenerated: number;
          versions: Array<{ compId: number; compName: string; suffix: string }>;
        };

        let renderSummary: unknown = null;

        if (params.render && params.render.preset && result.versions && result.versions.length) {
          const renderDir = getDefaultRenderDir();
          const queuedItems = [];
          for (const v of result.versions) {
            const outPath = validateAllowedPath(
              path.join(renderDir, `${v.compName}_${params.render.preset}.mov`)
            ).replace(/\\/g, "/");
            const rRes = await callAE("ae_render", {
              compRef: { compId: v.compId },
              preset: params.render.preset,
              outputPath: outPath,
              mode: "ame",
              workAreaOnly: true
            });
            queuedItems.push(rRes);
          }
          renderSummary = {
            totalQueued: queuedItems.length,
            preset: params.render.preset,
            items: queuedItems
          };
        }

        return toolSuccess({
          ...result,
          ...(renderSummary ? { renders: renderSummary } : {})
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_render_mogrt
  server.tool(
    "ae_render_mogrt",
    "Package and export a composition containing Essential Graphics controls into a Motion Graphics Template (.mogrt) file for Premiere Pro (backwards-compatible alias of ae_export_mogrt).",
    {
      compRef: compRefSchema.optional(),
      outputPath: z.string().optional().describe("Destination .mogrt file path. Defaults to <Videos>/ae-bridge-renders/<compName>.mogrt")
    },
    async (params) => {
      try {
        const targetPath = await resolveValidatedMogrtPath(params);
        const result = await callAE("ae_export_mogrt", {
          compRef: params.compRef,
          outputPath: targetPath
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_batch_csv_replace
  server.tool(
    "ae_batch_csv_replace",
    "Data-driven video generation: parse a CSV table (string or file path), duplicate a master composition per row with text and color overrides, and optionally queue all variants for rendering.",
    {
      compRef: compRefSchema.optional(),
      csvData: z.string().describe("Raw CSV content or local .csv file path containing data columns"),
      suffixColumn: z.string().optional().default("id").describe("Column name to use for comp name suffixing (default 'id')"),
      render: z.object({
        preset: z.enum(RENDER_PRESETS).describe("Render preset to queue versions for export")
      }).optional().describe("Optional rendering configuration to queue all versions")
    },
    async (params) => {
      try {
        const content = await resolveCsvContent(params.csvData);

        const rows = parseCsvData(content, params.suffixColumn || "id");
        if (rows.length === 0) {
          throw new Error("No data rows found in CSV data.");
        }

        if (params.render && params.render.preset) {
          // Validate render output directory before mutating AE project
          validateAllowedPath(getDefaultRenderDir());
        }

        const result = (await callAE("ae_generate_versions", {
          compRef: params.compRef,
          rows
        })) as {
          folder: string;
          folderId: number;
          totalGenerated: number;
          versions: Array<{ compId: number; compName: string; suffix: string }>;
        };

        let renderSummary: unknown = null;
        if (params.render && params.render.preset && result.versions && result.versions.length) {
          const renderDir = getDefaultRenderDir();
          const queuedItems = [];
          for (const v of result.versions) {
            const outPath = validateAllowedPath(
              path.join(renderDir, `${v.compName}_${params.render.preset}.mov`)
            ).replace(/\\/g, "/");
            const rRes = await callAE("ae_render", {
              compRef: { compId: v.compId },
              preset: params.render.preset,
              outputPath: outPath,
              mode: "ame",
              workAreaOnly: true
            });
            queuedItems.push(rRes);
          }
          renderSummary = {
            totalQueued: queuedItems.length,
            preset: params.render.preset,
            items: queuedItems
          };
        }

        return toolSuccess({
          csvRowsProcessed: rows.length,
          ...result,
          ...(renderSummary ? { renders: renderSummary } : {})
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
