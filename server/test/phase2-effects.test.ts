import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { setCallDispatcher } from "../src/bridge.js";
import { registerEffectTools } from "../src/tools/effects.js";
import { getToolCatalog } from "../src/tools/registry.js";
import {
  getToolMetadata,
  resolveToolSurface,
  isToolAllowedInSurface
} from "../src/tools/toolsets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

interface MockEffectProp {
  name: string;
  matchName: string;
  propertyType: number;
  propertyValueType: number;
  numKeys?: number;
  canSetExpression?: boolean;
  expression?: string;
  expressionEnabled?: boolean;
  expressionError?: string;
  isModified?: boolean;
  canVaryOverTime?: boolean;
  isSpatial?: boolean;
  value?: unknown;
  setValue?: (v: unknown) => void;
  setValueAtTime?: (t: number, v: unknown) => void;
  nearestKeyIndex?: (t: number) => number;
  keyTime?: (k: number) => number;
  keyValue?: (k: number) => unknown;
  keyInInterpolationType?: (k: number) => number;
  keyOutInterpolationType?: (k: number) => number;
}

function createMockJsxSandbox(options?: {
  existingFiles?: string[];
  onApplyPreset?: (layer: any, file: any) => void;
  maskCount?: number;
}) {
  const PropertyType = {
    PROPERTY: 6212,
    INDEXED_GROUP: 6213,
    NAMED_GROUP: 6214
  };

  const PropertyValueType = {
    NO_VALUE: 6412,
    ThreeD_SPATIAL: 6413,
    ThreeD: 6414,
    TwoD_SPATIAL: 6415,
    TwoD: 6416,
    OneD: 6417,
    COLOR: 6418,
    CUSTOM_VALUE: 6419,
    MARKER: 6420,
    LAYER_INDEX: 6421,
    MASK_INDEX: 6422,
    SHAPE: 6423,
    TEXT_DOCUMENT: 6424
  };

  const KeyframeInterpolationType = {
    LINEAR: 6612,
    BEZIER: 6613,
    HOLD: 6614
  };

  const undoLog: Array<{ action: "begin" | "end"; name?: string }> = [];
  const existingSet = new Set(
    (options?.existingFiles ?? []).map((p) => p.replace(/\\/g, "/").toLowerCase())
  );

  function MockFile(p: string) {
    const normalized = String(p).replace(/\\/g, "/");
    return {
      fsName: normalized,
      exists: existingSet.has(normalized.toLowerCase()),
      name: path.basename(normalized)
    };
  }

  class CompItem {
    public id: number;
    public name: string;
    public width = 1920;
    public height = 1080;
    public duration = 10;
    public frameRate = 30;
    public pixelAspect = 1;
    public layersList: any[];

    constructor(id: number, name: string, layersList: any[]) {
      this.id = id;
      this.name = name;
      this.layersList = layersList;
    }

    get numLayers() {
      return this.layersList.length;
    }

    layer(idx: number) {
      return this.layersList[idx - 1];
    }
  }

  class AVLayer {}
  class TextLayer {}
  class ShapeLayer {}
  class CameraLayer {}
  class LightLayer {}
  class FolderItem {}
  class FootageItem {}
  class SolidSource {}

  function createProperty(spec: {
    name: string;
    matchName: string;
    valueType: number;
    initialValue?: unknown;
    throwOnValueRead?: boolean;
    numKeys?: number;
  }): MockEffectProp {
    let currentValue = spec.initialValue;
    const prop: any = {
      name: spec.name,
      matchName: spec.matchName,
      propertyType: PropertyType.PROPERTY,
      propertyValueType: spec.valueType,
      numKeys: spec.numKeys ?? 0,
      canSetExpression: spec.valueType !== PropertyValueType.CUSTOM_VALUE && spec.valueType !== PropertyValueType.NO_VALUE,
      expression: "",
      expressionEnabled: false,
      expressionError: "",
      isModified: false,
      canVaryOverTime: true,
      isSpatial: false,
      setValue(v: unknown) {
        currentValue = v;
      },
      setValueAtTime(_t: number, v: unknown) {
        currentValue = v;
        this.numKeys = (this.numKeys || 0) + 1;
      },
      nearestKeyIndex() {
        return 1;
      },
      keyTime() {
        return 0;
      },
      keyValue() {
        if (spec.throwOnValueRead) {
          throw new Error("AE Error: Cannot read keyValue of CUSTOM_VALUE/NO_VALUE property");
        }
        return currentValue;
      },
      keyInInterpolationType() {
        return KeyframeInterpolationType.LINEAR;
      },
      keyOutInterpolationType() {
        return KeyframeInterpolationType.LINEAR;
      }
    };

    Object.defineProperty(prop, "value", {
      enumerable: true,
      get() {
        if (spec.throwOnValueRead) {
          throw new Error(`AE Error: Cannot read .value of ${spec.name}`);
        }
        return currentValue;
      }
    });

    return prop;
  }

  // Creates an Effect Parade that faithfully simulates AE's PropertyBase.moveTo() reference invalidation
  function createEffectParade(initialEffects: Array<{
    name: string;
    matchName: string;
    enabled?: boolean;
    props?: MockEffectProp[];
  }>) {
    type EffectRecord = {
      name: string;
      matchName: string;
      enabled: boolean;
      props: MockEffectProp[];
    };

    const records: EffectRecord[] = initialEffects.map((e) => ({
      name: e.name,
      matchName: e.matchName,
      enabled: e.enabled !== undefined ? e.enabled : true,
      props: e.props ? [...e.props] : []
    }));

    let generation = 0;

    function makeEffectHandle(rec: EffectRecord, capturedGen: number) {
      function assertValid() {
        if (capturedGen !== generation) {
          throw new Error("Object is invalid (invalidated by moveTo)");
        }
      }

      const handle: any = {
        propertyType: PropertyType.NAMED_GROUP,
        get name() {
          assertValid();
          return rec.name;
        },
        set name(v: string) {
          assertValid();
          rec.name = v;
        },
        get matchName() {
          assertValid();
          return rec.matchName;
        },
        get enabled() {
          assertValid();
          return rec.enabled;
        },
        set enabled(v: boolean) {
          assertValid();
          rec.enabled = v;
        },
        get propertyIndex() {
          assertValid();
          return records.indexOf(rec) + 1;
        },
        get numProperties() {
          assertValid();
          return rec.props.length;
        },
        property(key: number | string) {
          assertValid();
          if (typeof key === "number") {
            return rec.props[key - 1] ?? null;
          }
          return rec.props.find((p) => p.name === key || p.matchName === key) ?? null;
        },
        moveTo(newIndex: number) {
          assertValid();
          const currentIdx = records.indexOf(rec);
          if (currentIdx === -1) throw new Error("Effect no longer exists");
          if (newIndex < 1 || newIndex > records.length) {
            throw new Error(`Index ${newIndex} out of bounds`);
          }
          records.splice(currentIdx, 1);
          records.splice(newIndex - 1, 0, rec);
          // Invalidate all prior handles just like real After Effects!
          generation++;
        },
        remove() {
          assertValid();
          const idx = records.indexOf(rec);
          if (idx !== -1) records.splice(idx, 1);
          generation++;
        }
      };

      return handle;
    }

    const parade: any = {
      name: "Effects",
      matchName: "ADBE Effect Parade",
      propertyType: PropertyType.INDEXED_GROUP,
      get numProperties() {
        return records.length;
      },
      property(key: number | string) {
        if (typeof key === "number") {
          const rec = records[key - 1];
          return rec ? makeEffectHandle(rec, generation) : null;
        }
        const rec = records.find((r) => r.name === key || r.matchName === key);
        return rec ? makeEffectHandle(rec, generation) : null;
      },
      addProperty(matchOrName: string) {
        const rec: EffectRecord = {
          name: matchOrName === "ADBE CurvesCustom" ? "Curves" : matchOrName,
          matchName: matchOrName,
          enabled: true,
          props:
            matchOrName === "ADBE CurvesCustom"
              ? [
                  createProperty({
                    name: "Curves",
                    matchName: "ADBE CurvesCustom-0001",
                    valueType: PropertyValueType.CUSTOM_VALUE,
                    throwOnValueRead: true
                  })
                ]
              : [
                  createProperty({
                    name: "Layer Source",
                    matchName: "ADBE Test-0001",
                    valueType: PropertyValueType.LAYER_INDEX,
                    initialValue: 0
                  }),
                  createProperty({
                    name: "Mask Source",
                    matchName: "ADBE Test-0002",
                    valueType: PropertyValueType.MASK_INDEX,
                    initialValue: 0
                  }),
                  createProperty({
                    name: "Amount",
                    matchName: "ADBE Test-0003",
                    valueType: PropertyValueType.OneD,
                    initialValue: 10
                  })
                ]
        };
        records.push(rec);
        return makeEffectHandle(rec, generation);
      },
      _records: records
    };

    return parade;
  }

  const curvesCustomProp = createProperty({
    name: "Histogram",
    matchName: "ADBE Easy Levels2-0002",
    valueType: PropertyValueType.CUSTOM_VALUE,
    throwOnValueRead: true,
    numKeys: 1
  });

  const headerNoValueProp = createProperty({
    name: "Compositing Header",
    matchName: "ADBE Header-0001",
    valueType: PropertyValueType.NO_VALUE,
    throwOnValueRead: true
  });

  const layerIndexProp = createProperty({
    name: "Displacement Map Layer",
    matchName: "ADBE Displacement Map-0001",
    valueType: PropertyValueType.LAYER_INDEX,
    initialValue: 2
  });

  const maskIndexProp = createProperty({
    name: "Path Mask",
    matchName: "ADBE Stroke-0001",
    valueType: PropertyValueType.MASK_INDEX,
    initialValue: 1
  });

  const blurrinessProp = createProperty({
    name: "Blurriness",
    matchName: "ADBE Gaussian Blur 2-0001",
    valueType: PropertyValueType.OneD,
    initialValue: 15
  });

  const colorProp = createProperty({
    name: "Tint Color",
    matchName: "ADBE Tint-0001",
    valueType: PropertyValueType.COLOR,
    initialValue: [1, 0, 0, 1]
  });

  const effectParade1 = createEffectParade([
    {
      name: "Gaussian Blur",
      matchName: "ADBE Gaussian Blur 2",
      enabled: true,
      props: [blurrinessProp, colorProp]
    },
    {
      name: "Levels",
      matchName: "ADBE Easy Levels2",
      enabled: true,
      props: [curvesCustomProp, headerNoValueProp]
    },
    {
      name: "Displacement Map",
      matchName: "ADBE Displacement Map",
      enabled: false,
      props: [layerIndexProp, maskIndexProp]
    }
  ]);

  const maskCount = options?.maskCount ?? 2;
  const maskParade = {
    name: "Masks",
    matchName: "ADBE Mask Parade",
    propertyType: PropertyType.INDEXED_GROUP,
    numProperties: maskCount,
    property(idx: number) {
      return idx >= 1 && idx <= maskCount ? { name: `Mask ${idx}`, matchName: "ADBE Mask Atom" } : null;
    }
  };

  const selectionLog: Array<{ layer1Selected: boolean; layer2Selected: boolean }> = [];

  const layer1: any = Object.assign(new AVLayer(), {
    id: 101,
    index: 1,
    name: "Hero Layer",
    enabled: true,
    selected: false,
    propertyType: PropertyType.NAMED_GROUP,
    numProperties: 2,
    property(key: number | string) {
      if (key === "ADBE Effect Parade" || key === "Effects" || key === 1) return effectParade1;
      if (key === "ADBE Mask Parade" || key === "Masks" || key === 2) return maskParade;
      return null;
    },
    applyPreset(file: any) {
      selectionLog.push({ layer1Selected: !!layer1.selected, layer2Selected: !!layer2.selected });
      if (options?.onApplyPreset) {
        options.onApplyPreset(layer1, file);
      } else {
        effectParade1.addProperty("Drop Shadow Preset FX");
      }
    }
  });

  const layer2: any = Object.assign(new AVLayer(), {
    id: 102,
    index: 2,
    name: "Matte Source",
    enabled: true,
    selected: true,
    propertyType: PropertyType.NAMED_GROUP,
    numProperties: 0,
    property() {
      return null;
    }
  });

  const comp = new CompItem(10, "MainComp", [layer1, layer2]);

  const app = {
    version: "24.5.0",
    effects: [
      { displayName: "Gaussian Blur", matchName: "ADBE Gaussian Blur 2", category: "Blur & Sharpen" }
    ],
    project: {
      numItems: 1,
      items: [undefined, comp],
      activeItem: comp
    },
    beginUndoGroup(name: string) {
      undoLog.push({ action: "begin", name });
    },
    endUndoGroup() {
      undoLog.push({ action: "end" });
    }
  };

  const sandbox: any = {
    $: { global: {} },
    app,
    File: MockFile,
    CompItem,
    AVLayer,
    TextLayer,
    ShapeLayer,
    CameraLayer,
    LightLayer,
    FolderItem,
    FootageItem,
    SolidSource,
    PropertyType,
    PropertyValueType,
    KeyframeInterpolationType,
    Error,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Math,
    RegExp,
    isNaN,
    isFinite,
    parseInt,
    parseFloat
  };
  sandbox.$.global = sandbox;
  sandbox.aeBridge = { handlers: {} };

  const context = vm.createContext(sandbox);

  const helpersCode = fs.readFileSync(
    path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx"),
    "utf-8"
  );
  const effectsCode = fs.readFileSync(
    path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "effects.jsx"),
    "utf-8"
  );
  const animationCode = fs.readFileSync(
    path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "animation.jsx"),
    "utf-8"
  );

  vm.runInContext(helpersCode, context, { filename: "helpers.jsx" });
  vm.runInContext(effectsCode, context, { filename: "effects.jsx" });
  vm.runInContext(animationCode, context, { filename: "animation.jsx" });

  return {
    handlers: sandbox.aeBridge.handlers as Record<string, (params: any) => any>,
    undoLog,
    selectionLog,
    comp,
    layer1,
    layer2,
    effectParade1
  };
}

describe("Phase 2 Effects: ae_apply_preset, ae_update_effect, and PropertyValueType safety", () => {
  describe("Toolset metadata & catalog registration", () => {
    it("registers ae_apply_preset and ae_update_effect under effects toolset with accurate safety flags", () => {
      const applyMeta = getToolMetadata("ae_apply_preset");
      const updateMeta = getToolMetadata("ae_update_effect");

      expect(applyMeta).toEqual({
        toolset: "effects",
        readOnly: false,
        access: "mutating",
        destructive: false
      });
      expect(updateMeta).toEqual({
        toolset: "effects",
        readOnly: false,
        access: "mutating",
        destructive: false
      });

      const catalogNames = getToolCatalog().map((t) => t.name);
      expect(catalogNames).toContain("ae_apply_preset");
      expect(catalogNames).toContain("ae_update_effect");

      const effectsOnly = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "effects" });
      expect(isToolAllowedInSurface("ae_apply_preset", effectsOnly)).toBe(true);
      expect(isToolAllowedInSurface("ae_update_effect", effectsOnly)).toBe(true);

      const shapesOnly = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "shapes" });
      expect(isToolAllowedInSurface("ae_apply_preset", shapesOnly)).toBe(false);
      expect(isToolAllowedInSurface("ae_update_effect", shapesOnly)).toBe(false);
    });
  });

  describe("MCP tool Zod validation, AE_BRIDGE_ALLOWED_DIRS, and mocked dispatcher", () => {
    let client: Client;
    let server: McpServer;
    let tmpRoot: string;
    let allowedDir: string;
    let outsideDir: string;
    let validPresetPath: string;
    let upperExtPresetPath: string;
    let badExtPath: string;
    let outsidePresetPath: string;
    let dirNamedFfx: string;
    const originalAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;
    const dispatchedCalls: Array<{ method: string; params: any }> = [];

    beforeEach(async () => {
      dispatchedCalls.length = 0;
      tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-p2-effects-"));
      allowedDir = path.join(tmpRoot, "presets");
      outsideDir = path.join(tmpRoot, "outside");
      fs.mkdirSync(allowedDir, { recursive: true });
      fs.mkdirSync(outsideDir, { recursive: true });

      validPresetPath = path.join(allowedDir, "glow-style.ffx");
      upperExtPresetPath = path.join(allowedDir, "CURVES_LOOK.FFX");
      badExtPath = path.join(allowedDir, "script.jsx");
      outsidePresetPath = path.join(outsideDir, "secret.ffx");
      dirNamedFfx = path.join(allowedDir, "folder.ffx");

      fs.writeFileSync(validPresetPath, "mock-ffx-binary", "utf-8");
      fs.writeFileSync(upperExtPresetPath, "mock-ffx-binary", "utf-8");
      fs.writeFileSync(badExtPath, "alert(1);", "utf-8");
      fs.writeFileSync(outsidePresetPath, "mock-ffx-binary", "utf-8");
      fs.mkdirSync(dirNamedFfx, { recursive: true });

      delete process.env.AE_BRIDGE_ALLOWED_DIRS;

      setCallDispatcher(async (method, params) => {
        dispatchedCalls.push({ method, params });
        if (method === "ae_apply_preset") {
          return {
            applied: true,
            layerId: 101,
            layerIndex: 1,
            layerName: "Hero Layer",
            presetPath: (params as any).presetPath,
            before: { effectCount: 1, effects: ["Gaussian Blur"] },
            after: { effectCount: 2, effects: ["Gaussian Blur", "Glow"] },
            addedEffectCount: 1
          };
        }
        if (method === "ae_update_effect") {
          return {
            name: (params as any).name ?? "Gaussian Blur",
            matchName: "ADBE Gaussian Blur 2",
            index: (params as any).newIndex ?? 1,
            enabled: (params as any).enabled ?? true
          };
        }
        return { ok: true, method, params };
      });

      server = new McpServer({ name: "p2-effects-test", version: "1.0.0" });
      registerEffectTools(server);

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await server.connect(serverTransport);
      client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
      await client.connect(clientTransport);
    });

    afterEach(async () => {
      setCallDispatcher(null);
      await client.close();
      if (originalAllowedDirs !== undefined) {
        process.env.AE_BRIDGE_ALLOWED_DIRS = originalAllowedDirs;
      } else {
        delete process.env.AE_BRIDGE_ALLOWED_DIRS;
      }
      try {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
      } catch {}
    });

    it("ae_apply_preset dispatches canonicalized path for valid .ffx inside AE_BRIDGE_ALLOWED_DIRS", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      const res = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: validPresetPath
        }
      });

      expect(res.isError).toBeFalsy();
      expect(dispatchedCalls).toHaveLength(1);
      expect(dispatchedCalls[0].method).toBe("ae_apply_preset");
      expect(dispatchedCalls[0].params.presetPath).toBe(fs.realpathSync(validPresetPath));

      const payload = JSON.parse((res.content as any)[0].text);
      expect(payload.applied).toBe(true);
      expect(payload.after.effectCount).toBe(2);
    });

    it("ae_apply_preset accepts uppercase .FFX extension case-insensitively", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      const res = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerName: "Hero Layer" },
          presetPath: upperExtPresetPath
        }
      });

      expect(res.isError).toBeFalsy();
      expect(dispatchedCalls).toHaveLength(1);
      expect(dispatchedCalls[0].params.presetPath).toBe(fs.realpathSync(upperExtPresetPath));
    });

    it("ae_apply_preset blocks paths outside AE_BRIDGE_ALLOWED_DIRS (direct, traversal, symlink) without calling AE", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      // 1. Direct outside path
      const resOutside = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: outsidePresetPath
        }
      });
      expect(resOutside.isError).toBe(true);
      expect((resOutside.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // 2. '..' traversal escape
      const traversalPath = path.join(allowedDir, "..", "outside", "secret.ffx");
      const resTraversal = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: traversalPath
        }
      });
      expect(resTraversal.isError).toBe(true);
      expect((resTraversal.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // 3. Symlink/junction escape
      const linkPath = path.join(allowedDir, "escape-link");
      const linkType = process.platform === "win32" ? "junction" : "dir";
      fs.symlinkSync(outsideDir, linkPath, linkType);

      const resSymlink = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: path.join(linkPath, "secret.ffx")
        }
      });
      expect(resSymlink.isError).toBe(true);
      expect((resSymlink.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      expect(dispatchedCalls).toHaveLength(0);
    });

    it("ae_apply_preset rejects non-.ffx extension, missing files, and directories before invoking AE", async () => {
      // Non-.ffx file
      const resBadExt = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: badExtPath
        }
      });
      expect(resBadExt.isError).toBe(true);
      expect((resBadExt.content as any)[0].text).toMatch(/\.ffx/i);

      // Missing .ffx file
      const resMissing = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: path.join(allowedDir, "nonexistent.ffx")
        }
      });
      expect(resMissing.isError).toBe(true);
      expect((resMissing.content as any)[0].text).toMatch(/not found/i);

      // Directory ending with .ffx
      const resDir = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: dirNamedFfx
        }
      });
      expect(resDir.isError).toBe(true);
      expect((resDir.content as any)[0].text).toMatch(/not a file/i);

      expect(dispatchedCalls).toHaveLength(0);
    });

    it("ae_update_effect dispatches valid updates and validates schemas and missing fields", async () => {
      const res = await client.callTool({
        name: "ae_update_effect",
        arguments: {
          layerRef: { layerIndex: 1 },
          effect: "Gaussian Blur",
          enabled: false,
          name: "Soft Background Blur",
          newIndex: 2
        }
      });
      expect(res.isError).toBeFalsy();
      expect(dispatchedCalls).toHaveLength(1);
      expect(dispatchedCalls[0].method).toBe("ae_update_effect");
      expect(dispatchedCalls[0].params).toMatchObject({
        effect: "Gaussian Blur",
        enabled: false,
        name: "Soft Background Blur",
        newIndex: 2
      });

      // Missing all update fields -> error without calling AE
      const resEmpty = await client.callTool({
        name: "ae_update_effect",
        arguments: {
          layerRef: { layerIndex: 1 },
          effect: 1
        }
      });
      expect(resEmpty.isError).toBe(true);
      expect((resEmpty.content as any)[0].text).toMatch(/at least one update field/i);
      expect(dispatchedCalls).toHaveLength(1);

      // Zod rejects invalid newIndex (0) and empty name with MCP input validation error
      const resBadIndex = await client.callTool({
        name: "ae_update_effect",
        arguments: {
          layerRef: { layerIndex: 1 },
          effect: 1,
          newIndex: 0
        }
      });
      expect(resBadIndex.isError).toBe(true);
      expect((resBadIndex.content as any)[0].text).toMatch(/newIndex/i);

      const resEmptyName = await client.callTool({
        name: "ae_update_effect",
        arguments: {
          layerRef: { layerIndex: 1 },
          effect: 1,
          name: ""
        }
      });
      expect(resEmptyName.isError).toBe(true);
      expect((resEmptyName.content as any)[0].text).toMatch(/name/i);

      // Zod rejects empty presetPath on ae_apply_preset
      const resEmptyPreset = await client.callTool({
        name: "ae_apply_preset",
        arguments: {
          layerRef: { layerIndex: 1 },
          presetPath: ""
        }
      });
      expect(resEmptyPreset.isError).toBe(true);
      expect((resEmptyPreset.content as any)[0].text).toMatch(/presetPath/i);

      // None of the validation failures invoked AE
      expect(dispatchedCalls).toHaveLength(1);
    });
  });

  describe("ExtendScript JSX handlers via Node vm sandbox", () => {
    it("ae_apply_preset isolates layer selection, wraps in AE Bridge undo group, and returns before/after effects", () => {
      const presetPath = "C:/Presets/LayerStyleDropShadow.ffx";
      const env = createMockJsxSandbox({ existingFiles: [presetPath] });

      // Initially layer1 is unselected and layer2 is selected
      expect(env.layer1.selected).toBe(false);
      expect(env.layer2.selected).toBe(true);

      const res = env.handlers.ae_apply_preset({
        layerRef: { layerIndex: 1 },
        presetPath
      });

      // Selection was isolated strictly to layer1 during applyPreset() and restored afterwards
      expect(env.selectionLog).toEqual([{ layer1Selected: true, layer2Selected: false }]);
      expect(env.layer1.selected).toBe(false);
      expect(env.layer2.selected).toBe(true);

      // Undo group is exact and balanced
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_apply_preset" },
        { action: "end" }
      ]);

      expect(res).toEqual({
        applied: true,
        layerId: 101,
        layerIndex: 1,
        layerName: "Hero Layer",
        presetPath,
        before: {
          effectCount: 3,
          effects: ["Gaussian Blur", "Levels", "Displacement Map"]
        },
        after: {
          effectCount: 4,
          effects: ["Gaussian Blur", "Levels", "Displacement Map", "Drop Shadow Preset FX"]
        },
        addedEffectCount: 1
      });
    });

    it("ae_apply_preset restores layer selection and closes undo group even if applyPreset throws", () => {
      const presetPath = "C:/Presets/Broken.ffx";
      const env = createMockJsxSandbox({
        existingFiles: [presetPath],
        onApplyPreset: () => {
          throw new Error("Simulated AE preset failure");
        }
      });

      expect(() =>
        env.handlers.ae_apply_preset({
          layerRef: { layerIndex: 1 },
          presetPath
        })
      ).toThrow(/Simulated AE preset failure/);

      // Selection restored and undo group closed via finally
      expect(env.layer1.selected).toBe(false);
      expect(env.layer2.selected).toBe(true);
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_apply_preset" },
        { action: "end" }
      ]);
    });

    it("ae_update_effect toggles enabled, renames, reorders safely across moveTo() handle invalidation, and wraps undo group", () => {
      const env = createMockJsxSandbox();

      // Update by matchName: toggle enabled, rename, and move index 1 -> index 3
      const res = env.handlers.ae_update_effect({
        layerRef: { layerIndex: 1 },
        effect: "ADBE Gaussian Blur 2",
        enabled: false,
        name: "Hero Soft Blur",
        newIndex: 3
      });

      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_update_effect" },
        { action: "end" }
      ]);

      expect(res).toEqual({
        name: "Hero Soft Blur",
        matchName: "ADBE Gaussian Blur 2",
        index: 3,
        enabled: false,
        previousIndex: 1,
        previousName: "Gaussian Blur",
        previousEnabled: true
      });

      // Verify actual stack order after moveTo(3)
      const listed = env.handlers.ae_list_layer_effects({ layerRef: { layerIndex: 1 } });
      expect(listed.map((e: any) => e.name)).toEqual([
        "Levels",
        "Displacement Map",
        "Hero Soft Blur"
      ]);
      expect(listed[2].enabled).toBe(false);

      // Update by 1-based index back to index 1 and re-enable
      const res2 = env.handlers.ae_update_effect({
        layerRef: { layerIndex: 1 },
        effect: 3,
        enabled: true,
        newIndex: 1
      });
      expect(res2.index).toBe(1);
      expect(res2.enabled).toBe(true);

      // Out-of-range newIndex combined with enabled/name throws WITHOUT partially mutating enabled or name
      expect(() =>
        env.handlers.ae_update_effect({
          layerRef: { layerIndex: 1 },
          effect: 1,
          enabled: false,
          name: "Should Not Persist",
          newIndex: 99
        })
      ).toThrow(/out of range/i);
      expect(env.undoLog[env.undoLog.length - 1]).toEqual({ action: "end" });

      const afterFailedUpdate = env.handlers.ae_list_layer_effects({ layerRef: { layerIndex: 1 } });
      expect(afterFailedUpdate[0].name).toBe("Hero Soft Blur");
      expect(afterFailedUpdate[0].enabled).toBe(true);

      // Empty name combined with enabled throws WITHOUT partially mutating enabled
      expect(() =>
        env.handlers.ae_update_effect({
          layerRef: { layerIndex: 1 },
          effect: 1,
          enabled: false,
          name: ""
        })
      ).toThrow(/cannot be empty/i);
      const afterFailedName = env.handlers.ae_list_layer_effects({ layerRef: { layerIndex: 1 } });
      expect(afterFailedName[0].enabled).toBe(true);
    });

    it("ae_list_layer_effects and ae_get_property NEVER throw on CUSTOM_VALUE or NO_VALUE and return structured metadata", () => {
      const env = createMockJsxSandbox();

      // 1. ae_list_layer_effects on layer with CUSTOM_VALUE, NO_VALUE, LAYER_INDEX, MASK_INDEX, OneD, COLOR
      const effects = env.handlers.ae_list_layer_effects({ layerRef: { layerIndex: 1 } });
      expect(effects).toHaveLength(3);

      // Gaussian Blur (OneD + COLOR)
      expect(effects[0].properties[0]).toEqual({
        name: "Blurriness",
        matchName: "ADBE Gaussian Blur 2-0001",
        type: "property",
        value: 15,
        unreadable: false,
        valueType: "OneD"
      });
      expect(effects[0].properties[1]).toEqual({
        name: "Tint Color",
        matchName: "ADBE Tint-0001",
        type: "property",
        value: [1, 0, 0, 1],
        unreadable: false,
        valueType: "COLOR"
      });

      // Levels (CUSTOM_VALUE + NO_VALUE — whose .value getter throws if touched!)
      expect(effects[1].properties[0]).toEqual({
        name: "Histogram",
        matchName: "ADBE Easy Levels2-0002",
        type: "property",
        value: null,
        unreadable: true,
        valueType: "CUSTOM_VALUE"
      });
      expect(effects[1].properties[1]).toEqual({
        name: "Compositing Header",
        matchName: "ADBE Header-0001",
        type: "property",
        value: null,
        unreadable: true,
        valueType: "NO_VALUE"
      });

      // Displacement Map (LAYER_INDEX + MASK_INDEX)
      expect(effects[2].properties[0]).toEqual({
        name: "Displacement Map Layer",
        matchName: "ADBE Displacement Map-0001",
        type: "property",
        value: 2,
        unreadable: false,
        valueType: "LAYER_INDEX"
      });
      expect(effects[2].properties[1]).toEqual({
        name: "Path Mask",
        matchName: "ADBE Stroke-0001",
        type: "property",
        value: 1,
        unreadable: false,
        valueType: "MASK_INDEX"
      });

      // 2. ae_get_property on CUSTOM_VALUE (even with numKeys > 0!) never throws
      const customGet = env.handlers.ae_get_property({
        layerRef: { layerIndex: 1 },
        path: ["ADBE Effect Parade", "Levels", "Histogram"]
      });
      expect(customGet.value).toBeNull();
      expect(customGet.unreadable).toBe(true);
      expect(customGet.valueType).toBe("CUSTOM_VALUE");
      expect(customGet.keyframes).toEqual([]);

      // 3. ae_get_property on NO_VALUE never throws
      const noValueGet = env.handlers.ae_get_property({
        layerRef: { layerIndex: 1 },
        path: ["ADBE Effect Parade", "Levels", "Compositing Header"]
      });
      expect(noValueGet.value).toBeNull();
      expect(noValueGet.unreadable).toBe(true);
      expect(noValueGet.valueType).toBe("NO_VALUE");

      // 4. ae_list_properties & ae_describe_property_tree also never throw on CUSTOM_VALUE / NO_VALUE
      const propTree = env.handlers.ae_list_properties({
        layerRef: { layerIndex: 1 },
        path: ["ADBE Effect Parade", "Levels"],
        depth: 2
      });
      expect(propTree.children[0].unreadable).toBe(true);
      expect(propTree.children[0].valueType).toBe("CUSTOM_VALUE");
      expect(propTree.children[1].unreadable).toBe(true);
      expect(propTree.children[1].valueType).toBe("NO_VALUE");

      const described = env.handlers.ae_describe_property_tree({
        layerRef: { layerIndex: 1 },
        path: ["ADBE Effect Parade", "Levels"],
        maxDepth: 3
      });
      expect(described.tree.children[0].unreadable).toBe(true);
      expect(described.tree.children[0].valueType).toBe("CUSTOM_VALUE");
    });

    it("ae_set_effect_property, ae_set_property, and ae_add_effect return clear structured errors on CUSTOM_VALUE and NO_VALUE suggesting ae_apply_preset", () => {
      const env = createMockJsxSandbox();

      // ae_set_effect_property -> CUSTOM_VALUE
      let caughtCustom: any = null;
      try {
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Levels",
          property: "Histogram",
          value: 50
        });
      } catch (err) {
        caughtCustom = err;
      }
      expect(caughtCustom).toBeTruthy();
      expect(caughtCustom.name).toBe("UnsupportedPropertyValueTypeError");
      expect(caughtCustom.valueType).toBe("CUSTOM_VALUE");
      expect(caughtCustom.suggestion).toBe("ae_apply_preset");
      expect(caughtCustom.message).toMatch(/CUSTOM_VALUE/);
      expect(caughtCustom.message).toMatch(/ae_apply_preset/);

      // ae_set_effect_property -> NO_VALUE
      let caughtNoVal: any = null;
      try {
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Levels",
          property: "Compositing Header",
          value: 1
        });
      } catch (err) {
        caughtNoVal = err;
      }
      expect(caughtNoVal).toBeTruthy();
      expect(caughtNoVal.name).toBe("UnsupportedPropertyValueTypeError");
      expect(caughtNoVal.valueType).toBe("NO_VALUE");
      expect(caughtNoVal.message).toMatch(/NO_VALUE/);
      expect(caughtNoVal.message).toMatch(/ae_apply_preset/);

      // ae_set_property -> CUSTOM_VALUE
      expect(() =>
        env.handlers.ae_set_property({
          layerRef: { layerIndex: 1 },
          path: ["ADBE Effect Parade", "Levels", "Histogram"],
          value: [0, 1]
        })
      ).toThrow(/CUSTOM_VALUE.*ae_apply_preset/i);

      // ae_set_property -> NO_VALUE
      expect(() =>
        env.handlers.ae_set_property({
          layerRef: { layerIndex: 1 },
          path: ["ADBE Effect Parade", "Levels", "Compositing Header"],
          value: 0
        })
      ).toThrow(/NO_VALUE.*ae_apply_preset/i);

      // ae_add_effect with CUSTOM_VALUE initial property
      expect(() =>
        env.handlers.ae_add_effect({
          layerRef: { layerIndex: 1 },
          effect: "ADBE CurvesCustom",
          properties: { Curves: 100 }
        })
      ).toThrow(/CUSTOM_VALUE.*ae_apply_preset/i);
    });

    it("cleanly reads and writes LAYER_INDEX and MASK_INDEX properties (1-based integer index, 0 = None) with validation", () => {
      const env = createMockJsxSandbox({ maskCount: 2 });

      // LAYER_INDEX: set to 0 (None)
      const setLayerNone = env.handlers.ae_set_effect_property({
        layerRef: { layerIndex: 1 },
        effect: "Displacement Map",
        property: "Displacement Map Layer",
        value: 0
      });
      expect(setLayerNone).toMatchObject({
        effectName: "Displacement Map",
        propertyName: "Displacement Map Layer",
        value: 0,
        valueType: "LAYER_INDEX",
        verified: { ok: true, checked: 1, mismatches: [] }
      });

      // LAYER_INDEX: set to 1 (1-based layer index) via ae_set_property
      const setLayer1 = env.handlers.ae_set_property({
        layerRef: { layerIndex: 1 },
        path: ["ADBE Effect Parade", "Displacement Map", "Displacement Map Layer"],
        value: 1
      });
      expect(setLayer1.value).toBe(1);
      expect(setLayer1.valueType).toBe("LAYER_INDEX");

      // LAYER_INDEX: accepts "none" -> 0 and numeric string "2" -> 2
      const setLayerStr = env.handlers.ae_set_effect_property({
        layerRef: { layerIndex: 1 },
        effect: "Displacement Map",
        property: "Displacement Map Layer",
        value: "2"
      });
      expect(setLayerStr.value).toBe(2);

      const setLayerNoneStr = env.handlers.ae_set_effect_property({
        layerRef: { layerIndex: 1 },
        effect: "Displacement Map",
        property: "Displacement Map Layer",
        value: "none"
      });
      expect(setLayerNoneStr.value).toBe(0);

      // LAYER_INDEX: rejects negative, float, boolean, non-numeric string, out-of-range (> comp.numLayers=2)
      expect(() =>
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Displacement Map",
          property: "Displacement Map Layer",
          value: -1
        })
      ).toThrow(/non-negative integer/i);

      expect(() =>
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Displacement Map",
          property: "Displacement Map Layer",
          value: 1.5
        })
      ).toThrow(/non-negative integer/i);

      expect(() =>
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Displacement Map",
          property: "Displacement Map Layer",
          value: true
        })
      ).toThrow(/not a boolean/i);

      expect(() =>
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Displacement Map",
          property: "Displacement Map Layer",
          value: 5
        })
      ).toThrow(/out of range/i);

      // MASK_INDEX: set to 2 (valid), then 0 (None)
      const setMask2 = env.handlers.ae_set_effect_property({
        layerRef: { layerIndex: 1 },
        effect: "Displacement Map",
        property: "Path Mask",
        value: 2
      });
      expect(setMask2).toMatchObject({
        effectName: "Displacement Map",
        propertyName: "Path Mask",
        value: 2,
        valueType: "MASK_INDEX",
        verified: { ok: true, checked: 1, mismatches: [] }
      });

      const setMask0 = env.handlers.ae_set_effect_property({
        layerRef: { layerIndex: 1 },
        effect: "Displacement Map",
        property: "Path Mask",
        value: 0
      });
      expect(setMask0.value).toBe(0);

      // MASK_INDEX: rejects out-of-range (> maskCount=2) and float
      expect(() =>
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Displacement Map",
          property: "Path Mask",
          value: 3
        })
      ).toThrow(/out of range/i);

      expect(() =>
        env.handlers.ae_set_effect_property({
          layerRef: { layerIndex: 1 },
          effect: "Displacement Map",
          property: "Path Mask",
          value: 0.5
        })
      ).toThrow(/non-negative integer/i);

      // ae_add_effect initializes LAYER_INDEX & MASK_INDEX cleanly
      const added = env.handlers.ae_add_effect({
        layerRef: { layerIndex: 1 },
        effect: "Custom Effect",
        properties: {
          "Layer Source": 2,
          "Mask Source": 1,
          Amount: 42
        }
      });
      expect(added.name).toBe("Custom Effect");
      const afterList = env.handlers.ae_list_layer_effects({ layerRef: { layerIndex: 1 } });
      const customFx = afterList[afterList.length - 1];
      expect(customFx.properties[0]).toMatchObject({ name: "Layer Source", value: 2, valueType: "LAYER_INDEX" });
      expect(customFx.properties[1]).toMatchObject({ name: "Mask Source", value: 1, valueType: "MASK_INDEX" });
      expect(customFx.properties[2]).toMatchObject({ name: "Amount", value: 42, valueType: "OneD" });
    });
  });
});
