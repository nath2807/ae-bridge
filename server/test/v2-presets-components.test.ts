import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { setCallDispatcher } from "../src/bridge.js";
import {
  applyTemplateOverrides,
  loadAllComponents,
  loadStudioPresetCatalog,
  registerVaultTools,
  sanitizeVaultId
} from "../src/tools/vault.js";

function createVaultHarness() {
  const server = new McpServer({ name: "test-vault", version: "2.0.0" });
  const handlers = new Map<string, (args: Record<string, unknown>) => Promise<any>>();
  const origTool = server.tool.bind(server);
  (server as any).tool = (name: string, ...rest: any[]) => {
    handlers.set(name, rest[rest.length - 1]);
    return origTool(name, ...rest);
  };
  registerVaultTools(server);
  return handlers;
}

describe("Phase E — Curated Studio Preset Vault & Reusable Component Library", () => {
  let tmpDir: string;
  const origHome = process.env.AE_BRIDGE_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-v2-vault-"));
    process.env.AE_BRIDGE_HOME = tmpDir;
  });

  afterEach(() => {
    setCallDispatcher(null);
    if (origHome === undefined) delete process.env.AE_BRIDGE_HOME;
    else process.env.AE_BRIDGE_HOME = origHome;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("loads all 6 built-in studio presets and 4 built-in reusable components", () => {
    const presets = loadStudioPresetCatalog();
    expect(presets.length).toBeGreaterThanOrEqual(6);
    expect(presets.map((p) => p.id)).toEqual(
      expect.arrayContaining([
        "glassmorphismCard",
        "neonTubeGlow",
        "kodak2383Film",
        "vhsCrtRetro",
        "liquidChromeText",
        "editorialCleanPolish"
      ])
    );

    const components = loadAllComponents();
    expect(components.map((c) => c.id)).toEqual(
      expect.arrayContaining([
        "hudCallout",
        "cinematicTitleLockup",
        "animatedStatCounter",
        "glassCardOverlay"
      ])
    );
  });

  it("substitutes template placeholders case-insensitively and validates vault identifiers", () => {
    const resolved = applyTemplateOverrides(
      { text: "{{TITLE}} — {{ subtitle }}", untouched: "{{UNKNOWN}}" },
      { TITLE: "Default", SUBTITLE: "Sub" },
      { title: "AE Bridge v2.0" }
    );
    expect(resolved.text).toBe("AE Bridge v2.0 — Sub");
    expect(resolved.untouched).toBe("{{UNKNOWN}}");

    expect(sanitizeVaultId("Brand Lower Third!")).toBe("Brand_Lower_Third");
    expect(() => sanitizeVaultId("...")).toThrow(/Invalid vault identifier/i);
  });

  it("ae_list_presets discovers curated catalog entries and user .ffx presets", async () => {
    const userPresetsDir = path.join(tmpDir, "presets");
    fs.mkdirSync(userPresetsDir, { recursive: true });
    fs.writeFileSync(path.join(userPresetsDir, "customStudioLook.ffx"), "MOCK_FFX");

    const handlers = createVaultHarness();
    const res = await handlers.get("ae_list_presets")!({});
    expect(res.isError).toBeUndefined();
    const data = JSON.parse(res.content[0].text);
    expect(data.studioPresetCount).toBe(6);
    expect(data.ffxPresetCount).toBe(1);
    expect(data.ffxPresets[0].id).toBe("customStudioLook");
    expect(data.ffxPresets[0].source).toBe("user");
  });

  it("ae_apply_studio_preset applies scaled native effect stack or prefers matching .ffx file", async () => {
    const calls: Array<{ method: string; params: Record<string, any> }> = [];
    setCallDispatcher(async (method, params) => {
      calls.push({ method, params: params as Record<string, any> });
      return { ok: true };
    });

    const handlers = createVaultHarness();

    // 1. Native curated preset with intensity scaling
    const res1 = await handlers.get("ae_apply_studio_preset")!({
      layerRef: { index: 1 },
      preset: "neonTubeGlow",
      intensity: 1.5
    });
    expect(res1.isError).toBeUndefined();
    const data1 = JSON.parse(res1.content[0].text);
    expect(data1.mode).toBe("nativeStack");
    expect(data1.effectsApplied).toBe(2);
    expect(calls.filter((c) => c.method === "ae_add_effect")).toHaveLength(2);
    // Glow Intensity 1.4 * 1.5 = 2.1
    expect(calls[0].params.properties["Glow Intensity"]).toBeCloseTo(2.1, 2);
    // Layer blendingMode update
    expect(calls.some((c) => c.method === "ae_update_layer" && c.params.blendingMode === "screen")).toBe(true);

    // 2. User .ffx override takes priority
    calls.length = 0;
    const userPresetsDir = path.join(tmpDir, "presets");
    fs.mkdirSync(userPresetsDir, { recursive: true });
    fs.writeFileSync(path.join(userPresetsDir, "myCustomFx.ffx"), "MOCK_FFX_BINARY");

    const res2 = await handlers.get("ae_apply_studio_preset")!({
      layerRef: { index: 2 },
      preset: "myCustomFx",
      intensity: 1.0
    });
    expect(res2.isError).toBeUndefined();
    const data2 = JSON.parse(res2.content[0].text);
    expect(data2.mode).toBe("ffx");
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("ae_apply_preset");
  });

  it("ae_save_component persists user scene graphs and ae_insert_component instantiates with overrides", async () => {
    let appliedScene: any = null;
    setCallDispatcher(async (method, params) => {
      if (method === "ae_export_scene_graph") {
        return {
          version: "2.0",
          comp: { name: "ClientHero", width: 1920, height: 1080, duration: 5, frameRate: 30 },
          layers: [
            {
              index: 1,
              name: "Headline",
              type: "text",
              text: { content: "{{HEADLINE}}", fontSize: 96 }
            }
          ]
        };
      }
      if (method === "ae_apply_scene_graph") {
        appliedScene = (params as any).scene;
        return { compId: 99, compName: appliedScene.comp.name, numLayers: appliedScene.layers.length, success: true };
      }
      return { ok: true };
    });

    const handlers = createVaultHarness();

    // Save user component
    const saveRes = await handlers.get("ae_save_component")!({
      name: "clientHeroBanner",
      title: "Client Hero Banner",
      description: "Reusable banner",
      tags: ["hero", "client"],
      parameters: { HEADLINE: "DEFAULT HEADLINE" }
    });
    expect(saveRes.isError).toBeUndefined();
    const saveData = JSON.parse(saveRes.content[0].text);
    expect(saveData.saved).toBe(true);
    expect(fs.existsSync(saveData.path)).toBe(true);

    // List should include user component
    const listRes = await handlers.get("ae_list_components")!({ source: "user" });
    const listData = JSON.parse(listRes.content[0].text);
    expect(listData.count).toBe(1);
    expect(listData.components[0].id).toBe("clientHeroBanner");

    // Insert with override
    const insertRes = await handlers.get("ae_insert_component")!({
      name: "clientHeroBanner",
      compName: "Launch_Banner_Final",
      overrides: { HEADLINE: "AE BRIDGE 2.0 IS LIVE" }
    });
    expect(insertRes.isError).toBeUndefined();
    expect(appliedScene.comp.name).toBe("Launch_Banner_Final");
    expect(appliedScene.layers[0].text.content).toBe("AE BRIDGE 2.0 IS LIVE");
  });
});
