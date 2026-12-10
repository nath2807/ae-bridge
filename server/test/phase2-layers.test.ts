import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const mockCallAE = vi.fn();

vi.mock("../src/bridge.js", () => ({
  callAE: (...args: any[]) => mockCallAE(...args)
}));

import { registerLayerTools } from "../src/tools/layers.js";
import { registerCompTools } from "../src/tools/comps.js";
import {
  getToolMetadata,
  resolveToolSurface,
  isToolAllowedInSurface
} from "../src/tools/toolsets.js";
import { getToolCatalog } from "../src/tools/registry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

// ---------------------------------------------------------------------------
// Lightweight After Effects ExtendScript VM Sandbox for JSX handler testing
// ---------------------------------------------------------------------------
interface UndoEvent {
  type: "begin" | "end";
  name?: string;
}

function createMockAEEnvironment(options: {
  aeVersion?: string;
  modernTrackMatte?: boolean;
} = {}) {
  const aeVersion = options.aeVersion ?? "24.5.0";
  const modernTrackMatte = options.modernTrackMatte ?? true;
  const undoLog: UndoEvent[] = [];

  const TrackMatteType = {
    NO_TRACK_MATTE: 5012,
    ALPHA: 5013,
    ALPHA_INVERTED: 5014,
    LUMA: 5015,
    LUMA_INVERTED: 5016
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

  const BlendingMode = {
    NORMAL: 5212,
    DISSOLVE: 5213,
    DARKEN: 5214,
    MULTIPLY: 5215,
    COLOR_BURN: 5216,
    CLASSIC_COLOR_BURN: 5217,
    LINEAR_BURN: 5218,
    DARKER_COLOR: 5219,
    ADD: 5220,
    LIGHTEN: 5221,
    SCREEN: 5222,
    COLOR_DODGE: 5223,
    CLASSIC_COLOR_DODGE: 5224,
    LINEAR_DODGE: 5225,
    LIGHTER_COLOR: 5226,
    OVERLAY: 5227,
    SOFT_LIGHT: 5228,
    HARD_LIGHT: 5229,
    VIVID_LIGHT: 5230,
    LINEAR_LIGHT: 5231,
    PIN_LIGHT: 5232,
    HARD_MIX: 5233,
    DIFFERENCE: 5234,
    EXCLUSION: 5235,
    SUBTRACT: 5236,
    DIVIDE: 5237,
    HUE: 5238,
    SATURATION: 5239,
    COLOR: 5240,
    LUMINOSITY: 5241
  };

  class MockProperty {
    name: string;
    matchName: string;
    propertyValueType: number;
    value: any;
    numKeys = 0;

    constructor(name: string, matchName: string, value: any, valueType = PropertyValueType.OneD) {
      this.name = name;
      this.matchName = matchName;
      this.value = value;
      this.propertyValueType = valueType;
    }

    setValue(v: any) {
      this.value = v;
    }
  }

  class MockPropertyGroup {
    name: string;
    matchName: string;
    canSetEnabled: boolean;
    enabled: boolean;
    children: Array<MockProperty | MockPropertyGroup>;

    constructor(
      name: string,
      matchName: string,
      canSetEnabled: boolean,
      enabled: boolean,
      children: Array<MockProperty | MockPropertyGroup> = []
    ) {
      this.name = name;
      this.matchName = matchName;
      this.canSetEnabled = canSetEnabled;
      this.enabled = enabled;
      this.children = children;
    }

    get numProperties() {
      return this.children.length;
    }

    property(key: string | number): any {
      if (typeof key === "number") {
        return this.children[key - 1] ?? null;
      }
      return (
        this.children.find((c) => c.matchName === key || c.name === key) ?? null
      );
    }
  }

  class SolidSource {}
  class FootageItem {
    mainSource: any = new SolidSource();
  }
  class FolderItem {}
  class TextLayer {}
  class ShapeLayer {}
  class LightLayer {}

  class Layer {
    index: number;
    name: string;
    containingComp: CompItem;
    enabled = true;
    solo = false;
    locked = false;
    shy = false;
    threeDLayer = false;
    label = 1;
    inPoint = 0;
    outPoint = 10;
    startTime = 0;
    parent: any = null;
    parentJumpCalls: Array<any> = [];
    private propMap = new Map<string, any>();

    constructor(index: number, name: string, comp: CompItem) {
      this.index = index;
      this.name = name;
      this.containingComp = comp;
    }

    setParentWithJump(newParent: any) {
      this.parentJumpCalls.push(newParent);
      this.parent = newParent;
    }

    setPropertyGroup(matchName: string, group: MockPropertyGroup) {
      this.propMap.set(matchName, group);
    }

    property(key: string) {
      return this.propMap.get(key) ?? null;
    }
  }

  class CameraLayer extends Layer {}

  class AVLayer extends Layer {
    source: any = new FootageItem();
    nullLayer = false;
    adjustmentLayer = false;
    motionBlur = false;
    guideLayer = false;
    collapseTransformation = false;
    canSetCollapseTransformation = true;
    audioEnabled = true;
    blendingMode = BlendingMode.NORMAL;
    trackMatteType: number = TrackMatteType.NO_TRACK_MATTE;
    private _trackMatteLayer: AVLayer | null = null;

    constructor(index: number, name: string, comp: CompItem) {
      super(index, name, comp);
      if (modernTrackMatte) {
        Object.defineProperty(this, "trackMatteLayer", {
          get: () => this._trackMatteLayer,
          enumerable: true,
          configurable: true
        });
        (this as any).setTrackMatte = (matteLayer: AVLayer | null, tmType: number) => {
          this._trackMatteLayer = matteLayer;
          this.trackMatteType = matteLayer ? tmType : TrackMatteType.NO_TRACK_MATTE;
        };
        (this as any).removeTrackMatte = () => {
          this._trackMatteLayer = null;
          this.trackMatteType = TrackMatteType.NO_TRACK_MATTE;
        };
      }
    }
  }

  class CompItem {
    id: number;
    name: string;
    width = 1920;
    height = 1080;
    duration = 10;
    frameRate = 30;
    pixelAspect = 1;
    bgColor = [0, 0, 0];
    workAreaStart = 0;
    workAreaDuration = 10;
    hideShyLayers = false;
    motionBlur = false;
    frameBlending = false;
    draft3d = false;
    resolutionFactor: [number, number] = [1, 1];
    _layers: Layer[] = [];
    precomposeCalls: Array<{ indices: number[]; name: string; moveAllAttributes: boolean }> = [];

    layers: any;

    constructor(id: number, name: string) {
      this.id = id;
      this.name = name;
      this.layers = {
        precompose: (indices: number[], preName: string, moveAllAttributes: boolean) => {
          if (!moveAllAttributes && indices.length > 1) {
            throw new Error("AE native error: precompose moveAllAttributes=false requires single layer");
          }
          this.precomposeCalls.push({ indices, name: preName, moveAllAttributes });
          const created = new CompItem(99, preName);
          created.width = this.width;
          created.height = this.height;
          created.duration = this.duration;
          created.frameRate = this.frameRate;
          return created;
        }
      };
    }

    get numLayers() {
      return this._layers.length;
    }

    layer(idx: number) {
      return this._layers[idx - 1];
    }

    addMockLayer(layer: Layer) {
      this._layers.push(layer);
      layer.index = this._layers.length;
      return layer;
    }
  }

  const mainComp = new CompItem(101, "MainComp");
  const matteSource = mainComp.addMockLayer(new AVLayer(1, "Matte Shape", mainComp)) as AVLayer;
  const heroLayer = mainComp.addMockLayer(new AVLayer(2, "Hero Footage", mainComp)) as AVLayer;
  const thirdLayer = mainComp.addMockLayer(new AVLayer(3, "Overlay", mainComp)) as AVLayer;
  const fourthLayer = mainComp.addMockLayer(new AVLayer(4, "Distant Matte", mainComp)) as AVLayer;
  const cameraLayer = mainComp.addMockLayer(new CameraLayer(5, "Main Camera", mainComp)) as CameraLayer;

  // Attach ADBE Layer Styles to heroLayer: dropShadow and stroke are present; satin/outerGlow etc. are absent placeholders
  const dropShadowGroup = new MockPropertyGroup("Drop Shadow", "dropShadow/enabled", true, true, [
    new MockProperty("Blend Mode", "dropShadow/mode2", 1, PropertyValueType.OneD),
    new MockProperty("Color", "dropShadow/color", [0, 0, 0, 1], PropertyValueType.COLOR),
    new MockProperty("Opacity", "dropShadow/opacity", 75, PropertyValueType.OneD),
    new MockProperty("Angle", "dropShadow/localLightingAngle", 120, PropertyValueType.OneD),
    new MockProperty("Distance", "dropShadow/distance", 5, PropertyValueType.OneD),
    new MockProperty("Spread", "dropShadow/chokeMatte", 0, PropertyValueType.OneD),
    new MockProperty("Size", "dropShadow/blur", 10, PropertyValueType.OneD),
    new MockProperty("Noise", "dropShadow/noise", 0, PropertyValueType.OneD)
  ]);

  const strokeGroup = new MockPropertyGroup("Stroke", "frameFX/enabled", true, false, [
    new MockProperty("Color", "frameFX/color", [1, 0, 0, 1], PropertyValueType.COLOR),
    new MockProperty("Size", "frameFX/size", 3, PropertyValueType.OneD),
    new MockProperty("Opacity", "frameFX/opacity", 100, PropertyValueType.OneD),
    new MockProperty("Position", "frameFX/style", 1, PropertyValueType.OneD)
  ]);

  const gradientGroup = new MockPropertyGroup("Gradient Overlay", "gradientFill/enabled", true, true, [
    new MockProperty("Opacity", "gradientFill/opacity", 100, PropertyValueType.OneD),
    new MockProperty("Colors", "gradientFill/colors", null, PropertyValueType.CUSTOM_VALUE),
    new MockProperty("Angle", "gradientFill/angle", 90, PropertyValueType.OneD)
  ]);

  // Absent styles exist as placeholder groups with canSetEnabled = false (matching real AE behavior)
  const absentSatin = new MockPropertyGroup("Satin", "chromeFX/enabled", false, false, []);
  const absentOuterGlow = new MockPropertyGroup("Outer Glow", "outerGlow/enabled", false, false, []);
  const absentColorOverlay = new MockPropertyGroup("Color Overlay", "solidFill/enabled", false, false, []);

  const stylesRoot = new MockPropertyGroup("Layer Styles", "ADBE Layer Styles", true, true, [
    dropShadowGroup,
    strokeGroup,
    gradientGroup,
    absentSatin,
    absentOuterGlow,
    absentColorOverlay
  ]);
  heroLayer.setPropertyGroup("ADBE Layer Styles", stylesRoot);

  // Layer with NO styles applied at all
  const emptyStylesRoot = new MockPropertyGroup("Layer Styles", "ADBE Layer Styles", false, false, [
    new MockPropertyGroup("Drop Shadow", "dropShadow/enabled", false, false, [])
  ]);
  thirdLayer.setPropertyGroup("ADBE Layer Styles", emptyStylesRoot);

  const itemsList: any[] = [null, mainComp];
  const app = {
    version: aeVersion,
    project: {
      numItems: 1,
      items: itemsList,
      activeItem: mainComp,
      rootFolder: new FolderItem()
    },
    beginUndoGroup: (name: string) => {
      undoLog.push({ type: "begin", name });
    },
    endUndoGroup: () => {
      undoLog.push({ type: "end" });
    }
  };

  const sandbox: any = {
    $: { global: {} as any },
    app,
    CompItem,
    AVLayer,
    CameraLayer,
    LightLayer,
    ShapeLayer,
    TextLayer,
    FootageItem,
    SolidSource,
    FolderItem,
    TrackMatteType,
    PropertyValueType,
    BlendingMode,
    Error,
    Number,
    String,
    Boolean,
    Math,
    Array,
    Object,
    RegExp,
    parseInt,
    isNaN
  };
  sandbox.$.global = sandbox;
  sandbox.aeBridge = { handlers: {} };

  const ctx = vm.createContext(sandbox);
  const jsxFiles = [
    path.join(REPO_ROOT, "cep-panel/jsx/lib/helpers.jsx"),
    path.join(REPO_ROOT, "cep-panel/jsx/tools/layers.jsx"),
    path.join(REPO_ROOT, "cep-panel/jsx/tools/comps.jsx")
  ];
  for (const filePath of jsxFiles) {
    const code = fs.readFileSync(filePath, "utf-8");
    vm.runInContext(code, ctx, { filename: filePath });
  }

  return {
    handlers: sandbox.aeBridge.handlers as Record<string, (params: any) => any>,
    undoLog,
    mainComp,
    layers: { matteSource, heroLayer, thirdLayer, fourthLayer, cameraLayer },
    TrackMatteType
  };
}

// ---------------------------------------------------------------------------
// Test Suite
// ---------------------------------------------------------------------------
describe("Phase 2 Layers & Compositions", () => {
  let server: McpServer;
  let client: Client;

  beforeEach(async () => {
    mockCallAE.mockReset();
    server = new McpServer({ name: "phase2-layers-test", version: "1.3.0" });
    registerLayerTools(server);
    registerCompTools(server);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);

    client = new Client({ name: "phase2-test-client", version: "1.0.0" }, { capabilities: {} });
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
  });

  describe("1. Registry, Toolsets & Backwards Compatibility", () => {
    it("registers new tools in TOOL_METADATA under toolset 'layers' with accurate safety metadata", () => {
      const tmMeta = getToolMetadata("ae_set_track_matte");
      expect(tmMeta).toEqual({
        toolset: "layers",
        readOnly: false,
        access: "mutating",
        destructive: false
      });

      const getStylesMeta = getToolMetadata("ae_get_layer_styles");
      expect(getStylesMeta).toEqual({
        toolset: "layers",
        readOnly: true,
        access: "readOnly",
        destructive: false
      });

      const setStyleMeta = getToolMetadata("ae_set_layer_style");
      expect(setStyleMeta).toEqual({
        toolset: "layers",
        readOnly: false,
        access: "mutating",
        destructive: false
      });

      const layersOnly = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "layers" });
      expect(isToolAllowedInSurface("ae_set_track_matte", layersOnly)).toBe(true);
      expect(isToolAllowedInSurface("ae_get_layer_styles", layersOnly)).toBe(true);
      expect(isToolAllowedInSurface("ae_set_layer_style", layersOnly)).toBe(true);
    });

    it("preserves backwards compatibility on extended tools (only optional parameters added)", () => {
      const catalog = getToolCatalog();
      const updateLayer = catalog.find((t) => t.name === "ae_update_layer");
      expect(updateLayer).toBeDefined();
      const updateLayerRequired = updateLayer!.params.filter((p) => p.required).map((p) => p.name);
      expect(updateLayerRequired).toEqual(["layerRef"]);

      for (const optField of [
        "motionBlur",
        "guideLayer",
        "collapseTransformation",
        "adjustmentLayer",
        "audioEnabled",
        "parentWithJump",
        "parentLayerRef"
      ]) {
        const param = updateLayer!.params.find((p) => p.name === optField);
        expect(param, `Expected optional param '${optField}' on ae_update_layer`).toBeDefined();
        expect(param!.required).toBe(false);
      }

      const updateComp = catalog.find((t) => t.name === "ae_update_comp");
      expect(updateComp).toBeDefined();
      const updateCompRequired = updateComp!.params.filter((p) => p.required).map((p) => p.name);
      expect(updateCompRequired).toEqual([]);

      for (const optField of [
        "hideShyLayers",
        "motionBlur",
        "frameBlending",
        "draft3d",
        "resolutionFactor"
      ]) {
        const param = updateComp!.params.find((p) => p.name === optField);
        expect(param, `Expected optional param '${optField}' on ae_update_comp`).toBeDefined();
        expect(param!.required).toBe(false);
      }
    });
  });

  describe("2. MCP Tool Schemas & Mocked Dispatcher Dispatch", () => {
    it("ae_set_track_matte validates matteType enum and dispatches JSON params to callAE", async () => {
      mockCallAE.mockResolvedValueOnce({
        compId: 101,
        compName: "MainComp",
        layerIndex: 2,
        layerName: "Hero Footage",
        trackMatteType: "ALPHA",
        trackMatteLayerIndex: 4,
        trackMatteLayerName: "Distant Matte",
        usedSelectableApi: true
      });

      const res: any = await client.callTool({
        name: "ae_set_track_matte",
        arguments: {
          layerRef: { layerIndex: 2 },
          matteType: "ALPHA",
          matteLayerRef: { layerIndex: 4 }
        }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledTimes(1);
      expect(mockCallAE).toHaveBeenCalledWith("ae_set_track_matte", {
        layerRef: { layerIndex: 2 },
        matteType: "ALPHA",
        matteLayerRef: { layerIndex: 4 }
      });

      const parsed = JSON.parse(res.content[0].text);
      expect(parsed.trackMatteType).toBe("ALPHA");
      expect(parsed.trackMatteLayerIndex).toBe(4);
    });

    it("ae_set_track_matte rejects invalid matteType at Zod schema layer", async () => {
      const invalidRes: any = await client.callTool({
        name: "ae_set_track_matte",
        arguments: {
          layerRef: { layerIndex: 2 },
          matteType: "BOGUS_MATTE"
        }
      });
      expect(invalidRes.isError).toBe(true);
      expect(invalidRes.content[0].text).toMatch(/Input validation error.*matteType/i);
      expect(mockCallAE).not.toHaveBeenCalled();
    });

    it("ae_update_layer accepts new optional switches and parentWithJump", async () => {
      mockCallAE.mockResolvedValueOnce({
        index: 2,
        name: "Hero Footage",
        motionBlur: true,
        guideLayer: true,
        collapseTransformation: true,
        adjustmentLayer: false,
        audioEnabled: false,
        parentIndex: 1
      });

      const res: any = await client.callTool({
        name: "ae_update_layer",
        arguments: {
          layerRef: { layerIndex: 2 },
          motionBlur: true,
          guideLayer: true,
          collapseTransformation: true,
          adjustmentLayer: false,
          audioEnabled: false,
          parentLayerRef: { layerIndex: 1 },
          parentWithJump: true
        }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_update_layer", {
        layerRef: { layerIndex: 2 },
        motionBlur: true,
        guideLayer: true,
        collapseTransformation: true,
        adjustmentLayer: false,
        audioEnabled: false,
        parentLayerRef: { layerIndex: 1 },
        parentWithJump: true
      });
    });

    it("ae_update_comp validates resolutionFactor tuple and dispatches new comp switches", async () => {
      mockCallAE.mockResolvedValueOnce({
        id: 101,
        name: "MainComp",
        hideShyLayers: true,
        motionBlur: true,
        frameBlending: true,
        draft3d: true,
        resolutionFactor: [2, 2]
      });

      const res: any = await client.callTool({
        name: "ae_update_comp",
        arguments: {
          hideShyLayers: true,
          motionBlur: true,
          frameBlending: true,
          draft3d: true,
          resolutionFactor: [2, 2]
        }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_update_comp", {
        hideShyLayers: true,
        motionBlur: true,
        frameBlending: true,
        draft3d: true,
        resolutionFactor: [2, 2]
      });

      // Invalid resolutionFactor values must be rejected by Zod
      const badZero: any = await client.callTool({
        name: "ae_update_comp",
        arguments: { resolutionFactor: [0, 2] }
      });
      expect(badZero.isError).toBe(true);
      expect(badZero.content[0].text).toMatch(/Input validation error.*resolutionFactor/i);

      const badLength: any = await client.callTool({
        name: "ae_update_comp",
        arguments: { resolutionFactor: [2, 2, 2] }
      });
      expect(badLength.isError).toBe(true);
      expect(badLength.content[0].text).toMatch(/Input validation error.*resolutionFactor/i);
      expect(mockCallAE).toHaveBeenCalledTimes(1);
    });

    it("ae_get_layer_styles and ae_set_layer_style validate schemas and guard empty updates", async () => {
      mockCallAE.mockResolvedValueOnce({
        compId: 101,
        layerIndex: 2,
        hasLayerStyles: true,
        styles: [{ style: "dropShadow", enabled: true, properties: [] }]
      });

      const getRes: any = await client.callTool({
        name: "ae_get_layer_styles",
        arguments: { layerRef: { layerIndex: 2 } }
      });
      expect(getRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_get_layer_styles", {
        layerRef: { layerIndex: 2 }
      });

      // Invalid style enum rejected by Zod
      const badStyle: any = await client.callTool({
        name: "ae_get_layer_styles",
        arguments: { layerRef: { layerIndex: 2 }, style: "nonExistentStyle" }
      });
      expect(badStyle.isError).toBe(true);
      expect(badStyle.content[0].text).toMatch(/Input validation error.*style/i);

      // Empty update (neither enabled nor properties) returns validation error without dispatching
      mockCallAE.mockClear();
      const emptyUpdateRes: any = await client.callTool({
        name: "ae_set_layer_style",
        arguments: { layerRef: { layerIndex: 2 }, style: "dropShadow" }
      });
      expect(emptyUpdateRes.isError).toBe(true);
      expect(emptyUpdateRes.content[0].text).toMatch(/Validation error/i);
      expect(mockCallAE).not.toHaveBeenCalled();

      // Valid update dispatches cleanly
      mockCallAE.mockResolvedValueOnce({
        style: "dropShadow",
        enabled: true,
        updatedProperties: [{ key: "opacity", value: 60 }]
      });
      const setRes: any = await client.callTool({
        name: "ae_set_layer_style",
        arguments: {
          layerRef: { layerIndex: 2 },
          style: "dropShadow",
          enabled: true,
          properties: { color: "#112233", opacity: 60 }
        }
      });
      expect(setRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_set_layer_style", {
        layerRef: { layerIndex: 2 },
        style: "dropShadow",
        enabled: true,
        properties: { color: "#112233", opacity: 60 }
      });
    });

    it("ae_precompose blocks moveAllAttributes=false with multiple layers before calling AE", async () => {
      const errRes: any = await client.callTool({
        name: "ae_precompose",
        arguments: {
          layerRefs: [{ layerIndex: 1 }, { layerIndex: 2 }],
          name: "MultiPrecomp",
          moveAllAttributes: false
        }
      });
      expect(errRes.isError).toBe(true);
      expect(errRes.content[0].text).toMatch(/moveAllAttributes=false.*single layer/i);
      expect(mockCallAE).not.toHaveBeenCalled();

      // Single layer with moveAllAttributes=false is allowed
      mockCallAE.mockResolvedValueOnce({ id: 99, name: "SinglePrecomp", numLayers: 1 });
      const okSingle: any = await client.callTool({
        name: "ae_precompose",
        arguments: {
          layerRefs: [{ layerIndex: 1 }],
          name: "SinglePrecomp",
          moveAllAttributes: false
        }
      });
      expect(okSingle.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledTimes(1);

      // Multiple layers with moveAllAttributes=true is allowed
      mockCallAE.mockResolvedValueOnce({ id: 100, name: "MultiMovePrecomp", numLayers: 2 });
      const okMulti: any = await client.callTool({
        name: "ae_precompose",
        arguments: {
          layerRefs: [{ layerIndex: 1 }, { layerIndex: 2 }],
          name: "MultiMovePrecomp",
          moveAllAttributes: true
        }
      });
      expect(okMulti.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledTimes(2);
    });
  });

  describe("3. ExtendScript JSX Handlers (Simulated AE DOM)", () => {
    it("ae_set_track_matte (AE 23.0+): selects arbitrary matte layer, removes matte, and wraps undo group", () => {
      const env = createMockAEEnvironment({ aeVersion: "24.5.0", modernTrackMatte: true });

      // Set non-adjacent layer 4 as LUMA_INVERTED matte for layer 2
      const setRes = env.handlers.ae_set_track_matte({
        layerRef: { layerIndex: 2 },
        matteType: "LUMA_INVERTED",
        matteLayerRef: { layerIndex: 4 }
      });

      expect(setRes).toMatchObject({
        compId: 101,
        compName: "MainComp",
        layerIndex: 2,
        layerName: "Hero Footage",
        trackMatteType: "LUMA_INVERTED",
        trackMatteLayerIndex: 4,
        trackMatteLayerName: "Distant Matte",
        usedSelectableApi: true,
        verified: { ok: true, checked: 2, mismatches: [] }
      });
      expect(env.undoLog).toEqual([
        { type: "begin", name: "AE Bridge: ae_set_track_matte" },
        { type: "end" }
      ]);

      // Verify ae_list_layers exposes additive trackMatte fields
      const listed = env.handlers.ae_list_layers({});
      expect(listed[1].trackMatteType).toBe("LUMA_INVERTED");
      expect(listed[1].trackMatteLayerIndex).toBe(4);
      expect(listed[1].trackMatteLayerName).toBe("Distant Matte");
      expect(listed[0].trackMatteType).toBe("NONE");
      expect(listed[0].trackMatteLayerIndex).toBeNull();
      expect(listed[0].trackMatteLayerName).toBeNull();

      // Remove matte via NONE -> removeTrackMatte()
      const rmRes = env.handlers.ae_set_track_matte({
        layerRef: { layerIndex: 2 },
        matteType: "NONE"
      });
      expect(rmRes.trackMatteType).toBe("NONE");
      expect(rmRes.trackMatteLayerIndex).toBeNull();
      expect(rmRes.trackMatteLayerName).toBeNull();
    });

    it("ae_set_track_matte (AE < 23.0): rejects non-adjacent matteLayerRef cleanly and supports legacy adjacent matte", () => {
      const env = createMockAEEnvironment({ aeVersion: "22.6.0", modernTrackMatte: false });

      // Non-adjacent layer 4 on layer 2 -> clear unsupported version error + balanced undo group
      expect(() =>
        env.handlers.ae_set_track_matte({
          layerRef: { layerIndex: 2 },
          matteType: "ALPHA",
          matteLayerRef: { layerIndex: 4 }
        })
      ).toThrow("unsupported in AE 22.6.0: arbitrary track matte layer selection requires AE 23.0+");
      expect(env.undoLog).toEqual([
        { type: "begin", name: "AE Bridge: ae_set_track_matte" },
        { type: "end" }
      ]);

      // Adjacent layer 1 (directly above layer 2) succeeds via legacy trackMatteType
      const legacyRes = env.handlers.ae_set_track_matte({
        layerRef: { layerIndex: 2 },
        matteType: "ALPHA_INVERTED",
        matteLayerRef: { layerIndex: 1 }
      });
      expect(legacyRes.trackMatteType).toBe("ALPHA_INVERTED");
      expect(legacyRes.trackMatteLayerIndex).toBe(1);
      expect(legacyRes.trackMatteLayerName).toBe("Matte Shape");
      expect(legacyRes.usedSelectableApi).toBe(false);

      // Verify ae_list_layers legacy fallback reports adjacent matte layer
      const listed = env.handlers.ae_list_layers({});
      expect(listed[1].trackMatteType).toBe("ALPHA_INVERTED");
      expect(listed[1].trackMatteLayerIndex).toBe(1);
      expect(listed[1].trackMatteLayerName).toBe("Matte Shape");
    });

    it("ae_update_layer sets AVLayer switches, guards canSetCollapseTransformation, and supports setParentWithJump", () => {
      const env = createMockAEEnvironment();

      const res = env.handlers.ae_update_layer({
        layerRef: { layerIndex: 2 },
        motionBlur: true,
        guideLayer: true,
        collapseTransformation: true,
        adjustmentLayer: true,
        audioEnabled: false,
        parentLayerRef: { layerIndex: 1 },
        parentWithJump: true
      });

      expect(res.motionBlur).toBe(true);
      expect(res.guideLayer).toBe(true);
      expect(res.collapseTransformation).toBe(true);
      expect(res.adjustmentLayer).toBe(true);
      expect(res.audioEnabled).toBe(false);
      expect(res.parentIndex).toBe(1);
      expect(env.layers.heroLayer.parentJumpCalls).toEqual([env.layers.matteSource]);
      expect(env.undoLog).toEqual([
        { type: "begin", name: "AE Bridge: ae_update_layer" },
        { type: "end" }
      ]);

      // Guard when canSetCollapseTransformation is false
      env.layers.heroLayer.canSetCollapseTransformation = false;
      expect(() =>
        env.handlers.ae_update_layer({
          layerRef: { layerIndex: 2 },
          collapseTransformation: false
        })
      ).toThrow(/canSetCollapseTransformation is false/i);

      // Guard AVLayer-only switches on CameraLayer
      expect(() =>
        env.handlers.ae_update_layer({
          layerRef: { layerIndex: 5 },
          motionBlur: true
        })
      ).toThrow(/only supported on AVLayer/i);
    });

    it("ae_update_comp & ae_get_comp update and return hideShyLayers, motionBlur, frameBlending, draft3d, resolutionFactor", () => {
      const env = createMockAEEnvironment();

      const updated = env.handlers.ae_update_comp({
        hideShyLayers: true,
        motionBlur: true,
        frameBlending: true,
        draft3d: true,
        resolutionFactor: [2, 2]
      });

      expect(updated.hideShyLayers).toBe(true);
      expect(updated.motionBlur).toBe(true);
      expect(updated.frameBlending).toBe(true);
      expect(updated.draft3d).toBe(true);
      expect(updated.resolutionFactor).toEqual([2, 2]);
      expect(env.undoLog).toEqual([
        { type: "begin", name: "AE Bridge: ae_update_comp" },
        { type: "end" }
      ]);

      const fetched = env.handlers.ae_get_comp({});
      expect(fetched.hideShyLayers).toBe(true);
      expect(fetched.motionBlur).toBe(true);
      expect(fetched.frameBlending).toBe(true);
      expect(fetched.draft3d).toBe(true);
      expect(fetched.resolutionFactor).toEqual([2, 2]);
    });

    it("ae_get_layer_styles & ae_set_layer_style read/update present styles and error clearly on absent styles", () => {
      const env = createMockAEEnvironment();

      // List all present styles on heroLayer (only dropShadow, stroke, gradientOverlay have canSetEnabled=true)
      const allStyles = env.handlers.ae_get_layer_styles({ layerRef: { layerIndex: 2 } });
      expect(allStyles.hasLayerStyles).toBe(true);
      expect(allStyles.styles.map((s: any) => s.style)).toEqual([
        "dropShadow",
        "gradientOverlay",
        "stroke"
      ]);
      // No undo group opened for read-only tool
      expect(env.undoLog).toEqual([]);

      // Verify CUSTOM_VALUE property is safely reported as editable: false
      const gradStyle = allStyles.styles.find((s: any) => s.style === "gradientOverlay");
      const colorsProp = gradStyle.properties.find((p: any) => p.matchName === "gradientFill/colors");
      expect(colorsProp.editable).toBe(false);
      expect(colorsProp.value).toBeNull();

      // Update dropShadow via aliases + hex color conversion
      const updated = env.handlers.ae_set_layer_style({
        layerRef: { layerIndex: 2 },
        style: "dropShadow",
        enabled: true,
        properties: {
          color: "#FF0000",
          opacity: 50,
          distance: 14,
          blur: 24
        }
      });
      expect(updated.style).toBe("dropShadow");
      expect(updated.enabled).toBe(true);
      const colorUpdate = updated.updatedProperties.find((p: any) => p.key === "color");
      expect(colorUpdate.value).toEqual([1, 0, 0]);
      const blurUpdate = updated.updatedProperties.find((p: any) => p.key === "blur");
      expect(blurUpdate.matchName).toBe("dropShadow/blur");
      expect(blurUpdate.value).toBe(24);
      expect(env.undoLog).toEqual([
        { type: "begin", name: "AE Bridge: ae_set_layer_style" },
        { type: "end" }
      ]);

      // Absent style ('satin') must return clear addProperty / ae_apply_preset error (never fake it)
      expect(() =>
        env.handlers.ae_set_layer_style({
          layerRef: { layerIndex: 2 },
          style: "satin",
          enabled: true
        })
      ).toThrow(/addProperty\(\).*ADBE Layer Styles.*ae_apply_preset/i);

      expect(() =>
        env.handlers.ae_get_layer_styles({
          layerRef: { layerIndex: 3 },
          style: "dropShadow"
        })
      ).toThrow(/addProperty\(\).*ADBE Layer Styles.*ae_apply_preset/i);

      // Attempting to set CUSTOM_VALUE property throws clear error
      expect(() =>
        env.handlers.ae_set_layer_style({
          layerRef: { layerIndex: 2 },
          style: "gradientOverlay",
          properties: { "gradientFill/colors": [1, 0, 0] }
        })
      ).toThrow(/custom\/non-scriptable PropertyValueType/i);
    });

    it("ae_precompose JSX handler enforces moveAllAttributes=false single-layer guard with balanced undo group", () => {
      const env = createMockAEEnvironment();

      expect(() =>
        env.handlers.ae_precompose({
          layerRefs: [{ layerIndex: 1 }, { layerIndex: 2 }],
          name: "BadPrecomp",
          moveAllAttributes: false
        })
      ).toThrow(/moveAllAttributes=false.*single layer/i);

      expect(env.undoLog).toEqual([
        { type: "begin", name: "AE Bridge: ae_precompose" },
        { type: "end" }
      ]);
      expect(env.mainComp.precomposeCalls).toHaveLength(0);

      // Single layer with moveAllAttributes=false succeeds
      const single = env.handlers.ae_precompose({
        layerRefs: [{ layerIndex: 2 }],
        name: "GoodSinglePrecomp",
        moveAllAttributes: false
      });
      expect(single.name).toBe("GoodSinglePrecomp");
      expect(env.mainComp.precomposeCalls).toHaveLength(1);
      expect(env.mainComp.precomposeCalls[0]).toEqual({
        indices: [2],
        name: "GoodSinglePrecomp",
        moveAllAttributes: false
      });
    });
  });
});
