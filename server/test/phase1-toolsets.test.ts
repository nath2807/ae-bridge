import { describe, it, expect, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { TOOL_MODULES, getToolCatalog } from "../src/tools/registry.js";
import {
  TOOLSET_NAMES,
  TOOLSET_DEFINITIONS,
  DEFAULT_TOOLSETS,
  TOOL_METADATA,
  getToolMetadata,
  resolveToolSurface,
  isToolAllowedInSurface,
  createToolSurfaceFilter,
  listToolsetsInfo,
  normalizeToolsetName
} from "../src/tools/toolsets.js";
import { isToolAllowedInProfile, searchToolsInCatalog } from "../src/tools/profiles.js";
import { renderToolsMarkdown } from "../src/tools/docsGenerator.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("Phase 1 Toolsets, Registry Metadata, list_toolsets, and Docs Generation", () => {
  const originalToolsets = process.env.AE_BRIDGE_TOOLSETS;
  const originalProfile = process.env.AE_BRIDGE_PROFILE;

  afterEach(() => {
    if (originalToolsets !== undefined) {
      process.env.AE_BRIDGE_TOOLSETS = originalToolsets;
    } else {
      delete process.env.AE_BRIDGE_TOOLSETS;
    }

    if (originalProfile !== undefined) {
      process.env.AE_BRIDGE_PROFILE = originalProfile;
    } else {
      delete process.env.AE_BRIDGE_PROFILE;
    }
  });

  describe("Registry metadata & toolset coverage", () => {
    it("exposes all 11 requested domain toolsets plus core", () => {
      const expected = [
        "core",
        "project",
        "layers",
        "text",
        "shapes",
        "effects",
        "animation",
        "3D",
        "render",
        "audio",
        "qa",
        "blender",
        "gui",
        "design",
        "edit"
      ];
      expect([...TOOLSET_NAMES]).toEqual(expected);
      for (const name of TOOLSET_NAMES) {
        expect(TOOLSET_DEFINITIONS[name]).toBeDefined();
        expect(TOOLSET_DEFINITIONS[name].description.length).toBeGreaterThan(10);
      }
    });

    it("assigns every registered tool an explicit valid toolset and consistent safety metadata", () => {
      const catalog = getToolCatalog();
      // 185 existing tools + list_toolsets = 186
      expect(catalog.length).toBeGreaterThanOrEqual(186);

      const validToolsets = new Set<string>(TOOLSET_NAMES);
      const seenNames = new Set<string>();
      const countsByToolset = new Map<string, number>();

      for (const entry of catalog) {
        expect(seenNames.has(entry.name)).toBe(false);
        seenNames.add(entry.name);

        const explicitMeta = getToolMetadata(entry.name);
        expect(explicitMeta, `Missing explicit TOOL_METADATA for '${entry.name}'`).toBeDefined();
        expect(validToolsets.has(entry.toolset)).toBe(true);
        expect(entry.toolset).toBe(explicitMeta!.toolset);
        expect(entry.readOnly).toBe(explicitMeta!.readOnly);
        expect(entry.access).toBe(entry.readOnly ? "readOnly" : "mutating");
        expect(entry.destructive).toBe(explicitMeta!.destructive);

        // Read-only tools must never be marked destructive
        if (entry.readOnly) {
          expect(entry.destructive, `Read-only tool '${entry.name}' cannot be destructive`).toBe(false);
        }

        countsByToolset.set(entry.toolset, (countsByToolset.get(entry.toolset) ?? 0) + 1);
      }

      // Zero orphan metadata entries for non-existent tools
      for (const metaName of Object.keys(TOOL_METADATA)) {
        expect(seenNames.has(metaName), `Orphan TOOL_METADATA entry '${metaName}' not registered`).toBe(true);
      }

      // Every declared toolset has at least 1 registered tool
      for (const tsName of TOOLSET_NAMES) {
        expect(countsByToolset.get(tsName) ?? 0, `Toolset '${tsName}' has 0 tools`).toBeGreaterThan(0);
      }
    });

    it("supports toolset filtering in searchToolsInCatalog", () => {
      const shapeTools = searchToolsInCatalog({ toolset: "shapes", limit: 20 });
      expect(shapeTools.length).toBeGreaterThan(0);
      expect(shapeTools.every((t) => t.toolset === "shapes")).toBe(true);
      expect(shapeTools.some((t) => t.name === "ae_add_shape")).toBe(true);

      const threeDTools = searchToolsInCatalog({ toolset: "3d", limit: 50 });
      expect(threeDTools.length).toBeGreaterThan(10);
      expect(threeDTools.every((t) => t.toolset === "3D")).toBe(true);
    });
  });

  describe("Toolset resolution & backwards compatibility", () => {
    it("defaults to DEFAULT_TOOLSETS when neither AE_BRIDGE_TOOLSETS nor AE_BRIDGE_PROFILE is set", () => {
      const surface = resolveToolSurface({});
      expect(surface.mode).toBe("toolsets");
      expect(surface.source).toBe("default");
      expect(surface.activeProfile).toBeNull();
      expect(surface.enabledToolsets).toEqual([...DEFAULT_TOOLSETS]);
      expect(surface.unknownToolsets).toEqual([]);
      expect(surface.fallbackToDefault).toBe(false);

      // Core 2D tools enabled by default; specialized 3D/audio/blender opt-in
      expect(isToolAllowedInSurface("ae_ping", surface)).toBe(true);
      expect(isToolAllowedInSurface("ae_create_comp", surface)).toBe(true);
      expect(isToolAllowedInSurface("ae_add_shape", surface)).toBe(true);
      expect(isToolAllowedInSurface("list_toolsets", surface)).toBe(true);
      expect(isToolAllowedInSurface("blender_render", surface)).toBe(false);
      expect(isToolAllowedInSurface("ae_set_3d_renderer", surface)).toBe(false);
      expect(isToolAllowedInSurface("ae_duck_audio", surface)).toBe(false);
    });

    it("resolves comma-separated AE_BRIDGE_TOOLSETS case-insensitively including '3d' -> '3D'", () => {
      expect(normalizeToolsetName("3d")).toBe("3D");
      expect(normalizeToolsetName("3D")).toBe("3D");
      expect(normalizeToolsetName("QA")).toBe("qa");
      expect(normalizeToolsetName("nonexistent")).toBeNull();

      const surface = resolveToolSurface({
        AE_BRIDGE_TOOLSETS: " shapes , 3d , Blender "
      });
      expect(surface.mode).toBe("toolsets");
      expect(surface.source).toBe("AE_BRIDGE_TOOLSETS");
      expect(surface.enabledToolsets).toEqual(["shapes", "3D", "blender"]);
      expect(surface.unknownToolsets).toEqual([]);

      expect(isToolAllowedInSurface("ae_add_shape", surface)).toBe(true);
      expect(isToolAllowedInSurface("ae_camera_rig", surface)).toBe(true);
      expect(isToolAllowedInSurface("blender_status", surface)).toBe(true);
      // Always-enabled meta-tool remains accessible even when 'core' is omitted
      expect(isToolAllowedInSurface("list_toolsets", surface)).toBe(true);
      // Tools outside selected toolsets are excluded
      expect(isToolAllowedInSurface("ae_create_comp", surface)).toBe(false);
      expect(isToolAllowedInSurface("ae_add_effect", surface)).toBe(false);
    });

    it("enables every toolset when AE_BRIDGE_TOOLSETS=all", () => {
      const surface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "all" });
      expect(surface.mode).toBe("toolsets");
      expect(surface.enabledToolsets).toEqual([...TOOLSET_NAMES]);

      const catalog = getToolCatalog();
      for (const tool of catalog) {
        expect(isToolAllowedInSurface(tool.name, surface)).toBe(true);
      }
    });

    it("handles partial and completely unknown toolset names safely", () => {
      const partial = resolveToolSurface({
        AE_BRIDGE_TOOLSETS: "shapes,not_a_real_toolset,audio"
      });
      expect(partial.enabledToolsets).toEqual(["shapes", "audio"]);
      expect(partial.unknownToolsets).toEqual(["not_a_real_toolset"]);
      expect(partial.fallbackToDefault).toBe(false);

      const allUnknown = resolveToolSurface({
        AE_BRIDGE_TOOLSETS: "bogus1,bogus2"
      });
      expect(allUnknown.enabledToolsets).toEqual([...DEFAULT_TOOLSETS]);
      expect(allUnknown.unknownToolsets).toEqual(["bogus1", "bogus2"]);
      expect(allUnknown.fallbackToDefault).toBe(true);
    });

    it("preserves backwards compatibility with AE_BRIDGE_PROFILE when AE_BRIDGE_TOOLSETS is unset", () => {
      const minimalSurface = resolveToolSurface({ AE_BRIDGE_PROFILE: "minimal" });
      expect(minimalSurface.mode).toBe("profile");
      expect(minimalSurface.source).toBe("AE_BRIDGE_PROFILE");
      expect(minimalSurface.activeProfile).toBe("minimal");

      expect(isToolAllowedInSurface("ae_ping", minimalSurface)).toBe(true);
      expect(isToolAllowedInSurface("list_toolsets", minimalSurface)).toBe(true);
      expect(isToolAllowedInProfile("list_toolsets", "minimal")).toBe(true);
      expect(isToolAllowedInSurface("blender_render", minimalSurface)).toBe(false);
      expect(isToolAllowedInSurface("ae_bake_expression", minimalSurface)).toBe(false);

      const fullSurface = resolveToolSurface({ AE_BRIDGE_PROFILE: "full" });
      expect(fullSurface.mode).toBe("profile");
      expect(fullSurface.activeProfile).toBe("full");
      expect(isToolAllowedInSurface("blender_render", fullSurface)).toBe(true);
      expect(isToolAllowedInSurface("ae_bake_expression", fullSurface)).toBe(true);
    });

    it("gives AE_BRIDGE_TOOLSETS precedence when both AE_BRIDGE_TOOLSETS and AE_BRIDGE_PROFILE are set", () => {
      const surface = resolveToolSurface({
        AE_BRIDGE_TOOLSETS: "shapes",
        AE_BRIDGE_PROFILE: "full"
      });
      expect(surface.mode).toBe("toolsets");
      expect(surface.source).toBe("AE_BRIDGE_TOOLSETS");
      expect(surface.activeProfile).toBeNull();
      expect(surface.enabledToolsets).toEqual(["shapes"]);
      expect(isToolAllowedInSurface("ae_add_shape", surface)).toBe(true);
      expect(isToolAllowedInSurface("list_toolsets", surface)).toBe(true);
      expect(isToolAllowedInSurface("blender_render", surface)).toBe(false);
    });

    it("createToolSurfaceFilter restricts McpServer tool registration while keeping list_toolsets", async () => {
      const surface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "shapes" });
      const rawServer = new McpServer({ name: "toolset-filter-test", version: "1.0.0" });
      const filteredServer = createToolSurfaceFilter(rawServer, surface);

      for (const mod of TOOL_MODULES) {
        mod.register(filteredServer);
      }

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
      await rawServer.connect(serverTransport);
      await client.connect(clientTransport);

      const listed = await client.listTools();
      const names = listed.tools.map((t) => t.name).sort();
      const expectedShapes = getToolCatalog()
        .filter((t) => t.toolset === "shapes")
        .map((t) => t.name);
      expect(names).toEqual([...expectedShapes, "list_toolsets"].sort());
      expect(names).toContain("ae_add_shape");
      expect(names).toContain("list_toolsets");
      expect(names).not.toContain("ae_create_comp");

      await client.close();
    });
  });

  describe("list_toolsets meta-tool", () => {
    it("returns complete structured JSON via MCP client regardless of active toolsets", async () => {
      process.env.AE_BRIDGE_TOOLSETS = "shapes,3d";
      delete process.env.AE_BRIDGE_PROFILE;

      const surface = resolveToolSurface(process.env);
      const server = new McpServer({ name: "list-toolsets-test", version: "1.0.0" });
      const filteredServer = createToolSurfaceFilter(server, surface);

      for (const mod of TOOL_MODULES) {
        mod.register(filteredServer);
      }

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
      await server.connect(serverTransport);
      await client.connect(clientTransport);

      const res = await client.callTool({
        name: "list_toolsets",
        arguments: {}
      });

      expect(res.isError).toBeFalsy();
      const payload = JSON.parse((res.content as any)[0].text);

      expect(payload.mode).toBe("toolsets");
      expect(payload.source).toBe("AE_BRIDGE_TOOLSETS");
      expect(payload.env.AE_BRIDGE_TOOLSETS).toBe("shapes,3d");
      expect(payload.activeProfile).toBeNull();
      expect(payload.enabledToolsets).toEqual(["shapes", "3D"]);
      expect(payload.alwaysEnabledTools).toContain("list_toolsets");
      expect(payload.totalTools).toBe(getToolCatalog().length);
      expect(payload.toolsets.length).toBe(TOOLSET_NAMES.length);

      const shapesEntry = payload.toolsets.find((t: any) => t.name === "shapes");
      const threeDEntry = payload.toolsets.find((t: any) => t.name === "3D");
      const blenderEntry = payload.toolsets.find((t: any) => t.name === "blender");

      expect(shapesEntry).toBeDefined();
      expect(shapesEntry.enabled).toBe(true);
      expect(shapesEntry.toolCount).toBe(shapesEntry.tools.length);
      expect(shapesEntry.tools).toContain("ae_add_shape");
      expect(typeof shapesEntry.description).toBe("string");

      expect(threeDEntry.enabled).toBe(true);
      expect(threeDEntry.tools).toContain("ae_set_3d_renderer");
      expect(blenderEntry.enabled).toBe(false);

      await client.close();
    });

    it("reports legacy AE_BRIDGE_PROFILE mode accurately in listToolsetsInfo", () => {
      const info = listToolsetsInfo({ AE_BRIDGE_PROFILE: "minimal" });
      expect(info.mode).toBe("profile");
      expect(info.source).toBe("AE_BRIDGE_PROFILE");
      expect(info.activeProfile).toBe("minimal");
      expect(info.env.AE_BRIDGE_PROFILE).toBe("minimal");
      expect(info.enabledToolCount).toBeGreaterThan(20);
      expect(info.enabledToolCount).toBeLessThan(40);
    });
  });

  describe("docs/tools.md registry freshness", () => {
    it("matches renderToolsMarkdown() output directly from the registry", () => {
      const docsPath = path.join(REPO_ROOT, "docs", "tools.md");
      expect(fs.existsSync(docsPath), "docs/tools.md must exist").toBe(true);

      const onDisk = fs.readFileSync(docsPath, "utf-8").replace(/\r\n/g, "\n");
      const generated = renderToolsMarkdown().replace(/\r\n/g, "\n");

      expect(onDisk).toBe(generated);

      // Verify every toolset heading and every registered tool appears in generated docs
      for (const tsName of TOOLSET_NAMES) {
        expect(onDisk).toContain(`## Toolset: \`${tsName}\``);
      }
      for (const tool of getToolCatalog()) {
        expect(onDisk).toContain(`### \`${tool.name}\``);
      }
    });
  });
});
