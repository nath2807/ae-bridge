import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { toolSuccess, toolError } from "./schemas.js";
import { validateAllowedPath } from "../utils/toolSafety.js";

export function registerFootageTools(server: McpServer): void {
  // 1. ae_import_files
  server.tool(
    "ae_import_files",
    "Import one or more media files (video, audio, image, image sequence) into the After Effects project.",
    {
      paths: z.array(z.string()).min(1).describe("Array of absolute file paths to import"),
      folderName: z.string().optional().describe("Optional project folder name to organize imported files into (created if missing)"),
      asSequence: z.boolean().optional().default(false).describe("Whether to import files as a numbered image sequence"),
      importAs: z
        .enum(["footage", "comp", "compCroppedLayers"])
        .optional()
        .describe("Optional ImportAsType override for multi-layer PSD/AI files ('footage', 'comp', or 'compCroppedLayers')")
    },
    async (params) => {
      try {
        const result = await callAE("ae_import_files", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_import_folder
  server.tool(
    "ae_import_folder",
    "Import all supported media files from a local directory into a dedicated After Effects project bin folder.",
    {
      folderPath: z.string().describe("Absolute path to the local directory to import"),
      extensions: z.array(z.string()).optional().default(["mp4", "mov", "png", "jpg", "wav", "mp3", "psd", "ai"]).describe("File extension filters (default: video, audio, graphics)"),
      recursive: z.boolean().optional().default(false).describe("Whether to recursively scan nested subdirectories")
    },
    async (params) => {
      try {
        const result = await callAE("ae_import_folder", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_list_footage
  server.tool(
    "ae_list_footage",
    "List all footage, media assets, and solids currently in the After Effects project with resolution, duration, and file paths.",
    {
      filter: z.string().optional().describe("Optional case-insensitive search filter for footage name or file path")
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_footage", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_interpret_footage
  server.tool(
    "ae_interpret_footage",
    "Modify footage interpretation settings including frame rate conforming, alpha mode, and looping.",
    {
      itemId: z.number().int().describe("Project item ID of the footage item to interpret"),
      conformFrameRate: z.number().positive().optional().describe("Conform footage playback frame rate in fps (e.g. 24, 29.97, 60)"),
      alphaMode: z.enum(["straight", "premultiplied", "ignore"]).optional().describe("Alpha channel interpretation"),
      loop: z.number().int().min(1).optional().describe("Number of times to loop playback")
    },
    async (params) => {
      try {
        const result = await callAE("ae_interpret_footage", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_replace_footage
  server.tool(
    "ae_replace_footage",
    "Replace a footage item's source file (or numbered image sequence when sequence=true) with a new path while preserving all timeline uses and layer edits. Enforces AE_BRIDGE_ALLOWED_DIRS when configured.",
    {
      itemId: z.number().int().describe("Project item ID of the footage to replace"),
      newPath: z.string().min(1).describe("Path to the replacement file (or first frame of an image sequence when sequence=true)"),
      sequence: z
        .boolean()
        .optional()
        .default(false)
        .describe("When true, replaces footage with an image sequence via replaceWithSequence()"),
      forceAlphabetical: z
        .boolean()
        .optional()
        .default(false)
        .describe("When true with sequence=true, forces alphabetical frame ordering")
    },
    async (params) => {
      try {
        const validatedPath = validateAllowedPath(params.newPath).replace(/\\/g, "/");
        const result = await callAE("ae_replace_footage", {
          itemId: params.itemId,
          newPath: validatedPath,
          sequence: params.sequence,
          forceAlphabetical: params.forceAlphabetical
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_set_proxy
  server.tool(
    "ae_set_proxy",
    "Attach, toggle, or clear a proxy on an AVItem (FootageItem or CompItem) using setProxy, setProxyWithSequence, useProxy, or setProxyToNone. Validates proxyPath against AE_BRIDGE_ALLOWED_DIRS.",
    {
      action: z
        .enum(["set", "toggle", "clear"])
        .describe("Proxy action: 'set' attaches a proxy file/sequence, 'toggle' sets useProxy on an attached proxy, 'clear' removes the proxy"),
      itemId: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Project item ID of the AVItem (footage or comp)"),
      itemName: z
        .string()
        .min(1)
        .optional()
        .describe("Project item name of the AVItem when itemId is omitted"),
      proxyPath: z
        .string()
        .min(1)
        .optional()
        .describe("Path to proxy media file or first frame of sequence (required for action='set'; validated against AE_BRIDGE_ALLOWED_DIRS)"),
      sequence: z
        .boolean()
        .optional()
        .default(false)
        .describe("When true with action='set', attaches proxy as an image sequence via setProxyWithSequence()"),
      forceAlphabetical: z
        .boolean()
        .optional()
        .default(false)
        .describe("When true with sequence=true, forces alphabetical sequence ordering"),
      useProxy: z
        .boolean()
        .optional()
        .describe("Enable or disable proxy usage (required for action='toggle'; optional override after action='set')")
    },
    async (params) => {
      try {
        if (params.itemId === undefined && !params.itemName) {
          throw new Error("itemId or itemName is required for ae_set_proxy.");
        }

        let validatedProxyPath: string | undefined;
        if (params.action === "set") {
          if (!params.proxyPath) {
            throw new Error("proxyPath is required when action is 'set'.");
          }
          validatedProxyPath = validateAllowedPath(params.proxyPath).replace(/\\/g, "/");
        } else if (params.action === "toggle") {
          if (typeof params.useProxy !== "boolean") {
            throw new Error("useProxy (boolean) is required when action is 'toggle'.");
          }
        }

        const result = await callAE("ae_set_proxy", {
          action: params.action,
          ...(params.itemId !== undefined ? { itemId: params.itemId } : {}),
          ...(params.itemName !== undefined ? { itemName: params.itemName } : {}),
          ...(validatedProxyPath !== undefined ? { proxyPath: validatedProxyPath } : {}),
          sequence: params.sequence,
          forceAlphabetical: params.forceAlphabetical,
          ...(params.useProxy !== undefined ? { useProxy: params.useProxy } : {})
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_create_comp_from_footage
  server.tool(
    "ae_create_comp_from_footage",
    "Create a new composition from one or multiple footage items, optionally sequencing them sequentially.",
    {
      itemIds: z.array(z.number().int()).min(1).describe("Array of project footage item IDs to add to the new comp"),
      name: z.string().optional().describe("Composition name (defaults to first footage item name + ' Comp')"),
      sequence: z.boolean().optional().default(false).describe("Whether to sequence layers back-to-back in timeline order"),
      useFootageSettings: z.boolean().optional().default(true).describe("Whether to inherit composition dimensions and framerate from the lead footage")
    },
    async (params) => {
      try {
        const result = await callAE("ae_create_comp_from_footage", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. ae_import_layered
  server.tool(
    "ae_import_layered",
    "Import a multi-layer Photoshop (.psd) or Illustrator (.ai) file as an editable After Effects composition (retaining individual layer bounds via COMP_CROPPED_LAYERS or document bounds via COMP).",
    {
      filePath: z.string().min(1).describe("Absolute path to the .psd or .ai file"),
      importAs: z
        .enum(["compCroppedLayers", "comp"])
        .optional()
        .default("compCroppedLayers")
        .describe("Import mode: 'compCroppedLayers' (Retain Layer Sizes, recommended for animation/parallax) or 'comp' (Document Size)"),
      compName: z.string().optional().describe("Optional custom name for the imported composition"),
      folderName: z.string().optional().describe("Optional project bin folder name"),
      openComp: z.boolean().optional().default(true).describe("Open the imported composition in the viewer (default true)")
    },
    async (params) => {
      try {
        const validated = validateAllowedPath(params.filePath).replace(/\\/g, "/");
        const result = await callAE("ae_import_layered", {
          filePath: validated,
          importAs: params.importAs,
          compName: params.compName,
          folderName: params.folderName,
          openComp: params.openComp
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
