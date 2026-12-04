import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { setCallDispatcher } from "../src/bridge.js";
import { normalizeHdriSlug, resolveOrFetchHdri } from "../src/blender/hdri.js";
import { validateSceneSpec } from "../src/blender/spec.js";
import { registerLightingTools } from "../src/tools/lighting.js";
import { registerBlenderAETools } from "../src/tools/blenderAE.js";

describe("Phase D — Auto-HDRI Studio Lighting & Blender Multi-Pass Pipeline", () => {
  let tmpDir: string;
  const origHome = process.env.AE_BRIDGE_HOME;
  const origAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-v2-hdri-"));
    process.env.AE_BRIDGE_HOME = tmpDir;
    delete process.env.AE_BRIDGE_ALLOWED_DIRS;
  });

  afterEach(() => {
    setCallDispatcher(null);
    if (origHome === undefined) delete process.env.AE_BRIDGE_HOME;
    else process.env.AE_BRIDGE_HOME = origHome;
    if (origAllowedDirs === undefined) delete process.env.AE_BRIDGE_ALLOWED_DIRS;
    else process.env.AE_BRIDGE_ALLOWED_DIRS = origAllowedDirs;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("normalizes friendly studio HDRI aliases and rejects unsafe traversal slugs", () => {
    expect(normalizeHdriSlug("studioSoft")).toBe("studio_small_08");
    expect(normalizeHdriSlug("Dark Studio")).toBe("studio_small_03");
    expect(normalizeHdriSlug("aerodynamics_workshop")).toBe("aerodynamics_workshop");
    expect(() => normalizeHdriSlug("../etc/passwd")).toThrow(/Invalid HDRI preset name/i);
  });

  it("resolves cached HDRI with zero network calls and downloads atomically on cache miss", async () => {
    const hdriDir = path.join(tmpDir, "hdri");
    fs.mkdirSync(hdriDir, { recursive: true });
    const cachedFile = path.join(hdriDir, "studio_small_08_1k.hdr");
    fs.writeFileSync(cachedFile, "RADIANCE_HEADER_MOCK", "utf-8");

    let fetchCalls = 0;
    const mockFetch = (async () => {
      fetchCalls++;
      return new Response(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), { status: 200 });
    }) as unknown as typeof fetch;

    // Cache hit -> 0 network requests
    const hit = await resolveOrFetchHdri({ preset: "studioSoft", fetchImpl: mockFetch });
    expect(hit.source).toBe("cache");
    expect(hit.downloaded).toBe(false);
    expect(fetchCalls).toBe(0);
    expect(hit.hdriPath.endsWith("studio_small_08_1k.hdr")).toBe(true);

    // Cache miss -> downloads atomically via fetchImpl
    const miss = await resolveOrFetchHdri({ preset: "darkStudio", fetchImpl: mockFetch });
    expect(miss.source).toBe("polyhaven");
    expect(miss.downloaded).toBe(true);
    expect(fetchCalls).toBe(1);
    expect(miss.bytes).toBe(8);
    expect(fs.existsSync(miss.hdriPath)).toBe(true);
  });

  it("ae_setup_hdri_lighting orchestrates Advanced 3D switch, HDRI import, and Environment Light binding", async () => {
    const hdriDir = path.join(tmpDir, "hdri");
    fs.mkdirSync(hdriDir, { recursive: true });
    fs.writeFileSync(path.join(hdriDir, "studio_small_09_1k.hdr"), "MOCK_HDRI_DATA", "utf-8");

    const calls: Array<{ method: string; params: Record<string, unknown> }> = [];
    setCallDispatcher(async (method, params) => {
      calls.push({ method, params: params as Record<string, unknown> });
      if (method === "ae_set_3d_renderer") {
        return { compName: "Hero3D", renderer: "ADBE Calder" };
      }
      if (method === "ae_import_files") {
        return {
          count: 1,
          folder: "HDRI Environments",
          items: [{ id: 42, name: "studio_small_09_1k.hdr", type: "footage" }]
        };
      }
      if (method === "ae_add_environment_light") {
        return {
          compName: "Hero3D",
          layerIndex: 1,
          lightName: "Hero HDRI",
          lightType: "Environment",
          lightSourceBound: true,
          sourceItemId: 42
        };
      }
      return { ok: true };
    });

    const server = new McpServer({ name: "test", version: "2.0.0" });
    const handlers = new Map<string, (args: Record<string, unknown>) => Promise<any>>();
    const origTool = server.tool.bind(server);
    (server as any).tool = (name: string, ...rest: any[]) => {
      handlers.set(name, rest[rest.length - 1]);
      return origTool(name, ...rest);
    };
    registerLightingTools(server);

    const handler = handlers.get("ae_setup_hdri_lighting");
    expect(handler).toBeDefined();

    const res = await handler!({
      preset: "studioDramatic",
      resolution: "1k",
      intensity: 130,
      castsShadows: true,
      name: "Hero HDRI",
      ensureAdvanced3d: true
    });
    expect(res.isError).toBeUndefined();
    const payload = JSON.parse(res.content[0].text);
    expect(payload.renderer).toBe("ADBE Calder");
    expect(payload.importedItemId).toBe(42);
    expect(payload.environmentLight.lightSourceBound).toBe(true);

    expect(calls.map((c) => c.method)).toEqual([
      "ae_set_3d_renderer",
      "ae_import_files",
      "ae_add_environment_light"
    ]);
    expect(calls[1].params.paths).toHaveLength(1);
    expect(calls[2].params.sourceItemId).toBe(42);
    expect(calls[2].params.intensity).toBe(130);
  });

  it("validates multi-pass Blender specs and imports depth, shadow, vector, and cryptomatte passes", async () => {
    const specCheck = validateSceneSpec({
      passes: ["depth", "mist", "shadow", "vector", "cryptomatte"]
    });
    expect(specCheck.valid).toBe(true);
    expect(specCheck.spec?.passes).toEqual(["depth", "mist", "shadow", "vector", "cryptomatte"]);

    const invalidCheck = validateSceneSpec({ passes: ["unsupported_pass"] });
    expect(invalidCheck.valid).toBe(false);

    // Prepare multi-pass folder tree
    const renderDir = path.join(tmpDir, "mp-render");
    for (const [sub, file] of [
      ["color", "frame_0001.png"],
      ["depth", "depth_0001.png"],
      ["shadow", "shadow_0001.png"],
      ["vector", "vector_0001.exr"],
      ["cryptomatte", "crypto_0001.exr"]
    ]) {
      fs.mkdirSync(path.join(renderDir, sub), { recursive: true });
      fs.writeFileSync(path.join(renderDir, sub, file), "MOCK_FRAME");
    }

    let dispatchedParams: Record<string, unknown> | null = null;
    setCallDispatcher(async (method, params) => {
      if (method === "ae_import_blender_render") {
        dispatchedParams = params as Record<string, unknown>;
        return {
          imported: true,
          colorLayer: "Blender 3D Render",
          depthLayer: "Blender Depth Pass",
          shadowLayer: "Blender Shadow Pass",
          vectorLayer: "Blender Motion Vectors",
          cryptomatteLayer: "Blender Cryptomatte"
        };
      }
      return { ok: true };
    });

    const server = new McpServer({ name: "test", version: "2.0.0" });
    const handlers = new Map<string, (args: Record<string, unknown>) => Promise<any>>();
    const origTool = server.tool.bind(server);
    (server as any).tool = (name: string, ...rest: any[]) => {
      handlers.set(name, rest[rest.length - 1]);
      return origTool(name, ...rest);
    };
    registerBlenderAETools(server);

    const handler = handlers.get("ae_import_blender_render");
    expect(handler).toBeDefined();

    const res = await handler!({
      folder: renderDir,
      addDepthPass: true,
      addShadowPass: true,
      addVectorPass: true,
      addCryptomattePass: true,
      syncCamera: false,
      startTime: 0
    });

    expect(res.isError).toBeUndefined();
    expect(dispatchedParams).not.toBeNull();
    expect(String(dispatchedParams!.colorFirstFrame)).toContain("color/frame_0001.png");
    expect(String(dispatchedParams!.depthFirstFrame)).toContain("depth/depth_0001.png");
    expect(String(dispatchedParams!.shadowFirstFrame)).toContain("shadow/shadow_0001.png");
    expect(String(dispatchedParams!.vectorFirstFrame)).toContain("vector/vector_0001.exr");
    expect(String(dispatchedParams!.cryptomatteFirstFrame)).toContain("cryptomatte/crypto_0001.exr");
  });
});
