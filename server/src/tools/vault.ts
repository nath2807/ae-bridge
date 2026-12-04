import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { getAeBridgeHome } from "../utils/paths.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { compRefSchema, layerRefSchema, toolSuccess, toolError } from "./schemas.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface StudioPresetEffectSpec {
  effect: string;
  properties?: Record<string, unknown>;
  scaleProperties?: string[];
}

export interface StudioPresetEntry {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  ffxFile?: string;
  layerSettings?: {
    opacity?: number;
    blendingMode?: string;
  };
  effects: StudioPresetEffectSpec[];
}

export interface ReusableComponentSpec {
  id: string;
  name: string;
  description: string;
  tags: string[];
  parameters?: Record<string, string>;
  savedAt?: string;
  sceneGraph: {
    version?: string;
    comp?: Record<string, unknown>;
    layers: Array<Record<string, unknown>>;
  };
}

export function getRepoPresetsDir(): string {
  const candidates = [
    path.resolve(__dirname, "../../../presets"),
    path.resolve(__dirname, "../../presets"),
    path.resolve(process.cwd(), "presets")
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) return dir;
  }
  return candidates[0];
}

export function getUserPresetsDir(): string {
  const dir = path.join(getAeBridgeHome(), "presets");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function getUserComponentsDir(): string {
  const dir = path.join(getAeBridgeHome(), "components");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function sanitizeVaultId(raw: string): string {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned || cleaned.length > 80) {
    throw new Error(
      `Invalid vault identifier '${raw}'. Use letters, digits, underscores, or hyphens (1-80 characters).`
    );
  }
  return cleaned;
}

export function loadStudioPresetCatalog(): StudioPresetEntry[] {
  const catalogPath = path.join(getRepoPresetsDir(), "catalog.json");
  if (!fs.existsSync(catalogPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(catalogPath, "utf-8")) as {
      presets?: StudioPresetEntry[];
    };
    return Array.isArray(raw.presets) ? raw.presets : [];
  } catch {
    return [];
  }
}

export function discoverFfxPresets(extraDirs: string[] = []): Array<{
  id: string;
  fileName: string;
  path: string;
  source: "builtin" | "user" | "custom";
}> {
  const sources: Array<{ dir: string; source: "builtin" | "user" | "custom" }> = [
    { dir: getRepoPresetsDir(), source: "builtin" },
    { dir: getUserPresetsDir(), source: "user" },
    ...extraDirs.map((d) => ({ dir: d, source: "custom" as const }))
  ];

  const seen = new Set<string>();
  const results: Array<{
    id: string;
    fileName: string;
    path: string;
    source: "builtin" | "user" | "custom";
  }> = [];

  for (const { dir, source } of sources) {
    if (!fs.existsSync(dir)) continue;
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      continue;
    }
    for (const fileName of entries) {
      if (!/\.ffx$/i.test(fileName)) continue;
      const fullPath = path.join(dir, fileName).replace(/\\/g, "/");
      if (seen.has(fullPath)) continue;
      seen.add(fullPath);
      results.push({
        id: path.basename(fileName, path.extname(fileName)),
        fileName,
        path: fullPath,
        source
      });
    }
  }
  return results;
}

export function loadAllComponents(): Array<
  ReusableComponentSpec & { source: "builtin" | "user"; filePath: string }
> {
  const builtInDir = path.join(getRepoPresetsDir(), "components");
  const userDir = getUserComponentsDir();
  const byId = new Map<
    string,
    ReusableComponentSpec & { source: "builtin" | "user"; filePath: string }
  >();

  const scan = (dir: string, source: "builtin" | "user") => {
    if (!fs.existsSync(dir)) return;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith(".json")) continue;
      const filePath = path.join(dir, file);
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf-8")) as ReusableComponentSpec;
        if (!parsed || !parsed.sceneGraph || !Array.isArray(parsed.sceneGraph.layers)) continue;
        const id = parsed.id || path.basename(file, ".json");
        byId.set(id.toLowerCase(), {
          ...parsed,
          id,
          name: parsed.name || id,
          description: parsed.description || "",
          tags: Array.isArray(parsed.tags) ? parsed.tags : [],
          source,
          filePath: filePath.replace(/\\/g, "/")
        });
      } catch {
        // Ignore malformed user files gracefully
      }
    }
  };

  // Built-in first, then user overrides on duplicate IDs
  scan(builtInDir, "builtin");
  scan(userDir, "user");

  return Array.from(byId.values()).sort((a, b) => a.id.localeCompare(b.id));
}

export function applyTemplateOverrides<T>(
  input: T,
  defaults: Record<string, string> = {},
  overrides: Record<string, string> = {}
): T {
  const merged = new Map<string, string>();
  for (const [k, v] of Object.entries(defaults)) {
    merged.set(k.toUpperCase(), String(v));
  }
  for (const [k, v] of Object.entries(overrides)) {
    merged.set(k.toUpperCase(), String(v));
  }

  const walk = (node: unknown): unknown => {
    if (typeof node === "string") {
      return node.replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (match, token: string) => {
        const val = merged.get(token.toUpperCase());
        return val !== undefined ? val : match;
      });
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };

  return walk(input) as T;
}

export function registerVaultTools(server: McpServer): void {
  // 1. ae_list_presets
  server.tool(
    "ae_list_presets",
    "List curated built-in studio effect presets (Glassmorphism, Neon Tube Glow, Kodak 2383 Film, VHS CRT, Liquid Chrome, Editorial Polish) plus any discovered .ffx presets in ~/.ae-bridge/presets or a custom directory.",
    {
      category: z
        .string()
        .optional()
        .describe("Optional preset category filter ('ui', 'stylize', 'color', 'retro', 'metallic', 'finishing')"),
      search: z.string().optional().describe("Optional case-insensitive keyword filter"),
      extraDir: z
        .string()
        .optional()
        .describe("Optional additional directory path to scan for .ffx preset files")
    },
    async (params) => {
      try {
        const extraDirs: string[] = [];
        if (params.extraDir) {
          extraDirs.push(validateAllowedPath(params.extraDir));
        }

        const query = params.search ? params.search.trim().toLowerCase() : "";
        const cat = params.category ? params.category.trim().toLowerCase() : "";

        const studioPresets = loadStudioPresetCatalog().filter((p) => {
          if (cat && p.category.toLowerCase() !== cat) return false;
          if (query) {
            const hay = `${p.id} ${p.name} ${p.description} ${p.tags.join(" ")}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        });

        const ffxPresets = discoverFfxPresets(extraDirs).filter((f) => {
          if (!query) return true;
          return `${f.id} ${f.fileName}`.toLowerCase().includes(query);
        });

        return toolSuccess({
          studioPresetCount: studioPresets.length,
          ffxPresetCount: ffxPresets.length,
          userPresetsDir: getUserPresetsDir().replace(/\\/g, "/"),
          studioPresets: studioPresets.map((p) => ({
            id: p.id,
            name: p.name,
            category: p.category,
            description: p.description,
            tags: p.tags,
            effectCount: p.effects.length
          })),
          ffxPresets
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_apply_studio_preset
  server.tool(
    "ae_apply_studio_preset",
    "Apply a curated studio preset from the AE Bridge Preset Vault (or a matching .ffx file from ~/.ae-bridge/presets) onto a layer with optional intensity scaling.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to receive the studio preset"),
      preset: z
        .string()
        .min(1)
        .describe(
          "Studio preset ID ('glassmorphismCard', 'neonTubeGlow', 'kodak2383Film', 'vhsCrtRetro', 'liquidChromeText', 'editorialCleanPolish') or .ffx preset ID"
        ),
      intensity: z
        .number()
        .min(0.1)
        .max(2.5)
        .optional()
        .default(1.0)
        .describe("Effect intensity multiplier (default 1.0)")
    },
    async (params) => {
      try {
        const key = params.preset.trim().toLowerCase();
        const intensity = params.intensity ?? 1.0;

        // 1. Prefer user/built-in .ffx override if an exact .ffx file exists
        const ffxMatch = discoverFfxPresets().find(
          (f) => f.id.toLowerCase() === key || f.fileName.toLowerCase() === key
        );
        if (ffxMatch) {
          const applied = await callAE("ae_apply_preset", {
            compRef: params.compRef,
            layerRef: params.layerRef,
            presetPath: ffxMatch.path
          });
          return toolSuccess({
            mode: "ffx",
            preset: ffxMatch.id,
            presetPath: ffxMatch.path,
            result: applied
          });
        }

        // 2. Otherwise resolve from curated catalog
        const catalog = loadStudioPresetCatalog();
        const entry = catalog.find(
          (p) => p.id.toLowerCase() === key || p.name.toLowerCase() === key
        );
        if (!entry) {
          const available = catalog.map((p) => p.id).join(", ");
          throw new Error(
            `Unknown studio preset '${params.preset}'. Available studio presets: ${available}`
          );
        }

        const appliedEffects: Array<{ effect: string; result: unknown }> = [];
        for (const fx of entry.effects) {
          const props: Record<string, unknown> = {};
          const scaleSet = new Set(fx.scaleProperties ?? []);
          if (fx.properties) {
            for (const [propName, propVal] of Object.entries(fx.properties)) {
              if (typeof propVal === "number" && scaleSet.has(propName)) {
                props[propName] = Math.round(propVal * intensity * 1000) / 1000;
              } else {
                props[propName] = propVal;
              }
            }
          }

          const res = await callAE("ae_add_effect", {
            compRef: params.compRef,
            layerRef: params.layerRef,
            effect: fx.effect,
            properties: Object.keys(props).length > 0 ? props : undefined
          });
          appliedEffects.push({ effect: fx.effect, result: res });
        }

        let layerUpdateResult: unknown = null;
        if (entry.layerSettings && (entry.layerSettings.opacity !== undefined || entry.layerSettings.blendingMode)) {
          layerUpdateResult = await callAE("ae_update_layer", {
            compRef: params.compRef,
            layerRef: params.layerRef,
            opacity: entry.layerSettings.opacity,
            blendingMode: entry.layerSettings.blendingMode
          });
        }

        return toolSuccess({
          mode: "nativeStack",
          preset: entry.id,
          name: entry.name,
          intensity,
          effectsApplied: appliedEffects.length,
          effects: appliedEffects,
          layerUpdate: layerUpdateResult
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_list_components
  server.tool(
    "ae_list_components",
    "List reusable motion graphics components available in the built-in AE Bridge library (hudCallout, cinematicTitleLockup, animatedStatCounter, glassCardOverlay) and user-saved components in ~/.ae-bridge/components.",
    {
      search: z.string().optional().describe("Optional case-insensitive filter across ID, name, description, or tags"),
      source: z.enum(["all", "builtin", "user"]).optional().default("all").describe("Filter by component source")
    },
    async (params) => {
      try {
        const query = params.search ? params.search.trim().toLowerCase() : "";
        const filterSource = params.source ?? "all";
        const components = loadAllComponents().filter((c) => {
          if (filterSource !== "all" && c.source !== filterSource) return false;
          if (query) {
            const hay = `${c.id} ${c.name} ${c.description} ${c.tags.join(" ")}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        });

        return toolSuccess({
          count: components.length,
          userComponentsDir: getUserComponentsDir().replace(/\\/g, "/"),
          components: components.map((c) => ({
            id: c.id,
            name: c.name,
            description: c.description,
            tags: c.tags,
            source: c.source,
            parameters: c.parameters ?? {},
            layerCount: c.sceneGraph.layers.length
          }))
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_save_component
  server.tool(
    "ae_save_component",
    "Export an After Effects composition into a reusable, parameterized component JSON file stored in ~/.ae-bridge/components for one-click reuse across future projects.",
    {
      compRef: compRefSchema.optional(),
      name: z.string().min(1).describe("Component identifier / slug (e.g. 'brandLowerThird', 'clientOpener')"),
      title: z.string().optional().describe("Human-readable component display title"),
      description: z.string().optional().default("").describe("Short description of the component"),
      tags: z.array(z.string()).optional().default([]).describe("Search tags for the component library"),
      parameters: z
        .record(z.string())
        .optional()
        .describe("Optional default placeholder values (e.g. { TITLE: 'Hello' })")
    },
    async (params) => {
      try {
        const safeId = sanitizeVaultId(params.name);
        const exported = (await callAE("ae_export_scene_graph", {
          compRef: params.compRef
        })) as any;

        const layers = Array.isArray(exported?.layers) ? exported.layers : [];
        const record: ReusableComponentSpec = {
          id: safeId,
          name: params.title?.trim() || params.name.trim(),
          description: params.description ?? "",
          tags: params.tags ?? [],
          parameters: params.parameters ?? {},
          savedAt: new Date().toISOString(),
          sceneGraph: {
            version: exported?.version ?? "2.0",
            comp: exported?.comp ?? { name: safeId, width: 1920, height: 1080, duration: 6, frameRate: 30 },
            layers
          }
        };

        const outPath = path.join(getUserComponentsDir(), `${safeId}.json`);
        fs.writeFileSync(outPath, JSON.stringify(record, null, 2), "utf-8");

        return toolSuccess({
          saved: true,
          id: safeId,
          name: record.name,
          layerCount: layers.length,
          path: outPath.replace(/\\/g, "/")
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_insert_component
  server.tool(
    "ae_insert_component",
    "Instantiate a built-in or user-saved reusable motion graphics component into After Effects with customizable {{TOKEN}} text/parameter overrides.",
    {
      name: z
        .string()
        .min(1)
        .describe("Component ID ('hudCallout', 'cinematicTitleLockup', 'animatedStatCounter', 'glassCardOverlay', or a user-saved component ID)"),
      compName: z.string().optional().describe("Optional custom name for the created After Effects composition"),
      overrides: z
        .record(z.string())
        .optional()
        .describe("Key-value overrides for component placeholders (e.g. { TITLE: 'LAUNCH DAY', SUBTITLE: 'Q4 Keynote' })")
    },
    async (params) => {
      try {
        const key = params.name.trim().toLowerCase();
        const all = loadAllComponents();
        const compSpec = all.find(
          (c) => c.id.toLowerCase() === key || c.name.toLowerCase() === key
        );
        if (!compSpec) {
          const available = all.map((c) => c.id).join(", ");
          throw new Error(
            `Component '${params.name}' not found. Available components: ${available || "(none)"}`
          );
        }

        const resolvedGraph = applyTemplateOverrides(
          compSpec.sceneGraph,
          compSpec.parameters ?? {},
          params.overrides ?? {}
        );

        if (params.compName && params.compName.trim().length > 0) {
          resolvedGraph.comp = {
            ...(resolvedGraph.comp ?? {}),
            name: params.compName.trim()
          };
        }

        const aeResult = await callAE("ae_apply_scene_graph", {
          scene: resolvedGraph
        });

        return toolSuccess({
          inserted: true,
          componentId: compSpec.id,
          componentName: compSpec.name,
          source: compSpec.source,
          appliedOverrides: params.overrides ?? {},
          result: aeResult
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
