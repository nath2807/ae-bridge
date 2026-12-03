import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

vi.mock("../src/bridge.js", () => ({
  callAE: vi.fn()
}));

import { callAE } from "../src/bridge.js";
import { registerCameraTools } from "../src/tools/camera.js";
import { registerScene3dTools } from "../src/tools/scene3d.js";
import { registerLightingTools } from "../src/tools/lighting.js";
import { registerBlenderAETools } from "../src/tools/blenderAE.js";
import {
  TOOL_METADATA,
  getToolMetadata,
  resolveToolSurface,
  createToolSurfaceFilter
} from "../src/tools/toolsets.js";
import { TOOL_MODULES, getToolCatalog } from "../src/tools/registry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const JSX_ROOT = path.join(REPO_ROOT, "cep-panel", "jsx");

const mockedCallAE = vi.mocked(callAE);

// ---------------------------------------------------------------------------
// Mock After Effects ExtendScript VM Harness
// ---------------------------------------------------------------------------

interface MockPropertyInit {
  name: string;
  matchName: string;
  value?: any;
  hidden?: boolean;
  canSetValue?: boolean;
  throwOnSet?: string;
}

class MockProperty {
  name: string;
  matchName: string;
  value: any;
  hidden: boolean;
  canSetValue: boolean;
  expression = "";
  throwOnSet?: string;

  constructor(init: MockPropertyInit) {
    this.name = init.name;
    this.matchName = init.matchName;
    this.value = init.value;
    this.hidden = init.hidden ?? false;
    this.canSetValue = init.canSetValue ?? true;
    this.throwOnSet = init.throwOnSet;
  }

  setValue(v: any) {
    if (this.throwOnSet) {
      throw new Error(this.throwOnSet);
    }
    if (!this.canSetValue) {
      throw new Error(`Property '${this.matchName}' is read-only`);
    }
    this.value = Array.isArray(v) ? [...v] : v;
  }
}

class MockPropertyGroup {
  name: string;
  matchName: string;
  children: Array<MockProperty | MockPropertyGroup> = [];

  constructor(name: string, matchName: string, children: Array<MockProperty | MockPropertyGroup> = []) {
    this.name = name;
    this.matchName = matchName;
    this.children = children;
  }

  get numProperties(): number {
    return this.children.length;
  }

  property(key: string | number): any {
    if (typeof key === "number") {
      return this.children[key - 1] ?? null;
    }
    for (const c of this.children) {
      if (c.matchName === key || c.name === key) {
        return c;
      }
    }
    return null;
  }

  addProperty(matchName: string): MockPropertyGroup {
    let added: MockPropertyGroup;
    if (matchName === "ADBE Camera Lens Blur") {
      added = new MockPropertyGroup("Camera Lens Blur", matchName, [
        new MockProperty({ name: "Blur Map", matchName: "ADBE Camera Lens Blur-0002", value: 0 }),
        new MockProperty({ name: "Blur Radius", matchName: "ADBE Camera Lens Blur-0001", value: 5 })
      ]);
    } else if (matchName === "ADBE Tint") {
      added = new MockPropertyGroup("Tint", matchName, [
        new MockProperty({ name: "Map White To", matchName: "ADBE Tint-0002", value: [1, 1, 1] })
      ]);
    } else {
      added = new MockPropertyGroup(matchName, matchName, []);
    }
    this.children.push(added);
    return added;
  }
}

interface SandboxOptions {
  aeVersion?: string;
  compRenderer?: string;
  renderers?: string[];
  hasEnvironmentLight?: boolean;
  hasLightSource?: boolean;
  hasSetTrackMatte?: boolean;
  hasLegacyTrackMatte?: boolean;
}

function createAeVmSandbox(opts: SandboxOptions = {}) {
  const aeVersion = opts.aeVersion ?? "24.3.0";
  const hasEnvironmentLight = opts.hasEnvironmentLight ?? true;
  const hasLightSource = opts.hasLightSource ?? true;
  const hasSetTrackMatte = opts.hasSetTrackMatte ?? true;
  const hasLegacyTrackMatte = opts.hasLegacyTrackMatte ?? true;

  const undoLog: Array<{ action: "begin" | "end"; name?: string }> = [];

  const AutoOrientType = {
    NO_AUTO_ORIENT: 4212,
    ALONG_PATH: 4213,
    CAMERA_OR_POINT_OF_INTEREST: 4214,
    CHARACTERS_TOWARD_CAMERA: 4215
  };

  const LightType: Record<string, number> = {
    PARALLEL: 4412,
    SPOT: 4413,
    POINT: 4414,
    AMBIENT: 4415
  };
  if (hasEnvironmentLight) {
    LightType.ENVIRONMENT = 4416;
  }

  const TrackMatteType = {
    NO_TRACK_MATTE: 5012,
    ALPHA: 5013,
    ALPHA_INVERTED: 5014,
    LUMA: 5015,
    LUMA_INVERTED: 5016
  };

  class SolidSource {}
  class FolderItem {
    id: number;
    name: string;
    constructor(id: number, name: string) {
      this.id = id;
      this.name = name;
    }
  }
  class FootageItem {
    id: number;
    name: string;
    duration = 10;
    mainSource: any;
    constructor(id: number, name: string, mainSource: any = {}) {
      this.id = id;
      this.name = name;
      this.mainSource = mainSource;
    }
  }

  class BaseLayer {
    name: string;
    comp: MockCompItem;
    enabled = true;
    threeDLayer = false;
    adjustmentLayer = false;
    nullLayer = false;
    inPoint = 0;
    outPoint = 10;
    startTime = 0;
    parent: BaseLayer | null = null;
    autoOrient: number = AutoOrientType.NO_AUTO_ORIENT;
    source: any = null;
    groups: Map<string, MockPropertyGroup> = new Map();
    trackMatteCalls: Array<{ matteLayer: BaseLayer; type: number }> = [];
    trackMatteLayer: BaseLayer | null = null;
    trackMatteType?: number;
    setTrackMatte?: (matteLayer: BaseLayer, matteType: number) => void;

    constructor(comp: MockCompItem, name: string) {
      this.comp = comp;
      this.name = name;
      const effectsGroup = new MockPropertyGroup("Effects", "ADBE Effect Parade", []);
      this.groups.set("ADBE Effect Parade", effectsGroup);
      this.groups.set("Effects", effectsGroup);

      const trGroup = new MockPropertyGroup("Transform", "ADBE Transform Group", [
        new MockProperty({ name: "Position", matchName: "ADBE Position", value: [960, 540, 0] }),
        new MockProperty({ name: "Orientation", matchName: "ADBE Orientation", value: [0, 0, 0] }),
        new MockProperty({ name: "X Rotation", matchName: "ADBE Rotate X", value: 0 }),
        new MockProperty({ name: "Y Rotation", matchName: "ADBE Rotate Y", value: 0 }),
        new MockProperty({ name: "Z Rotation", matchName: "ADBE Rotate Z", value: 0 })
      ]);
      this.groups.set("ADBE Transform Group", trGroup);
      this.groups.set("Transform", trGroup);

      if (hasLegacyTrackMatte) {
        this.trackMatteType = TrackMatteType.NO_TRACK_MATTE;
      }
      if (hasSetTrackMatte) {
        this.setTrackMatte = (matteLayer: BaseLayer, matteType: number) => {
          this.trackMatteCalls.push({ matteLayer, type: matteType });
          this.trackMatteLayer = matteLayer;
          this.trackMatteType = matteType;
        };
      }
    }

    get index(): number {
      return this.comp._layers.indexOf(this) + 1;
    }

    property(key: string): any {
      return this.groups.get(key) ?? null;
    }

    moveBefore(other: BaseLayer) {
      const arr = this.comp._layers;
      const fromIdx = arr.indexOf(this);
      if (fromIdx >= 0) arr.splice(fromIdx, 1);
      const targetIdx = arr.indexOf(other);
      arr.splice(targetIdx >= 0 ? targetIdx : 0, 0, this);
    }

    moveAfter(other: BaseLayer) {
      const arr = this.comp._layers;
      const fromIdx = arr.indexOf(this);
      if (fromIdx >= 0) arr.splice(fromIdx, 1);
      const targetIdx = arr.indexOf(other);
      arr.splice(targetIdx >= 0 ? targetIdx + 1 : arr.length, 0, this);
    }

    remove() {
      const arr = this.comp._layers;
      const idx = arr.indexOf(this);
      if (idx >= 0) arr.splice(idx, 1);
    }
  }

  class AVLayer extends BaseLayer {}
  class ShapeLayer extends AVLayer {}
  class TextLayer extends AVLayer {}

  class CameraLayer extends BaseLayer {
    constructor(comp: MockCompItem, name: string, twoNode = true) {
      super(comp, name);
      this.threeDLayer = true;
      this.autoOrient = twoNode
        ? AutoOrientType.CAMERA_OR_POINT_OF_INTEREST
        : AutoOrientType.NO_AUTO_ORIENT;

      const trChildren: MockProperty[] = [
        new MockProperty({ name: "Position", matchName: "ADBE Position", value: [960, 540, -1500] }),
        new MockProperty({ name: "Orientation", matchName: "ADBE Orientation", value: [0, 0, 0] }),
        new MockProperty({ name: "X Rotation", matchName: "ADBE Rotate X", value: 0 }),
        new MockProperty({ name: "Y Rotation", matchName: "ADBE Rotate Y", value: 0 }),
        new MockProperty({ name: "Z Rotation", matchName: "ADBE Rotate Z", value: 0 })
      ];
      if (twoNode) {
        trChildren.unshift(
          new MockProperty({ name: "Point of Interest", matchName: "ADBE Point of Interest", value: [960, 540, 0] })
        );
      }
      const camTr = new MockPropertyGroup("Transform", "ADBE Transform Group", trChildren);
      this.groups.set("ADBE Transform Group", camTr);
      this.groups.set("Transform", camTr);

      const camOpts = new MockPropertyGroup("Camera Options", "ADBE Camera Options Group", [
        new MockProperty({ name: "Zoom", matchName: "ADBE Camera Zoom", value: 2666.67 }),
        new MockProperty({ name: "Depth of Field", matchName: "ADBE Camera Depth of Field", value: 0 }),
        new MockProperty({ name: "Focus Distance", matchName: "ADBE Camera Focus Distance", value: 2666.67 }),
        new MockProperty({ name: "Aperture", matchName: "ADBE Camera Aperture", value: 50 }),
        new MockProperty({ name: "Blur Level", matchName: "ADBE Camera Blur Level", value: 100 }),
        new MockProperty({ name: "Iris Shape", matchName: "ADBE Iris Shape", value: 1 }),
        new MockProperty({ name: "Iris Rotation", matchName: "ADBE Iris Rotation", value: 0 }),
        new MockProperty({ name: "Iris Roundness", matchName: "ADBE Iris Roundness", value: 0 }),
        new MockProperty({ name: "Iris Aspect Ratio", matchName: "ADBE Iris Aspect Ratio", value: 1 }),
        new MockProperty({ name: "Iris Diffraction Fringe", matchName: "ADBE Iris Diffraction Fringe", value: 0 }),
        new MockProperty({ name: "Highlight Gain", matchName: "ADBE Iris Highlight Gain", value: 0 }),
        new MockProperty({ name: "Highlight Threshold", matchName: "ADBE Iris Highlight Threshold", value: 255 }),
        new MockProperty({ name: "Highlight Saturation", matchName: "ADBE Iris Hightlight Saturation", value: 0 })
      ]);
      this.groups.set("ADBE Camera Options Group", camOpts);
      this.groups.set("Camera Options", camOpts);
    }
  }

  class LightLayer extends BaseLayer {
    lightType: number = LightType.POINT;
    lightSource?: any;

    constructor(comp: MockCompItem, name: string) {
      super(comp, name);
      this.threeDLayer = true;
      if (hasLightSource) {
        this.lightSource = null;
      }
      const lightOpts = new MockPropertyGroup("Light Options", "ADBE Light Options Group", [
        new MockProperty({ name: "Intensity", matchName: "ADBE Light Intensity", value: 100 }),
        new MockProperty({ name: "Color", matchName: "ADBE Light Color", value: [1, 1, 1] }),
        new MockProperty({ name: "Casts Shadows", matchName: "ADBE Casts Shadows", value: 0 })
      ]);
      this.groups.set("ADBE Light Options Group", lightOpts);
      this.groups.set("Light Options", lightOpts);
    }
  }

  class MockCompItem {
    id: number;
    name: string;
    width = 1920;
    height = 1080;
    frameRate = 30;
    duration = 10;
    pixelAspect = 1;
    renderer: string;
    renderers: string[];
    _layers: BaseLayer[] = [];

    constructor(id: number, name: string) {
      this.id = id;
      this.name = name;
      this.renderer = opts.compRenderer ?? "ADBE Ernst";
      this.renderers = opts.renderers ?? ["ADBE Standard 3d", "ADBE Ernst", "ADBE Advanced 3d"];
    }

    get numLayers(): number {
      return this._layers.length;
    }

    layer(index: number): BaseLayer {
      return this._layers[index - 1];
    }

    get layers() {
      const comp = this;
      return {
        addCamera(name: string) {
          const cam = new CameraLayer(comp, name, true);
          comp._layers.unshift(cam);
          return cam;
        },
        addLight(name: string) {
          const light = new LightLayer(comp, name);
          comp._layers.unshift(light);
          return light;
        },
        addSolid(_color: any, name: string) {
          const solid = new AVLayer(comp, name);
          solid.source = new FootageItem(999, name, new SolidSource());
          comp._layers.unshift(solid);
          return solid;
        },
        add(item: any) {
          const l = new AVLayer(comp, item.name);
          l.source = item;
          comp._layers.unshift(l);
          return l;
        }
      };
    }
  }

  const comp = new MockCompItem(101, "Main 3D Comp");
  const itemsList: any[] = [comp];

  const project = {
    activeItem: comp,
    get numItems() {
      return itemsList.length;
    },
    items: new Proxy(itemsList, {
      get(target, prop) {
        if (typeof prop === "string" && /^\d+$/.test(prop)) {
          return target[Number(prop) - 1];
        }
        return (target as any)[prop];
      }
    }),
    addItem(item: any) {
      itemsList.push(item);
      return item;
    }
  };

  const sandbox: any = {
    $: { global: {} as any },
    app: {
      version: aeVersion,
      project,
      beginUndoGroup(name: string) {
        undoLog.push({ action: "begin", name });
      },
      endUndoGroup() {
        undoLog.push({ action: "end" });
      }
    },
    CompItem: MockCompItem,
    Layer: BaseLayer,
    AVLayer,
    CameraLayer,
    LightLayer,
    ShapeLayer,
    TextLayer,
    FootageItem,
    SolidSource,
    FolderItem,
    AutoOrientType,
    LightType,
    TrackMatteType,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Math,
    Error,
    RegExp,
    parseInt,
    parseFloat,
    isNaN
  };

  sandbox.$.global = sandbox;
  sandbox.$.global.aeBridge = { handlers: {} as Record<string, (p?: any) => any> };

  const ctx = vm.createContext(sandbox);

  const filesToLoad = [
    path.join(JSX_ROOT, "lib", "helpers.jsx"),
    path.join(JSX_ROOT, "tools", "camera.jsx"),
    path.join(JSX_ROOT, "tools", "scene3d.jsx"),
    path.join(JSX_ROOT, "tools", "lighting.jsx"),
    path.join(JSX_ROOT, "tools", "blenderImport.jsx")
  ];

  for (const filePath of filesToLoad) {
    const code = fs.readFileSync(filePath, "utf-8");
    vm.runInContext(code, ctx, { filename: path.basename(filePath) });
  }

  return {
    sandbox,
    comp,
    project,
    undoLog,
    handlers: sandbox.$.global.aeBridge.handlers as Record<string, (p?: any) => any>,
    classes: {
      AVLayer,
      ShapeLayer,
      TextLayer,
      CameraLayer,
      LightLayer,
      FootageItem,
      SolidSource,
      MockProperty,
      MockPropertyGroup
    },
    enums: {
      AutoOrientType,
      LightType,
      TrackMatteType
    }
  };
}

// ---------------------------------------------------------------------------
// 1. Toolset Metadata & MCP Surface Tests
// ---------------------------------------------------------------------------

describe("Phase 2 3D — Toolset Registration & Metadata", () => {
  it("registers ae_update_camera, ae_get_camera_options, and ae_set_3d_geometry in toolset '3D' with accurate safety flags", () => {
    expect(getToolMetadata("ae_update_camera")).toEqual({
      toolset: "3D",
      readOnly: false,
      access: "mutating",
      destructive: false
    });
    expect(getToolMetadata("ae_get_camera_options")).toEqual({
      toolset: "3D",
      readOnly: true,
      access: "readOnly",
      destructive: false
    });
    expect(getToolMetadata("ae_set_3d_geometry")).toEqual({
      toolset: "3D",
      readOnly: false,
      access: "mutating",
      destructive: false
    });

    const catalog = getToolCatalog();
    const names = new Set(catalog.map((c) => c.name));
    expect(names.has("ae_update_camera")).toBe(true);
    expect(names.has("ae_get_camera_options")).toBe(true);
    expect(names.has("ae_set_3d_geometry")).toBe(true);

    // Every TOOL_METADATA entry for 3D is valid
    expect(TOOL_METADATA.ae_add_environment_light.toolset).toBe("3D");
  });

  it("exposes the new 3D tools when AE_BRIDGE_TOOLSETS=3D is selected", async () => {
    const surface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "3D" });
    const rawServer = new McpServer({ name: "p2-3d-surface-test", version: "1.0.0" });
    const filtered = createToolSurfaceFilter(rawServer, surface);

    for (const mod of TOOL_MODULES) {
      mod.register(filtered);
    }

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
    await rawServer.connect(serverTransport);
    await client.connect(clientTransport);

    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name);
    expect(names).toContain("ae_update_camera");
    expect(names).toContain("ae_get_camera_options");
    expect(names).toContain("ae_set_3d_geometry");
    expect(names).toContain("ae_add_environment_light");

    await client.close();
  });
});

// ---------------------------------------------------------------------------
// 2. Zod Validation & Mocked Dispatcher (callAE) Tests
// ---------------------------------------------------------------------------

describe("Phase 2 3D — Zod Validation & Mocked Dispatcher", () => {
  let client: Client;

  beforeEach(async () => {
    mockedCallAE.mockReset();

    const server = new McpServer({ name: "p2-3d-zod-test", version: "1.0.0" });
    registerCameraTools(server);
    registerScene3dTools(server);
    registerLightingTools(server);
    registerBlenderAETools(server);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  it("validates and dispatches ae_update_camera with full Camera Options Group + autoOrient + 3D vectors", async () => {
    mockedCallAE.mockResolvedValueOnce({ layerName: "Main Camera", updated: { zoom: 1800 } });

    const payload = {
      compRef: { compName: "Main 3D Comp" },
      cameraRef: { layerName: "Main Camera" },
      zoom: 1800,
      depthOfField: true,
      focusDistance: 1200,
      aperture: 45,
      blurLevel: 125,
      irisShape: 6,
      irisRotation: 15,
      irisRoundness: 30,
      irisAspectRatio: 1.2,
      irisDiffractionFringe: 40,
      highlightGain: 60,
      highlightThreshold: 180,
      highlightSaturation: 50,
      autoOrient: "NO_AUTO_ORIENT",
      orientation: [5, -10, 0],
      pointOfInterest: [960, 540, 0]
    };

    const res = await client.callTool({ name: "ae_update_camera", arguments: payload });
    expect(res.isError).toBeFalsy();
    expect(mockedCallAE).toHaveBeenCalledTimes(1);
    expect(mockedCallAE).toHaveBeenCalledWith("ae_update_camera", payload);
  });

  it("rejects invalid Zod parameters for ae_update_camera before calling AE", async () => {
    const rZoom = await client.callTool({
      name: "ae_update_camera",
      arguments: { zoom: -100 }
    });
    expect(rZoom.isError).toBe(true);
    expect((rZoom.content as any)[0].text).toMatch(/zoom/i);

    const rIris = await client.callTool({
      name: "ae_update_camera",
      arguments: { irisShape: 12 }
    });
    expect(rIris.isError).toBe(true);
    expect((rIris.content as any)[0].text).toMatch(/irisShape/i);

    const rAuto = await client.callTool({
      name: "ae_update_camera",
      arguments: { autoOrient: "INVALID_MODE" }
    });
    expect(rAuto.isError).toBe(true);
    expect((rAuto.content as any)[0].text).toMatch(/autoOrient/i);

    const rOrient = await client.callTool({
      name: "ae_update_camera",
      arguments: { orientation: [10, 20] }
    });
    expect(rOrient.isError).toBe(true);
    expect((rOrient.content as any)[0].text).toMatch(/orientation/i);

    expect(mockedCallAE).not.toHaveBeenCalled();
  });

  it("dispatches ae_get_camera_options to fixed handler", async () => {
    mockedCallAE.mockResolvedValueOnce({ layerName: "Camera 1", cameraOptions: { zoom: 2666.67 } });

    const res = await client.callTool({
      name: "ae_get_camera_options",
      arguments: { cameraRef: { layerIndex: 1 } }
    });
    expect(res.isError).toBeFalsy();
    expect(mockedCallAE).toHaveBeenCalledWith("ae_get_camera_options", {
      cameraRef: { layerIndex: 1 }
    });
  });

  it("validates and dispatches ae_set_3d_geometry, rejecting empty or out-of-range inputs", async () => {
    mockedCallAE.mockResolvedValueOnce({ layerName: "Curved Card", updated: { curvature: 45, subdivision: 16 } });

    const res = await client.callTool({
      name: "ae_set_3d_geometry",
      arguments: {
        layerRef: { layerName: "Curved Card" },
        curvature: 45,
        subdivision: 16
      }
    });
    expect(res.isError).toBeFalsy();
    expect(mockedCallAE).toHaveBeenCalledWith("ae_set_3d_geometry", {
      layerRef: { layerName: "Curved Card" },
      curvature: 45,
      subdivision: 16
    });

    // Reject call with zero geometry options (returns tool error without hitting AE)
    mockedCallAE.mockReset();
    const emptyRes = await client.callTool({
      name: "ae_set_3d_geometry",
      arguments: { layerRef: { layerName: "Curved Card" } }
    });
    expect(emptyRes.isError).toBe(true);
    expect((emptyRes.content as any)[0].text).toMatch(/At least one geometry option/i);
    expect(mockedCallAE).not.toHaveBeenCalled();

    // Reject out-of-range curvature / subdivision / bevelStyle via Zod
    const rCurv = await client.callTool({
      name: "ae_set_3d_geometry",
      arguments: { layerRef: { layerIndex: 1 }, curvature: 250 }
    });
    expect(rCurv.isError).toBe(true);
    expect((rCurv.content as any)[0].text).toMatch(/curvature/i);

    const rSub = await client.callTool({
      name: "ae_set_3d_geometry",
      arguments: { layerRef: { layerIndex: 1 }, subdivision: 0 }
    });
    expect(rSub.isError).toBe(true);
    expect((rSub.content as any)[0].text).toMatch(/subdivision/i);

    const rBevel = await client.callTool({
      name: "ae_set_3d_geometry",
      arguments: { layerRef: { layerIndex: 1 }, bevelStyle: "chamfer" }
    });
    expect(rBevel.isError).toBe(true);
    expect((rBevel.content as any)[0].text).toMatch(/bevelStyle/i);

    expect(mockedCallAE).not.toHaveBeenCalled();
  });

  it("validates and dispatches ae_add_environment_light with backwards-compatible hdriItemId and new sourceItemId/sourceName", async () => {
    mockedCallAE.mockResolvedValueOnce({ lightName: "Env", lightSourceBound: true });

    const res1 = await client.callTool({
      name: "ae_add_environment_light",
      arguments: { sourceItemId: 42, intensity: 120, castsShadows: true }
    });
    expect(res1.isError).toBeFalsy();
    expect(mockedCallAE).toHaveBeenCalledWith("ae_add_environment_light", {
      sourceItemId: 42,
      intensity: 120,
      castsShadows: true
    });

    mockedCallAE.mockResolvedValueOnce({ lightName: "Environment Light", lightSourceBound: true });
    const res2 = await client.callTool({
      name: "ae_add_environment_light",
      arguments: { hdriItemId: 7, sourceName: "studio.exr" }
    });
    expect(res2.isError).toBeFalsy();
    expect(mockedCallAE).toHaveBeenCalledWith("ae_add_environment_light", {
      hdriItemId: 7,
      sourceName: "studio.exr",
      intensity: 100
    });

    // Reject negative intensity and empty sourceName
    mockedCallAE.mockReset();
    const rNeg = await client.callTool({
      name: "ae_add_environment_light",
      arguments: { intensity: -5 }
    });
    expect(rNeg.isError).toBe(true);
    expect((rNeg.content as any)[0].text).toMatch(/intensity/i);

    const rEmptySrc = await client.callTool({
      name: "ae_add_environment_light",
      arguments: { sourceName: "" }
    });
    expect(rEmptySrc.isError).toBe(true);
    expect((rEmptySrc.content as any)[0].text).toMatch(/sourceName/i);
    expect(mockedCallAE).not.toHaveBeenCalled();
  });

  it("validates and dispatches ae_depth_effects", async () => {
    mockedCallAE.mockResolvedValueOnce({ applied: ["dof", "fog"], trackMatteMode: "setTrackMatte" });

    const res = await client.callTool({
      name: "ae_depth_effects",
      arguments: {
        depthLayerRef: { layerName: "Blender Depth Pass" },
        targetLayerRef: { layerName: "Blender 3D Render" },
        effects: ["dof", "fog"],
        dofRadius: 20,
        fogColor: "#BBD0FF"
      }
    });
    expect(res.isError).toBeFalsy();
    expect(mockedCallAE).toHaveBeenCalledWith("ae_depth_effects", {
      depthLayerRef: { layerName: "Blender Depth Pass" },
      targetLayerRef: { layerName: "Blender 3D Render" },
      effects: ["dof", "fog"],
      dofRadius: 20,
      fogColor: "#BBD0FF"
    });
  });
});

// ---------------------------------------------------------------------------
// 3. Node VM ExtendScript (JSX) Execution Tests
// ---------------------------------------------------------------------------

describe("Phase 2 3D — ExtendScript JSX Handlers (Node vm)", () => {
  describe("ae_update_camera & ae_get_camera_options (camera.jsx)", () => {
    it("updates all 13 ADBE Camera Options Group properties, autoOrient, orientation, and pointOfInterest", () => {
      const env = createAeVmSandbox();
      const cam = new env.classes.CameraLayer(env.comp, "Hero Cam", true);
      env.comp._layers.push(cam);

      const res = env.handlers.ae_update_camera({
        cameraRef: { layerName: "Hero Cam" },
        zoom: 1600,
        depthOfField: true,
        focusDistance: 1450,
        aperture: 64,
        blurLevel: 150,
        irisShape: 7,
        irisRotation: 22.5,
        irisRoundness: 35,
        irisAspectRatio: 1.5,
        irisDiffractionFringe: 80,
        highlightGain: 45,
        highlightThreshold: 200,
        highlightSaturation: 70,
        autoOrient: "ALONG_PATH",
        orientation: [10, -20, 5],
        pointOfInterest: [960, 500, 100]
      });

      expect(res.layerName).toBe("Hero Cam");
      expect(res.autoOrient).toBe("ALONG_PATH");
      expect(cam.autoOrient).toBe(env.enums.AutoOrientType.ALONG_PATH);
      expect(res.orientation).toEqual([10, -20, 5]);
      expect(res.pointOfInterest).toEqual([960, 500, 100]);
      expect(res.cameraOptions).toEqual({
        zoom: 1600,
        depthOfField: true,
        focusDistance: 1450,
        aperture: 64,
        blurLevel: 150,
        irisShape: 7,
        irisRotation: 22.5,
        irisRoundness: 35,
        irisAspectRatio: 1.5,
        irisDiffractionFringe: 80,
        highlightGain: 45,
        highlightThreshold: 200,
        highlightSaturation: 70
      });

      // Verify Adobe's actual matchName spelling ("ADBE Iris Hightlight Saturation") received the value
      const camOpts = cam.property("ADBE Camera Options Group");
      expect(camOpts.property("ADBE Iris Hightlight Saturation").value).toBe(70);

      // Verify balanced undo group with standardized label
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_update_camera" },
        { action: "end" }
      ]);

      // Verify read-only ae_get_camera_options returns matching state and creates zero undo groups
      env.undoLog.length = 0;
      const readRes = env.handlers.ae_get_camera_options({});
      expect(readRes.layerName).toBe("Hero Cam");
      expect(readRes.isTwoNode).toBe(true);
      expect(readRes.autoOrient).toBe("ALONG_PATH");
      expect(readRes.cameraOptions).toEqual(res.cameraOptions);
      expect(readRes.orientation).toEqual([10, -20, 5]);
      expect(readRes.pointOfInterest).toEqual([960, 500, 100]);
      expect(env.undoLog).toEqual([]);
    });

    it("supports all four AutoOrientType enum values", () => {
      const env = createAeVmSandbox();
      const cam = new env.classes.CameraLayer(env.comp, "Cam", true);
      env.comp._layers.push(cam);

      for (const mode of [
        "NO_AUTO_ORIENT",
        "ALONG_PATH",
        "CAMERA_OR_POINT_OF_INTEREST",
        "CHARACTERS_TOWARD_CAMERA"
      ] as const) {
        const out = env.handlers.ae_update_camera({ autoOrient: mode });
        expect(out.autoOrient).toBe(mode);
        expect(cam.autoOrient).toBe(env.enums.AutoOrientType[mode]);
      }
    });

    it("rejects non-camera layer, missing camera, and one-node POI updates cleanly while closing undo group", () => {
      const env = createAeVmSandbox();
      const solid = new env.classes.AVLayer(env.comp, "BG Solid");
      env.comp._layers.push(solid);

      expect(() => env.handlers.ae_get_camera_options({})).toThrow(/No camera layer found/i);
      expect(() =>
        env.handlers.ae_update_camera({ cameraRef: { layerName: "BG Solid" }, zoom: 1000 })
      ).toThrow(/not a CameraLayer/i);

      // Undo group must still be balanced after throw
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_update_camera" },
        { action: "end" }
      ]);

      const oneNode = new env.classes.CameraLayer(env.comp, "One Node", false);
      env.comp._layers.push(oneNode);
      const readOne = env.handlers.ae_get_camera_options({ cameraRef: { layerName: "One Node" } });
      expect(readOne.isTwoNode).toBe(false);
      expect(readOne.pointOfInterest).toBeNull();

      const origZoom = oneNode.property("ADBE Camera Options Group").property("ADBE Camera Zoom").value;
      expect(() =>
        env.handlers.ae_update_camera({
          cameraRef: { layerName: "One Node" },
          zoom: 1234,
          pointOfInterest: [0, 0, 0]
        })
      ).toThrow(/one-node camera/i);
      // Verify zoom was NOT partially mutated before POI validation threw
      expect(oneNode.property("ADBE Camera Options Group").property("ADBE Camera Zoom").value).toBe(origZoom);
    });
  });

  describe("ae_set_3d_geometry (scene3d.jsx)", () => {
    it("sets ADBE Plane Options Group curvature and subdivision in Cinema 4D renderer", () => {
      const env = createAeVmSandbox({ compRenderer: "ADBE Ernst" });
      const planeLayer = new env.classes.AVLayer(env.comp, "Curved Screen");
      planeLayer.threeDLayer = true;
      const planeGroup = new env.classes.MockPropertyGroup("Geometry Options", "ADBE Plane Options Group", [
        new env.classes.MockProperty({ name: "Curvature", matchName: "ADBE Plane Curvature", value: 0 }),
        new env.classes.MockProperty({ name: "Segments", matchName: "ADBE Plane Subdivision", value: 4 })
      ]);
      planeLayer.groups.set("ADBE Plane Options Group", planeGroup);
      env.comp._layers.push(planeLayer);

      const res = env.handlers.ae_set_3d_geometry({
        layerRef: { layerName: "Curved Screen" },
        curvature: 60,
        subdivision: 24
      });

      expect(res.compRenderer).toBe("ADBE Ernst");
      expect(res.updated).toEqual({ curvature: 60, subdivision: 24 });
      expect(res.planeOptions).toEqual({ curvature: 60, subdivision: 24 });
      expect(planeGroup.property("ADBE Plane Curvature").value).toBe(60);
      expect(planeGroup.property("ADBE Plane Subdivision").value).toBe(24);
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_set_3d_geometry" },
        { action: "end" }
      ]);
    });

    it("sets bevel and extrusion options via both ADBE Extrsn Options Group and ADBE Extrsn Opts Group", () => {
      const env = createAeVmSandbox({ compRenderer: "ADBE Advanced 3d" });

      const textLayer = new env.classes.TextLayer(env.comp, "3D Title");
      textLayer.threeDLayer = true;
      const extrGroup = new env.classes.MockPropertyGroup("Geometry Options", "ADBE Extrsn Opts Group", [
        new env.classes.MockProperty({ name: "Extrusion Depth", matchName: "ADBE Extrsn Depth", value: 0 }),
        new env.classes.MockProperty({ name: "Bevel Style", matchName: "ADBE Bevel Styles", value: 1 }),
        new env.classes.MockProperty({ name: "Bevel Depth", matchName: "ADBE Bevel Depth", value: 0 }),
        new env.classes.MockProperty({ name: "Hole Bevel Depth", matchName: "ADBE Hole Bevel Depth", value: 0 })
      ]);
      textLayer.groups.set("ADBE Extrsn Opts Group", extrGroup);
      env.comp._layers.push(textLayer);

      const res = env.handlers.ae_set_3d_geometry({
        layerRef: { layerName: "3D Title" },
        extrusionDepth: 85,
        bevelStyle: "convex",
        bevelDepth: 6,
        holeBevelDepth: 50
      });

      expect(res.updated).toEqual({
        extrusionDepth: 85,
        bevelStyle: "convex",
        bevelDepth: 6,
        holeBevelDepth: 50
      });
      expect(res.extrusionOptions).toEqual({
        extrusionDepth: 85,
        bevelStyle: "convex",
        bevelDepth: 6,
        holeBevelDepth: 50
      });
      expect(extrGroup.property("ADBE Bevel Styles").value).toBe(4);
    });

    it("fails clearly on Classic 3D renderer without faking or silently switching comp.renderer", () => {
      const env = createAeVmSandbox({ compRenderer: "ADBE Standard 3d" });
      const planeLayer = new env.classes.AVLayer(env.comp, "Plane");
      planeLayer.threeDLayer = true;
      env.comp._layers.push(planeLayer);

      expect(() =>
        env.handlers.ae_set_3d_geometry({
          layerRef: { layerName: "Plane" },
          curvature: 50
        })
      ).toThrow(/Classic 3D.*does not expose 3D Geometry Options/i);

      // Must never silently switch the comp renderer
      expect(env.comp.renderer).toBe("ADBE Standard 3d");
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_set_3d_geometry" },
        { action: "end" }
      ]);
    });

    it("fails clearly for 2D layers, camera/light layers, or layers lacking the requested geometry group", () => {
      const env = createAeVmSandbox({ compRenderer: "ADBE Advanced 3d" });

      const twoD = new env.classes.AVLayer(env.comp, "Flat 2D");
      twoD.threeDLayer = false;
      env.comp._layers.push(twoD);

      const cam = new env.classes.CameraLayer(env.comp, "Cam", true);
      env.comp._layers.push(cam);

      const shapeWithOnlyExtr = new env.classes.ShapeLayer(env.comp, "Logo Shape");
      shapeWithOnlyExtr.threeDLayer = true;
      shapeWithOnlyExtr.groups.set(
        "ADBE Extrsn Options Group",
        new env.classes.MockPropertyGroup("Geometry Options", "ADBE Extrsn Options Group", [
          new env.classes.MockProperty({ name: "Extrusion Depth", matchName: "ADBE Extrsn Depth", value: 10 })
        ])
      );
      env.comp._layers.push(shapeWithOnlyExtr);

      expect(() =>
        env.handlers.ae_set_3d_geometry({ layerRef: { layerName: "Flat 2D" }, curvature: 25 })
      ).toThrow(/not a 3D layer/i);

      expect(() =>
        env.handlers.ae_set_3d_geometry({ layerRef: { layerName: "Cam" }, curvature: 25 })
      ).toThrow(/camera or light/i);

      expect(() =>
        env.handlers.ae_set_3d_geometry({
          layerRef: { layerName: "Logo Shape" },
          extrusionDepth: 99,
          curvature: 25
        })
      ).toThrow(/does not expose ADBE Plane Options Group/i);
      // Verify extrusionDepth was NOT partially mutated before curvature validation threw
      expect(
        shapeWithOnlyExtr.property("ADBE Extrsn Options Group").property("ADBE Extrsn Depth").value
      ).toBe(10);
    });
  });

  describe("ae_add_environment_light AE version gating (lighting.jsx)", () => {
    it("throws clear unsupported error on AE < 24.0 when LightType.ENVIRONMENT is absent", () => {
      const env = createAeVmSandbox({
        aeVersion: "23.6.0",
        hasEnvironmentLight: false,
        hasLightSource: false
      });

      expect(() => env.handlers.ae_add_environment_light({ intensity: 100 })).toThrow(
        "unsupported in AE 23.6.0: Environment Light requires AE 24.0+ (lightSource requires AE 24.3+)"
      );
      expect(env.comp.numLayers).toBe(0);
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_add_environment_light" },
        { action: "end" }
      ]);
    });

    it("allows unbound Environment Light on AE 24.1 but rejects sourceItemId/sourceName/hdriItemId and cleans up light layer", () => {
      const env = createAeVmSandbox({
        aeVersion: "24.1.0",
        hasEnvironmentLight: true,
        hasLightSource: false
      });
      const hdri = new env.classes.FootageItem(55, "studio.exr");
      env.project.addItem(hdri);

      // Without source binding -> succeeds on AE 24.1
      const okRes = env.handlers.ae_add_environment_light({ intensity: 120 });
      expect(okRes.lightType).toBe("Environment");
      expect(okRes.intensity).toBe(120);
      expect(okRes.lightSourceBound).toBe(false);
      expect(okRes.lightSourceSupported).toBe(false);
      expect(env.comp.numLayers).toBe(1);

      // With sourceItemId -> rejects with version-gated message and cleans up the newly created light
      expect(() =>
        env.handlers.ae_add_environment_light({ sourceItemId: 55, intensity: 100 })
      ).toThrow(
        "unsupported in AE 24.1.0: Environment Light requires AE 24.0+ (lightSource requires AE 24.3+)"
      );
      expect(env.comp.numLayers).toBe(1);

      // With backwards-compatible hdriItemId -> also rejects cleanly
      expect(() =>
        env.handlers.ae_add_environment_light({ hdriItemId: 55 })
      ).toThrow(
        "unsupported in AE 24.1.0: Environment Light requires AE 24.0+ (lightSource requires AE 24.3+)"
      );
      expect(env.comp.numLayers).toBe(1);
    });

    it("binds sourceItemId, backwards-compatible hdriItemId, and sourceName to lightLayer.lightSource on AE 24.3+", () => {
      const env = createAeVmSandbox({
        aeVersion: "24.3.0",
        hasEnvironmentLight: true,
        hasLightSource: true
      });
      const hdri = new env.classes.FootageItem(77, "warehouse.hdr");
      env.project.addItem(hdri);

      // 1. Bind via sourceItemId
      const r1 = env.handlers.ae_add_environment_light({
        name: "Warehouse Env",
        sourceItemId: 77,
        intensity: 135,
        castsShadows: true
      });
      expect(r1.lightName).toBe("Warehouse Env");
      expect(r1.sourceItemId).toBe(77);
      expect(r1.sourceName).toBe("warehouse.hdr");
      expect(r1.hdriItem).toBe("warehouse.hdr");
      expect(r1.lightSourceBound).toBe(true);
      expect(r1.lightSourceSupported).toBe(true);
      const light1 = env.comp.layer(r1.layerIndex) as any;
      expect(light1.lightType).toBe(env.enums.LightType.ENVIRONMENT);
      expect(light1.lightSource).toBe(env.comp.layer(r1.sourceLayerIndex));
      expect(light1.lightSource.enabled).toBe(false);

      // 2. Bind via backwards-compatible hdriItemId
      const r2 = env.handlers.ae_add_environment_light({ hdriItemId: 77 });
      expect(r2.lightSourceBound).toBe(true);
      expect(r2.hdriItem).toBe("warehouse.hdr");

      // 3. Bind via sourceName referencing an existing 2D layer in comp
      const existing2D = new env.classes.AVLayer(env.comp, "Comp Sky Map");
      existing2D.threeDLayer = false;
      env.comp._layers.push(existing2D);
      const r3 = env.handlers.ae_add_environment_light({ sourceName: "Comp Sky Map" });
      expect(r3.lightSourceBound).toBe(true);
      expect(r3.sourceLayerName).toBe("Comp Sky Map");
      const light3 = env.comp.layer(r3.layerIndex) as any;
      expect(light3.lightSource).toBe(existing2D);

      // 4. Reject binding a 3D layer as lightSource and clean up the created light
      const threeDLayer = new env.classes.AVLayer(env.comp, "3D Card");
      threeDLayer.threeDLayer = true;
      env.comp._layers.push(threeDLayer);
      const beforeCount = env.comp.numLayers;
      expect(() =>
        env.handlers.ae_add_environment_light({ sourceName: "3D Card" })
      ).toThrow(/must be a 2D layer/i);
      expect(env.comp.numLayers).toBe(beforeCount);
    });
  });

  describe("ae_depth_effects AE 23.0+ setTrackMatte compatibility (blenderImport.jsx)", () => {
    it("uses layer.setTrackMatte on AE 23.0+ even when depthLayer is non-adjacent", () => {
      const env = createAeVmSandbox({
        aeVersion: "23.6.0",
        hasSetTrackMatte: true
      });
      const colorLayer = new env.classes.AVLayer(env.comp, "Blender 3D Render");
      const middleLayer = new env.classes.AVLayer(env.comp, "Overlay");
      const depthLayer = new env.classes.AVLayer(env.comp, "Blender Depth Pass");
      env.comp._layers.push(colorLayer, middleLayer, depthLayer);

      const res = env.handlers.ae_depth_effects({
        depthLayerRef: { layerName: "Blender Depth Pass" },
        targetLayerRef: { layerName: "Blender 3D Render" },
        effects: ["dof", "fog"],
        dofRadius: 18,
        fogColor: "#AACCFF"
      });

      expect(res.applied).toEqual(["dof", "fog"]);
      expect(res.trackMatteMode).toBe("setTrackMatte");
      const fogLayer = env.comp.layer(res.fogLayerIndex) as any;
      expect(fogLayer.trackMatteCalls.length).toBe(1);
      expect(fogLayer.trackMatteCalls[0].matteLayer).toBe(depthLayer);
      expect(fogLayer.trackMatteCalls[0].type).toBe(env.enums.TrackMatteType.LUMA);
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_depth_effects" },
        { action: "end" }
      ]);
    });

    it("falls back cleanly to legacy trackMatteType on AE < 23.0 when depthLayer is immediately above targetLayer", () => {
      const env = createAeVmSandbox({
        aeVersion: "22.6.0",
        hasSetTrackMatte: false,
        hasLegacyTrackMatte: true
      });
      // Depth layer is index 1, target layer is index 2.
      // When fogAdj moves before targetLayer: depth=1, fogAdj=2, target=3 -> adjacent!
      const depthLayer = new env.classes.AVLayer(env.comp, "Blender Depth Pass");
      const colorLayer = new env.classes.AVLayer(env.comp, "Blender 3D Render");
      env.comp._layers.push(depthLayer, colorLayer);

      const res = env.handlers.ae_depth_effects({
        depthLayerRef: { layerName: "Blender Depth Pass" },
        targetLayerRef: { layerName: "Blender 3D Render" },
        effects: ["fog"]
      });

      expect(res.applied).toEqual(["fog"]);
      expect(res.trackMatteMode).toBe("legacy_adjacent");
      const fogLayer = env.comp.layer(res.fogLayerIndex) as any;
      expect(fogLayer.index).toBe(2);
      expect(depthLayer.index).toBe(1);
      expect(fogLayer.trackMatteType).toBe(env.enums.TrackMatteType.LUMA);
    });

    it("throws clear unsupported error and cleans up fog adjustment layer on AE < 23.0 when depthLayer is non-adjacent", () => {
      const env = createAeVmSandbox({
        aeVersion: "22.6.0",
        hasSetTrackMatte: false,
        hasLegacyTrackMatte: true
      });
      // Target is index 1, depth is index 2 -> after fogAdj moves before target: fogAdj=1, target=2, depth=3 (non-adjacent!)
      const colorLayer = new env.classes.AVLayer(env.comp, "Blender 3D Render");
      const depthLayer = new env.classes.AVLayer(env.comp, "Blender Depth Pass");
      env.comp._layers.push(colorLayer, depthLayer);

      expect(() =>
        env.handlers.ae_depth_effects({
          depthLayerRef: { layerName: "Blender Depth Pass" },
          targetLayerRef: { layerName: "Blender 3D Render" },
          effects: ["dof", "fog"]
        })
      ).toThrow(/unsupported in AE 22\.6\.0.*Non-adjacent track matte requires AE 23\.0\+/i);

      // Ensure neither dof effect nor fog adjustment layer was partially left behind
      expect(env.comp.numLayers).toBe(2);
      expect(colorLayer.property("Effects").numProperties).toBe(0);
      expect(env.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_depth_effects" },
        { action: "end" }
      ]);
    });
  });
});
