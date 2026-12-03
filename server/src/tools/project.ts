import fs from "fs";
import os from "os";
import path from "path";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { compRefSchema, toolSuccess, toolError } from "./schemas.js";
import {
  formatUnsupportedVersionError,
  requireDestructiveConfirm,
  validateAllowedPath
} from "../utils/toolSafety.js";

export function getDefaultProjectsDir(): string {
  const dir = path.join(os.homedir(), "Documents", "ae-bridge-projects").replace(/\\/g, "/");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function registerProjectTools(server: McpServer): void {
  // 1. ae_save_project
  server.tool(
    "ae_save_project",
    "Save the current After Effects project to disk (or Save As if path is specified or project is untitled). Defaults to Documents/ae-bridge-projects/<name>.aep.",
    {
      path: z.string().optional().describe("Destination file path (.aep). If omitted and project is untitled, defaults to Documents/ae-bridge-projects/<name>.aep")
    },
    async (params) => {
      try {
        let savePath = params.path;
        if (!savePath) {
          const status = (await callAE("ae_project_status", {})) as { path: string | null; name: string };
          if (!status.path) {
            const projectsDir = getDefaultProjectsDir();
            const cleanName = (status.name && status.name !== "Untitled")
              ? status.name.replace(/\.aep$/i, "")
              : `Project_${Date.now()}`;
            savePath = path.join(projectsDir, `${cleanName}.aep`).replace(/\\/g, "/");
          }
        }
        const result = await callAE("ae_save_project", { path: savePath });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_open_project
  server.tool(
    "ae_open_project",
    "Open an existing After Effects project file (.aep) from disk. Warns if the current project has unsaved modifications unless force=true.",
    {
      path: z.string().describe("File path of the .aep project file to open"),
      force: z.boolean().optional().default(false).describe("Set true to discard unsaved changes in current project")
    },
    async (params) => {
      try {
        const cleanP = path.resolve(params.path).replace(/\\/g, "/");
        const result = await callAE("ae_open_project", { path: cleanP, force: params.force });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_new_project
  server.tool(
    "ae_new_project",
    "Create a new blank After Effects project. Warns if the current project has unsaved changes unless force=true.",
    {
      force: z.boolean().optional().default(false).describe("Set true to discard unsaved changes in current project")
    },
    async (params) => {
      try {
        const result = await callAE("ae_new_project", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_project_status
  server.tool(
    "ae_project_status",
    "Inspect the current project state: saved file path, dirty flag (unsaved changes), counts of comps, footage, and folders, After Effects version, and available 3D renderers.",
    {},
    async () => {
      try {
        const result = await callAE("ae_project_status", {});
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_organize_project
  server.tool(
    "ae_organize_project",
    "Organize project items into clean standard folders: 'Comps', 'Precomps', 'Footage', 'Audio', 'Images', and 'Solids'.",
    {},
    async () => {
      try {
        const result = await callAE("ae_organize_project", {});
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_reduce_project
  server.tool(
    "ae_reduce_project",
    "Reduce the project to only the specified compositions, deleting all unreferenced assets, unused comps, and unused footage.",
    {
      keepComps: z.array(compRefSchema).min(1).describe("List of composition references to preserve")
    },
    async (params) => {
      try {
        const result = await callAE("ae_reduce_project", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_reload_tools
  server.tool(
    "ae_reload_tools",
    "Re-evaluate and hot-reload all ExtendScript helper libraries and tool script files in the active CEP panel without restarting After Effects.",
    {},
    async () => {
      try {
        const result = await callAE("ae_reload_tools", {});
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. ae_checkpoint
  server.tool(
    "ae_checkpoint",
    "Create a timestamped project backup copy in <project>_checkpoints/<timestamp>_<label>.aep before making destructive changes. The active project remains the original file.",
    {
      label: z.string().describe("Descriptive label for this milestone (e.g. 'before_reframe', 'pre_color_grade', 'v1_client')")
    },
    async (params) => {
      try {
        const defaultProjectsDir = getDefaultProjectsDir();
        const fallbackPath = path.join(defaultProjectsDir, `Project_${Date.now()}.aep`).replace(/\\/g, "/");
        const result = await callAE("ae_checkpoint", {
          label: params.label,
          defaultPath: fallbackPath
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. ae_list_checkpoints
  server.tool(
    "ae_list_checkpoints",
    "List all available project checkpoint backups in the project's checkpoints directory sorted newest first.",
    {},
    async () => {
      try {
        const result = await callAE("ae_list_checkpoints", {});
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 10. ae_restore_checkpoint
  server.tool(
    "ae_restore_checkpoint",
    "Open and restore a previously saved project checkpoint file (.aep). Warns if the current project has unsaved modifications unless force=true.",
    {
      file: z.string().describe("Checkpoint file name (e.g. '20261123_212000_v1.aep') or full path"),
      force: z.boolean().optional().default(false).describe("Set true to discard unsaved changes in current project")
    },
    async (params) => {
      try {
        const result = await callAE("ae_restore_checkpoint", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 11. ae_cleanup_project
  server.tool(
    "ae_cleanup_project",
    "Clean up the project by removing unused footage (app.project.removeUnusedFootage) and/or consolidating duplicate footage items (app.project.consolidateFootage). Destructive actions ('removeUnused' or 'all') require confirm=true.",
    {
      action: z
        .enum(["removeUnused", "consolidate", "all"])
        .describe("Cleanup operation: 'removeUnused' removes unused footage, 'consolidate' merges duplicate footage, 'all' performs both"),
      confirm: z
        .boolean()
        .optional()
        .describe("Required (confirm=true) when action is 'removeUnused' or 'all' because unused footage items are deleted from the project")
    },
    async (params) => {
      try {
        if (params.action === "removeUnused" || params.action === "all") {
          requireDestructiveConfirm(
            params.confirm,
            "ae_cleanup_project",
            `action '${params.action}' removes unused footage from the project`
          );
        }
        const result = await callAE("ae_cleanup_project", {
          action: params.action
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 12. ae_get_project_color_settings
  server.tool(
    "ae_get_project_color_settings",
    "Read project color depth (bitsPerChannel: 8, 16, or 32), working color space, linear blending/gamma flags, and available color profiles from app.project.listColorProfiles().",
    {
      includeProfiles: z
        .boolean()
        .optional()
        .default(true)
        .describe("Whether to include the available working space color profiles list (default: true)"),
      profileFilter: z
        .string()
        .optional()
        .describe("Optional case-insensitive substring filter applied to returned colorProfiles")
    },
    async (params) => {
      try {
        const result = await callAE("ae_get_project_color_settings", {
          includeProfiles: params.includeProfiles,
          profileFilter: params.profileFilter
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 13. ae_set_project_color_settings
  server.tool(
    "ae_set_project_color_settings",
    "Update project color settings including color depth (bitsPerChannel: 8, 16, or 32), workingSpace color profile (or '' for None), workingGamma, linearizeWorkingSpace, and linearBlending.",
    {
      bitsPerChannel: z
        .union([z.literal(8), z.literal(16), z.literal(32)])
        .optional()
        .describe("Project color depth in bits per channel: 8, 16, or 32"),
      workingSpace: z
        .string()
        .optional()
        .describe("Working color space profile name from app.project.listColorProfiles(), or empty string '' for None"),
      linearizeWorkingSpace: z
        .boolean()
        .optional()
        .describe("Enable or disable Linearize Working Space"),
      linearBlending: z
        .boolean()
        .optional()
        .describe("Enable or disable Blend Colors Using 1.0 Gamma"),
      workingGamma: z
        .union([z.literal(2.2), z.literal(2.4)])
        .optional()
        .describe("Working gamma value (2.2 or 2.4)")
    },
    async (params) => {
      try {
        if (
          params.bitsPerChannel === undefined &&
          params.workingSpace === undefined &&
          params.linearizeWorkingSpace === undefined &&
          params.linearBlending === undefined &&
          params.workingGamma === undefined
        ) {
          throw new Error(
            "At least one color setting must be provided: bitsPerChannel, workingSpace, linearizeWorkingSpace, linearBlending, or workingGamma."
          );
        }
        const result = await callAE("ae_set_project_color_settings", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 14. ae_audit_missing_assets
  server.tool(
    "ae_audit_missing_assets",
    "Audit the project for missing footage items (AVItem.footageMissing & FileSource.missingFootagePath) and missing/substituted fonts (app.fonts.missingOrSubstitutedFonts, gated by AE 24.0+ feature detection).",
    {
      includeUsedIn: z
        .boolean()
        .optional()
        .default(true)
        .describe("Include the list of compositions referencing each missing footage item (default: true)")
    },
    async (params) => {
      try {
        const result = (await callAE("ae_audit_missing_assets", {
          includeUsedIn: params.includeUsedIn
        })) as Record<string, unknown> | null;

        if (
          result &&
          typeof result === "object" &&
          result.fontsCheckSupported === false &&
          !result.reason
        ) {
          result.reason = formatUnsupportedVersionError(
            "app.fonts.missingOrSubstitutedFonts",
            String(result.aeVersion ?? "unknown"),
            "24.0"
          );
        }

        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 15. ae_manage_project_item
  server.tool(
    "ae_manage_project_item",
    "Manage project panel items and bins: create folders (addFolder), move items between folders (parentFolder), rename items, or set item label colors (0-16).",
    {
      action: z
        .enum(["createFolder", "move", "rename", "setLabel"])
        .describe("Operation to perform: 'createFolder', 'move', 'rename', or 'setLabel'"),
      itemId: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Project item ID to modify (for 'move', 'rename', 'setLabel')"),
      itemName: z
        .string()
        .min(1)
        .optional()
        .describe("Project item name to modify when itemId is omitted (for 'move', 'rename', 'setLabel')"),
      name: z
        .string()
        .min(1)
        .optional()
        .describe("New folder name (for 'createFolder') or new item name (for 'rename')"),
      parentFolderId: z
        .number()
        .int()
        .positive()
        .optional()
        .describe("Destination or parent folder item ID (for 'move', or optional parent for 'createFolder')"),
      parentFolderName: z
        .string()
        .min(1)
        .optional()
        .describe("Destination or parent folder name (for 'move', or optional parent for 'createFolder')"),
      toRoot: z
        .boolean()
        .optional()
        .default(false)
        .describe("Move item to the project root folder (for 'move')"),
      createParentIfMissing: z
        .boolean()
        .optional()
        .default(false)
        .describe("Create parentFolderName automatically if it does not exist"),
      label: z
        .number()
        .int()
        .min(0)
        .max(16)
        .optional()
        .describe("After Effects label color index from 0 (None) to 16 (required for 'setLabel', optional for 'createFolder')")
    },
    async (params) => {
      try {
        if (params.action === "createFolder") {
          if (!params.name) {
            throw new Error("name is required when action is 'createFolder'.");
          }
        } else {
          if (params.itemId === undefined && !params.itemName) {
            throw new Error(`itemId or itemName is required when action is '${params.action}'.`);
          }
          if (params.action === "rename" && !params.name) {
            throw new Error("name is required when action is 'rename'.");
          }
          if (params.action === "setLabel" && params.label === undefined) {
            throw new Error("label (0..16) is required when action is 'setLabel'.");
          }
          if (
            params.action === "move" &&
            !params.toRoot &&
            params.parentFolderId === undefined &&
            !params.parentFolderName
          ) {
            throw new Error(
              "Destination folder is required when action is 'move' (specify parentFolderId, parentFolderName, or toRoot=true)."
            );
          }
        }

        const result = await callAE("ae_manage_project_item", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 16. ae_close_project
  server.tool(
    "ae_close_project",
    "Close the active After Effects project using CloseOptions (save, dontSave, or prompt). Using saveMode='dontSave' is destructive and requires confirm=true.",
    {
      saveMode: z
        .enum(["save", "dontSave", "prompt"])
        .describe("Close behavior: 'save' (SAVE_CHANGES), 'dontSave' (DO_NOT_SAVE_CHANGES, requires confirm=true), or 'prompt' (PROMPT_TO_SAVE_CHANGES)"),
      savePath: z
        .string()
        .min(1)
        .optional()
        .describe("Optional .aep destination path to save an untitled project before closing when saveMode='save' (validated against AE_BRIDGE_ALLOWED_DIRS)"),
      confirm: z
        .boolean()
        .optional()
        .describe("Required (confirm=true) when saveMode is 'dontSave' because unsaved project changes will be discarded")
    },
    async (params) => {
      try {
        if (params.saveMode === "dontSave") {
          requireDestructiveConfirm(
            params.confirm,
            "ae_close_project",
            "close project without saving changes (DO_NOT_SAVE_CHANGES)"
          );
        }

        let validatedSavePath: string | undefined;
        if (params.savePath !== undefined) {
          validatedSavePath = validateAllowedPath(params.savePath).replace(/\\/g, "/");
        }

        const result = await callAE("ae_close_project", {
          saveMode: params.saveMode,
          ...(validatedSavePath !== undefined ? { savePath: validatedSavePath } : {})
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
