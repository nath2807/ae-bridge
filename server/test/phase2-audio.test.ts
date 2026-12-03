import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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
import { registerAudioTools } from "../src/tools/audio.js";
import {
  getToolMetadata,
  resolveToolSurface,
  createToolSurfaceFilter
} from "../src/tools/toolsets.js";
import { TOOL_MODULES } from "../src/tools/registry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const HELPERS_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx");
const AUDIO_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "audio.jsx");

const mockedCallAE = vi.mocked(callAE);

// ---------------------------------------------------------------------------
// Mock After Effects DOM Harness for Node vm ExtendScript testing
// ---------------------------------------------------------------------------

interface MockMarkerEntry {
  time: number;
  value: any;
}

function createMockMarkerProperty(initial: MockMarkerEntry[] = []) {
  const keys: MockMarkerEntry[] = initial.map((k) => ({ time: k.time, value: k.value }));
  keys.sort((a, b) => a.time - b.time);
  const removedIndicesLog: number[] = [];

  return {
    get numKeys() {
      return keys.length;
    },
    keyTime(index: number) {
      if (index < 1 || index > keys.length) {
        throw new Error(`Invalid marker key index ${index}`);
      }
      return keys[index - 1].time;
    },
    keyValue(index: number) {
      if (index < 1 || index > keys.length) {
        throw new Error(`Invalid marker key index ${index}`);
      }
      return keys[index - 1].value;
    },
    setValueAtTime(time: number, value: any) {
      const existing = keys.findIndex((k) => k.time === time);
      if (existing >= 0) {
        keys[existing].value = value;
      } else {
        keys.push({ time, value });
        keys.sort((a, b) => a.time - b.time);
      }
    },
    removeKey(index: number) {
      if (index < 1 || index > keys.length) {
        throw new Error(`Invalid marker key index ${index}`);
      }
      removedIndicesLog.push(index);
      keys.splice(index - 1, 1);
    },
    _keys: keys,
    _removedIndicesLog: removedIndicesLog
  };
}

function createMockAudioLevelsProperty(options?: {
  value?: [number, number];
  keyframes?: Array<{ time: number; value: [number, number] }>;
  expression?: string;
  expressionEnabled?: boolean;
}) {
  let staticValue: [number, number] = options?.value ? [...options.value] : [0, 0];
  const keys: Array<{ time: number; value: [number, number] }> = (options?.keyframes ?? []).map(
    (k) => ({ time: k.time, value: [...k.value] as [number, number] })
  );
  keys.sort((a, b) => a.time - b.time);

  return {
    get value() {
      if (keys.length > 0) {
        return [...keys[keys.length - 1].value];
      }
      return [...staticValue];
    },
    setValue(v: [number, number]) {
      if (keys.length > 0) {
        throw new Error("Can not call setValue on a property with keyframes; use setValueAtTime");
      }
      staticValue = [v[0], v[1]];
    },
    setValueAtTime(time: number, v: [number, number]) {
      const idx = keys.findIndex((k) => k.time === time);
      if (idx >= 0) {
        keys[idx].value = [v[0], v[1]];
      } else {
        keys.push({ time, value: [v[0], v[1]] });
        keys.sort((a, b) => a.time - b.time);
      }
    },
    valueAtTime(time: number) {
      if (keys.length === 0) return [...staticValue];
      const exact = keys.find((k) => k.time === time);
      if (exact) return [...exact.value];
      if (time <= keys[0].time) return [...keys[0].value];
      if (time >= keys[keys.length - 1].time) return [...keys[keys.length - 1].value];
      for (let i = 0; i < keys.length - 1; i++) {
        const a = keys[i];
        const b = keys[i + 1];
        if (time >= a.time && time <= b.time) {
          const frac = (time - a.time) / (b.time - a.time);
          return [
            a.value[0] + (b.value[0] - a.value[0]) * frac,
            a.value[1] + (b.value[1] - a.value[1]) * frac
          ];
        }
      }
      return [...staticValue];
    },
    get numKeys() {
      return keys.length;
    },
    keyTime(index: number) {
      return keys[index - 1].time;
    },
    keyValue(index: number) {
      return [...keys[index - 1].value];
    },
    canSetExpression: true,
    expression: options?.expression ?? "",
    expressionEnabled: options?.expressionEnabled ?? false,
    _keys: keys
  };
}

function createAudioVmHarness(setup?: {
  compTime?: number;
  compMarkers?: MockMarkerEntry[];
  layers?: any[];
  disableSetParameters?: boolean;
}) {
  const undoEvents: Array<{ op: "begin" | "end"; name?: string }> = [];

  class CompItem {
    id = 42;
    name = "Main Comp";
    time: number;
    markerProperty: ReturnType<typeof createMockMarkerProperty>;
    private _layers: any[];

    constructor() {
      this.time = setup?.compTime ?? 1.5;
      this.markerProperty = createMockMarkerProperty(setup?.compMarkers ?? []);
      this._layers = setup?.layers ?? [];
      this._layers.forEach((l, i) => {
        l.index = i + 1;
      });
    }

    get numLayers() {
      return this._layers.length;
    }

    layer(index: number) {
      return this._layers[index - 1];
    }
  }

  class MarkerValue {
    comment: string;
    duration = 0;
    chapter = "";
    url = "";
    frameTarget = "";
    cuePointName = "";
    private _params: Record<string, string> = {};

    constructor(comment = "") {
      this.comment = comment;
      if (setup?.disableSetParameters) {
        (this as any).setParameters = undefined;
      }
    }

    getParameters() {
      return { ...this._params };
    }

    setParameters(obj: Record<string, string>) {
      this._params = { ...obj };
    }
  }

  class KeyframeEase {
    speed: number;
    influence: number;
    constructor(speed: number, influence: number) {
      this.speed = speed;
      this.influence = influence;
    }
  }

  class AVLayer {}
  class CameraLayer {}
  class LightLayer {}
  class ShapeLayer {}
  class TextLayer {}
  class FootageItem {}
  class SolidSource {}
  class FolderItem {}

  const comp = new CompItem();

  const contextObj: any = {
    $: { global: {} },
    CompItem,
    MarkerValue,
    KeyframeEase,
    AVLayer,
    CameraLayer,
    LightLayer,
    ShapeLayer,
    TextLayer,
    FootageItem,
    SolidSource,
    FolderItem,
    app: {
      version: "24.5.0x1",
      beginUndoGroup(name: string) {
        undoEvents.push({ op: "begin", name });
      },
      endUndoGroup() {
        undoEvents.push({ op: "end" });
      },
      project: {
        activeItem: comp,
        numItems: 1,
        items: { 1: comp },
        rootFolder: {}
      }
    }
  };

  contextObj.$.global = contextObj;
  contextObj.aeBridge = { handlers: {} };

  const context = vm.createContext(contextObj);

  const helpersCode = fs.readFileSync(HELPERS_JSX_PATH, "utf-8");
  const audioCode = fs.readFileSync(AUDIO_JSX_PATH, "utf-8");

  vm.runInContext(helpersCode, context, { filename: "helpers.jsx" });
  vm.runInContext(audioCode, context, { filename: "audio.jsx" });

  return {
    comp,
    undoEvents,
    handlers: contextObj.aeBridge.handlers as Record<string, (params?: any) => any>,
    MarkerValue
  };
}

function makeMockAudioLayer(opts: {
  name: string;
  hasAudio?: boolean;
  audioEnabled?: boolean;
  inPoint?: number;
  outPoint?: number;
  levelsProp?: ReturnType<typeof createMockAudioLevelsProperty> | null;
  markers?: MockMarkerEntry[];
  markerAccessor?: "marker" | "markerProperty" | "property";
}) {
  const markerProp = createMockMarkerProperty(opts.markers ?? []);
  const levelsProp =
    opts.levelsProp === undefined
      ? opts.hasAudio === false
        ? null
        : createMockAudioLevelsProperty()
      : opts.levelsProp;

  let _audioEnabled = opts.audioEnabled ?? opts.hasAudio !== false;
  const inPoint = opts.inPoint ?? 0;
  const outPoint = opts.outPoint ?? 10;

  const layer: any = {
    index: 1,
    name: opts.name,
    inPoint,
    outPoint,
    hasAudio: opts.hasAudio ?? true,
    get audioEnabled() {
      return _audioEnabled;
    },
    set audioEnabled(val: boolean) {
      _audioEnabled = Boolean(val);
    },
    get audioActive() {
      return Boolean(this.hasAudio && _audioEnabled);
    },
    property(name: string) {
      if (name === "ADBE Audio Group") {
        if (!levelsProp) return null;
        return {
          property(child: string) {
            if (child === "ADBE Audio Levels") return levelsProp;
            return null;
          }
        };
      }
      if (name === "ADBE Marker" && (opts.markerAccessor === undefined || opts.markerAccessor === "property")) {
        return markerProp;
      }
      return null;
    },
    _markerProp: markerProp,
    _levelsProp: levelsProp
  };

  if (opts.markerAccessor === "marker" || opts.markerAccessor === undefined) {
    layer.marker = markerProp;
  }
  if (opts.markerAccessor === "markerProperty") {
    layer.markerProperty = markerProp;
  }

  return layer;
}

// ---------------------------------------------------------------------------
// MCP Server + Client Test Helper
// ---------------------------------------------------------------------------

async function createAudioMcpClient() {
  const server = new McpServer({ name: "phase2-audio-test", version: "1.0.0" });
  registerAudioTools(server);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return { server, client };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("Phase 2 Audio Domain", () => {
  beforeEach(() => {
    mockedCallAE.mockReset();
  });

  afterEach(() => {
    mockedCallAE.mockReset();
  });

  describe("Toolset metadata and registration", () => {
    it("registers all new audio tools with accurate toolset, readOnly, access, and destructive metadata", () => {
      expect(getToolMetadata("ae_list_markers")).toEqual({
        toolset: "audio",
        readOnly: true,
        access: "readOnly",
        destructive: false
      });

      expect(getToolMetadata("ae_remove_markers")).toEqual({
        toolset: "audio",
        readOnly: false,
        access: "mutating",
        destructive: true
      });

      expect(getToolMetadata("ae_get_audio_levels")).toEqual({
        toolset: "audio",
        readOnly: true,
        access: "readOnly",
        destructive: false
      });

      expect(getToolMetadata("ae_add_markers")).toEqual({
        toolset: "audio",
        readOnly: false,
        access: "mutating",
        destructive: false
      });

      expect(getToolMetadata("ae_set_audio_level")).toEqual({
        toolset: "audio",
        readOnly: false,
        access: "mutating",
        destructive: false
      });
    });

    it("exposes all audio tools when AE_BRIDGE_TOOLSETS=audio", async () => {
      const surface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "audio" });
      const rawServer = new McpServer({ name: "audio-surface-test", version: "1.0.0" });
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

      expect(names).toContain("ae_list_markers");
      expect(names).toContain("ae_remove_markers");
      expect(names).toContain("ae_add_markers");
      expect(names).toContain("ae_set_audio_level");
      expect(names).toContain("ae_get_audio_levels");
      expect(names).toContain("list_toolsets");

      await client.close();
    });
  });

  describe("MCP tool Zod validation & mocked dispatcher", () => {
    it("ae_list_markers dispatches comp and layer requests cleanly", async () => {
      const { client } = await createAudioMcpClient();
      mockedCallAE.mockResolvedValueOnce({
        compId: 42,
        compName: "Main Comp",
        targetType: "comp",
        target: "Main Comp",
        count: 1,
        markers: [{ index: 1, time: 0.5, comment: "Intro" }]
      });

      const res = await client.callTool({ name: "ae_list_markers", arguments: {} });
      expect(res.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_list_markers", {});

      mockedCallAE.mockResolvedValueOnce({
        compId: 42,
        compName: "Main Comp",
        targetType: "layer",
        target: "VO",
        count: 0,
        markers: []
      });

      const layerRes = await client.callTool({
        name: "ae_list_markers",
        arguments: { layerRef: { layerName: "VO" } }
      });
      expect(layerRes.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_list_markers", {
        layerRef: { layerName: "VO" }
      });

      await client.close();
    });

    it("ae_remove_markers enforces confirm=true and selector validation before calling AE", async () => {
      const { client } = await createAudioMcpClient();

      // Missing confirm
      const noConfirm = await client.callTool({
        name: "ae_remove_markers",
        arguments: { all: true }
      });
      expect(noConfirm.isError).toBe(true);
      expect((noConfirm.content as any)[0].text).toMatch(/confirm=true/i);
      expect(mockedCallAE).not.toHaveBeenCalled();

      // confirm: false
      const falseConfirm = await client.callTool({
        name: "ae_remove_markers",
        arguments: { indices: [1], confirm: false }
      });
      expect(falseConfirm.isError).toBe(true);
      expect((falseConfirm.content as any)[0].text).toMatch(/confirm=true/i);
      expect(mockedCallAE).not.toHaveBeenCalled();

      // Missing selector
      const noSelector = await client.callTool({
        name: "ae_remove_markers",
        arguments: { confirm: true }
      });
      expect(noSelector.isError).toBe(true);
      expect((noSelector.content as any)[0].text).toMatch(/removal selector/i);
      expect(mockedCallAE).not.toHaveBeenCalled();

      // Conflicting selectors
      const conflict = await client.callTool({
        name: "ae_remove_markers",
        arguments: { all: true, indices: [1], confirm: true }
      });
      expect(conflict.isError).toBe(true);
      expect((conflict.content as any)[0].text).toMatch(/only one removal selector/i);
      expect(mockedCallAE).not.toHaveBeenCalled();

      // Inverted time range
      const badRange = await client.callTool({
        name: "ae_remove_markers",
        arguments: { startTime: 5, endTime: 2, confirm: true }
      });
      expect(badRange.isError).toBe(true);
      expect((badRange.content as any)[0].text).toMatch(/endTime.*startTime/i);
      expect(mockedCallAE).not.toHaveBeenCalled();

      // Invalid Zod 0-based index
      const zeroIndex = await client.callTool({
        name: "ae_remove_markers",
        arguments: { indices: [0], confirm: true }
      });
      expect(zeroIndex.isError).toBe(true);
      expect(mockedCallAE).not.toHaveBeenCalled();

      // Valid confirmed removal
      mockedCallAE.mockResolvedValueOnce({ removedCount: 2, remainingCount: 1, removed: [] });
      const ok = await client.callTool({
        name: "ae_remove_markers",
        arguments: { indices: [1, 3], confirm: true }
      });
      expect(ok.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_remove_markers", {
        indices: [1, 3],
        confirm: true
      });

      await client.close();
    });

    it("ae_add_markers supports both legacy and extended MarkerValue schemas", async () => {
      const { client } = await createAudioMcpClient();

      // Legacy payload
      mockedCallAE.mockResolvedValueOnce({ target: "Main Comp", count: 1, markers: [] });
      const legacyRes = await client.callTool({
        name: "ae_add_markers",
        arguments: {
          markers: [{ time: 1.0, comment: "Beat 1", duration: 0.25 }]
        }
      });
      expect(legacyRes.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_add_markers", {
        markers: [{ time: 1.0, comment: "Beat 1", duration: 0.25 }]
      });

      // Extended payload with chapter/url/frameTarget/cuePointName/params
      const richMarker = {
        time: 2.5,
        comment: "Chapter 1",
        duration: 1.0,
        chapter: "Opening",
        url: "https://example.com",
        frameTarget: "_blank",
        cuePointName: "cue_open",
        params: { scene: "intro", take: 2, active: true }
      };
      mockedCallAE.mockResolvedValueOnce({ target: "Main Comp", count: 1, markers: [richMarker] });
      const richRes = await client.callTool({
        name: "ae_add_markers",
        arguments: { markers: [richMarker] }
      });
      expect(richRes.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_add_markers", { markers: [richMarker] });

      // Invalid negative time rejected by Zod
      const badTime = await client.callTool({
        name: "ae_add_markers",
        arguments: { markers: [{ time: -1, comment: "Bad" }] }
      });
      expect(badTime.isError).toBe(true);

      await client.close();
    });

    it("ae_set_audio_level supports legacy db, scalar/stereo levelDb, and enabled toggle", async () => {
      const { client } = await createAudioMcpClient();

      // Legacy db scalar
      mockedCallAE.mockResolvedValueOnce({ hasAudio: true, audioEnabled: true, audioActive: true, levelDb: [-6, -6] });
      const legacy = await client.callTool({
        name: "ae_set_audio_level",
        arguments: { layerRef: { layerIndex: 1 }, db: -6 }
      });
      expect(legacy.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_set_audio_level", {
        layerRef: { layerIndex: 1 },
        db: -6
      });

      // Stereo levelDb + enabled
      mockedCallAE.mockResolvedValueOnce({ hasAudio: true, audioEnabled: false, audioActive: false, levelDb: [-3, -9] });
      const stereo = await client.callTool({
        name: "ae_set_audio_level",
        arguments: { layerRef: { layerName: "Music" }, levelDb: [-3, -9], enabled: false }
      });
      expect(stereo.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_set_audio_level", {
        layerRef: { layerName: "Music" },
        levelDb: [-3, -9],
        enabled: false
      });

      // Mute-only toggle
      mockedCallAE.mockResolvedValueOnce({ hasAudio: true, audioEnabled: false, audioActive: false, levelDb: [0, 0] });
      const muteOnly = await client.callTool({
        name: "ae_set_audio_level",
        arguments: { layerRef: { layerIndex: 1 }, enabled: false }
      });
      expect(muteOnly.isError).toBeFalsy();

      // Ambiguous both db and levelDb rejected
      const both = await client.callTool({
        name: "ae_set_audio_level",
        arguments: { layerRef: { layerIndex: 1 }, db: -6, levelDb: -12 }
      });
      expect(both.isError).toBe(true);
      expect((both.content as any)[0].text).toMatch(/not both/i);

      // Neither level nor enabled rejected
      const empty = await client.callTool({
        name: "ae_set_audio_level",
        arguments: { layerRef: { layerIndex: 1 } }
      });
      expect(empty.isError).toBe(true);
      expect((empty.content as any)[0].text).toMatch(/at least one/i);

      // Invalid 3-element tuple rejected by Zod
      const badTuple = await client.callTool({
        name: "ae_set_audio_level",
        arguments: { layerRef: { layerIndex: 1 }, levelDb: [-1, -2, -3] }
      });
      expect(badTuple.isError).toBe(true);

      await client.close();
    });

    it("ae_get_audio_levels validates params and dispatches cleanly", async () => {
      const { client } = await createAudioMcpClient();
      mockedCallAE.mockResolvedValueOnce({
        hasAudio: true,
        audioEnabled: true,
        audioActive: true,
        levelDb: [-6, -3],
        numKeys: 0,
        keyframes: []
      });

      const res = await client.callTool({
        name: "ae_get_audio_levels",
        arguments: { layerRef: { layerIndex: 1 }, time: 2.0 }
      });
      expect(res.isError).toBeFalsy();
      expect(mockedCallAE).toHaveBeenCalledWith("ae_get_audio_levels", {
        layerRef: { layerIndex: 1 },
        time: 2.0
      });

      const badTime = await client.callTool({
        name: "ae_get_audio_levels",
        arguments: { layerRef: { layerIndex: 1 }, time: -0.5 }
      });
      expect(badTime.isError).toBe(true);

      await client.close();
    });
  });

  describe("ExtendScript JSX execution (Node vm)", () => {
    it("ae_add_markers & ae_list_markers round-trip full MarkerValue metadata on comp and layer", () => {
      const layer = makeMockAudioLayer({ name: "VO Track", markerAccessor: "marker" });
      const { handlers, undoEvents } = createAudioVmHarness({ layers: [layer] });

      // Add rich comp markers
      const addRes = handlers.ae_add_markers({
        markers: [
          {
            time: 0.5,
            comment: "Intro",
            duration: 1.2,
            chapter: "Ch 1",
            url: "https://example.com/1",
            frameTarget: "_top",
            cuePointName: "intro_cue",
            params: { mood: "calm", intensity: 3, loop: false }
          },
          {
            time: 3.0,
            comment: "Drop"
          }
        ]
      });

      expect(addRes.compId).toBe(42);
      expect(addRes.targetType).toBe("comp");
      expect(addRes.count).toBe(2);
      expect(addRes.markers[0]).toMatchObject({
        time: 0.5,
        duration: 1.2,
        comment: "Intro",
        chapter: "Ch 1",
        url: "https://example.com/1",
        frameTarget: "_top",
        cuePointName: "intro_cue",
        parameters: { mood: "calm", intensity: "3", loop: "false" }
      });

      // Verify exact undo group name and balanced begin/end
      expect(undoEvents).toEqual([
        { op: "begin", name: "AE Bridge: ae_add_markers" },
        { op: "end" }
      ]);

      // List comp markers (read-only: must not open undo group)
      const listRes = handlers.ae_list_markers({});
      expect(undoEvents.length).toBe(2);
      expect(listRes.targetType).toBe("comp");
      expect(listRes.count).toBe(2);
      expect(listRes.markers[0]).toEqual({
        index: 1,
        time: 0.5,
        duration: 1.2,
        comment: "Intro",
        chapter: "Ch 1",
        url: "https://example.com/1",
        frameTarget: "_top",
        cuePointName: "intro_cue",
        parameters: { mood: "calm", intensity: "3", loop: "false" }
      });
      expect(listRes.markers[1]).toEqual({
        index: 2,
        time: 3.0,
        duration: 0,
        comment: "Drop",
        chapter: "",
        url: "",
        frameTarget: "",
        cuePointName: "",
        parameters: {}
      });

      // Add & list layer markers
      handlers.ae_add_markers({
        layerRef: { layerName: "VO Track" },
        markers: [{ time: 1.25, comment: "Line 1", cuePointName: "vo_1" }]
      });
      const layerList = handlers.ae_list_markers({ layerRef: { layerName: "VO Track" } });
      expect(layerList.targetType).toBe("layer");
      expect(layerList.layerName).toBe("VO Track");
      expect(layerList.layerIndex).toBe(1);
      expect(layerList.count).toBe(1);
      expect(layerList.markers[0].cuePointName).toBe("vo_1");
    });

    it("ae_list_markers safely guards MarkerValue without getParameters() or throwing getParameters()", () => {
      const brokenMarkerNoMethod = {
        comment: "Legacy",
        duration: 0,
        chapter: "",
        url: "",
        frameTarget: "",
        cuePointName: ""
      };
      const throwingMarker = {
        comment: "Throws",
        duration: 0.5,
        getParameters() {
          throw new Error("AE internal error");
        }
      };

      const layerPropOnly = makeMockAudioLayer({
        name: "PropOnly",
        markerAccessor: "markerProperty",
        markers: [{ time: 2.0, value: throwingMarker }]
      });

      const { handlers } = createAudioVmHarness({
        compMarkers: [{ time: 1.0, value: brokenMarkerNoMethod }],
        layers: [layerPropOnly]
      });

      const compRes = handlers.ae_list_markers({});
      expect(compRes.count).toBe(1);
      expect(compRes.markers[0].comment).toBe("Legacy");
      expect(compRes.markers[0].parameters).toEqual({});

      const layerRes = handlers.ae_list_markers({ layerRef: { layerIndex: 1 } });
      expect(layerRes.count).toBe(1);
      expect(layerRes.markers[0].comment).toBe("Throws");
      expect(layerRes.markers[0].parameters).toEqual({});
    });

    it("ae_remove_markers enforces JSX confirm guard and removes indices in strictly descending order", () => {
      const { handlers, comp, undoEvents } = createAudioVmHarness();
      handlers.ae_add_markers({
        markers: [
          { time: 1.0, comment: "M1" },
          { time: 2.0, comment: "M2" },
          { time: 3.0, comment: "M3" },
          { time: 4.0, comment: "M4" }
        ]
      });
      undoEvents.length = 0;

      // JSX defense-in-depth confirm guard (must not open undo group or mutate)
      expect(() => handlers.ae_remove_markers({ indices: [1] })).toThrow(/confirm=true/i);
      expect(() => handlers.ae_remove_markers({ indices: [1], confirm: false })).toThrow(/confirm=true/i);
      expect(undoEvents.length).toBe(0);
      expect(comp.markerProperty.numKeys).toBe(4);

      // Out-of-range index throws atomically before deleting anything
      expect(() =>
        handlers.ae_remove_markers({ indices: [1, 99], confirm: true })
      ).toThrow(/out of range/i);
      expect(comp.markerProperty.numKeys).toBe(4);
      // Undo group opened & properly closed in finally
      expect(undoEvents).toEqual([
        { op: "begin", name: "AE Bridge: ae_remove_markers" },
        { op: "end" }
      ]);
      undoEvents.length = 0;

      // Unsorted + duplicate indices [1, 3, 1] MUST call removeKey(3) BEFORE removeKey(1)
      const res = handlers.ae_remove_markers({ indices: [1, 3, 1], confirm: true });
      expect(comp.markerProperty._removedIndicesLog).toEqual([3, 1]);
      expect(res.removedCount).toBe(2);
      expect(res.remainingCount).toBe(2);
      expect(res.removed.map((m: any) => m.comment)).toEqual(["M1", "M3"]);
      expect(undoEvents).toEqual([
        { op: "begin", name: "AE Bridge: ae_remove_markers" },
        { op: "end" }
      ]);

      const remaining = handlers.ae_list_markers({});
      expect(remaining.markers.map((m: any) => m.comment)).toEqual(["M2", "M4"]);
    });

    it("ae_remove_markers supports inclusive time range and all=true on comp and layer markers", () => {
      const layer = makeMockAudioLayer({ name: "SFX", markerAccessor: "property" });
      const { handlers, comp } = createAudioVmHarness({ layers: [layer] });

      handlers.ae_add_markers({
        markers: [
          { time: 0.5, comment: "A" },
          { time: 1.0, comment: "B" },
          { time: 2.0, comment: "C" },
          { time: 3.5, comment: "D" }
        ]
      });

      // Remove inclusive range [1.0, 2.0] -> removes B and C in descending order [3, 2]
      const rangeRes = handlers.ae_remove_markers({
        startTime: 1.0,
        endTime: 2.0,
        confirm: true
      });
      expect(comp.markerProperty._removedIndicesLog).toEqual([3, 2]);
      expect(rangeRes.removedCount).toBe(2);
      expect(rangeRes.remainingCount).toBe(2);
      expect(rangeRes.removed.map((m: any) => m.comment)).toEqual(["B", "C"]);

      // Remove all remaining comp markers
      const allRes = handlers.ae_remove_markers({ all: true, confirm: true });
      expect(allRes.removedCount).toBe(2);
      expect(allRes.remainingCount).toBe(0);
      expect(handlers.ae_list_markers({}).count).toBe(0);

      // Layer markers all=true
      handlers.ae_add_markers({
        layerRef: { layerName: "SFX" },
        markers: [
          { time: 0.2, comment: "Hit 1" },
          { time: 0.8, comment: "Hit 2" }
        ]
      });
      const layerRemoved = handlers.ae_remove_markers({
        layerRef: { layerName: "SFX" },
        all: true,
        confirm: true
      });
      expect(layerRemoved.targetType).toBe("layer");
      expect(layerRemoved.removedCount).toBe(2);
      expect(layerRemoved.remainingCount).toBe(0);
    });

    it("ae_set_audio_level supports scalar, stereo, audioEnabled toggle, and keyframed properties", () => {
      const musicLayer = makeMockAudioLayer({
        name: "Music Bed",
        hasAudio: true,
        audioEnabled: true,
        levelsProp: createMockAudioLevelsProperty({ value: [0, 0] })
      });
      const keyframedLayer = makeMockAudioLayer({
        name: "Faded VO",
        hasAudio: true,
        audioEnabled: true,
        levelsProp: createMockAudioLevelsProperty({
          keyframes: [
            { time: 0, value: [-48, -48] },
            { time: 1, value: [0, 0] }
          ]
        })
      });
      const visualOnlyLayer = makeMockAudioLayer({
        name: "Background Solid",
        hasAudio: false,
        audioEnabled: false,
        levelsProp: null
      });

      const { handlers, undoEvents } = createAudioVmHarness({
        compTime: 2.0,
        layers: [musicLayer, keyframedLayer, visualOnlyLayer]
      });

      // Legacy scalar db
      const legacyRes = handlers.ae_set_audio_level({
        layerRef: { layerName: "Music Bed" },
        db: -12
      });
      expect(legacyRes).toMatchObject({
        compId: 42,
        layerIndex: 1,
        layerName: "Music Bed",
        hasAudio: true,
        audioEnabled: true,
        audioActive: true,
        levelDb: [-12, -12],
        audioLevelDb: -12
      });
      expect(undoEvents).toEqual([
        { op: "begin", name: "AE Bridge: ae_set_audio_level" },
        { op: "end" }
      ]);

      // Stereo [leftDb, rightDb] + mute
      const stereoRes = handlers.ae_set_audio_level({
        layerRef: { layerName: "Music Bed" },
        levelDb: [-3, -9],
        enabled: false
      });
      expect(stereoRes).toMatchObject({
        hasAudio: true,
        audioEnabled: false,
        audioActive: false,
        levelDb: [-3, -9],
        audioLevelDb: [-3, -9]
      });

      // Re-enable without changing levelDb
      const unmuteRes = handlers.ae_set_audio_level({
        layerRef: { layerName: "Music Bed" },
        enabled: true
      });
      expect(unmuteRes).toMatchObject({
        hasAudio: true,
        audioEnabled: true,
        audioActive: true,
        levelDb: [-3, -9]
      });

      // Keyframed layer updates via setValueAtTime at comp.time (2.0)
      const kfRes = handlers.ae_set_audio_level({
        layerRef: { layerName: "Faded VO" },
        levelDb: [-6, -6]
      });
      expect(kfRes.levelDb).toEqual([-6, -6]);
      expect(keyframedLayer._levelsProp.numKeys).toBe(3);
      expect(keyframedLayer._levelsProp.keyTime(3)).toBe(2.0);

      // Non-audio layer rejects both levelDb and enabled
      expect(() =>
        handlers.ae_set_audio_level({ layerRef: { layerName: "Background Solid" }, levelDb: 0 })
      ).toThrow(/hasAudio=false/i);
      expect(() =>
        handlers.ae_set_audio_level({ layerRef: { layerName: "Background Solid" }, enabled: true })
      ).toThrow(/hasAudio=false/i);
    });

    it("ae_get_audio_levels inspects audio state, stereo levels, keyframes, and non-audio layers without faking PCM", () => {
      const voLayer = makeMockAudioLayer({
        name: "Dialogue",
        hasAudio: true,
        audioEnabled: true,
        levelsProp: createMockAudioLevelsProperty({
          keyframes: [
            { time: 0, value: [-48, -48] },
            { time: 1.0, value: [-6, -3] },
            { time: 2.0, value: [0, 0] }
          ],
          expression: "value",
          expressionEnabled: true
        })
      });
      const textLayer = makeMockAudioLayer({
        name: "Title Text",
        hasAudio: false,
        audioEnabled: false,
        levelsProp: null
      });

      const { handlers, undoEvents } = createAudioVmHarness({
        compTime: 1.0,
        layers: [voLayer, textLayer]
      });

      const info = handlers.ae_get_audio_levels({
        layerRef: { layerName: "Dialogue" },
        time: 1.0
      });

      expect(undoEvents.length).toBe(0); // Read-only
      expect(info).toEqual({
        compId: 42,
        compName: "Main Comp",
        layerIndex: 1,
        layerName: "Dialogue",
        hasAudio: true,
        audioEnabled: true,
        audioActive: true,
        time: 1.0,
        levelDb: [-6, -3],
        numKeys: 3,
        keyframes: [
          { index: 1, time: 0, levelDb: [-48, -48] },
          { index: 2, time: 1.0, levelDb: [-6, -3] },
          { index: 3, time: 2.0, levelDb: [0, 0] }
        ],
        expressionEnabled: true,
        expression: "value"
      });

      // Interpolated evaluation at t=1.5
      const mid = handlers.ae_get_audio_levels({
        layerRef: { layerName: "Dialogue" },
        time: 1.5
      });
      expect(mid.levelDb).toEqual([-3, -1.5]);

      // Non-audio layer returns clean null/empty state without crashing
      const noAudio = handlers.ae_get_audio_levels({
        layerRef: { layerName: "Title Text" }
      });
      expect(noAudio).toEqual({
        compId: 42,
        compName: "Main Comp",
        layerIndex: 2,
        layerName: "Title Text",
        hasAudio: false,
        audioEnabled: false,
        audioActive: false,
        time: 1.0,
        levelDb: null,
        numKeys: 0,
        keyframes: [],
        expressionEnabled: false,
        expression: ""
      });
    });

    it("ae_add_markers throws clear error without partial mutation if MarkerValue.setParameters is unavailable", () => {
      const { handlers, comp } = createAudioVmHarness({ disableSetParameters: true });

      expect(() =>
        handlers.ae_add_markers({
          markers: [
            { time: 0.5, comment: "Plain" },
            { time: 1.0, comment: "Meta", params: { k: "v" } }
          ]
        })
      ).toThrow(/setParameters/i);
      expect(comp.markerProperty.numKeys).toBe(0);
    });
  });
});
