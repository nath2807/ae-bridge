import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { setCallDispatcher } from "../src/bridge.js";
import { getToolCatalog } from "../src/tools/registry.js";
import { getToolMetadata } from "../src/tools/toolsets.js";
import {
  registerShapeTools,
  listMasksSchema,
  addMaskSchema,
  updateMaskSchema,
  removeMaskSchema,
  addShapePathSchema,
  addShapeOperatorSchema
} from "../src/tools/shapes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const HELPERS_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx");
const SHAPES_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "shapes.jsx");

// Lightweight mock AE ExtendScript DOM for executing shapes.jsx inside Node vm
function createMockAEEnvironment(options?: { aeVersion?: string; offsetHasCopies?: boolean }) {
  const aeVersion = options?.aeVersion ?? "24.5.0";
  const offsetHasCopies = options?.offsetHasCopies ?? true;
  const undoStack: string[] = [];
  const undoHistory: Array<{ action: "begin" | "end"; name?: string }> = [];

  class MockShape {
    vertices: number[][] = [];
    inTangents: number[][] = [];
    outTangents: number[][] = [];
    closed = true;
  }

  class MockProperty {
    name: string;
    matchName: string;
    value: any;
    propertyIndex = 1;
    constructor(name: string, matchName: string, initialValue: any = 0) {
      this.name = name;
      this.matchName = matchName;
      this.value = initialValue;
    }
    setValue(v: any) {
      this.value = v;
    }
    valueAtTime(_t: number, _preExpr?: boolean) {
      return this.value;
    }
  }

  class MockPropertyGroup {
    name: string;
    matchName: string;
    propertyIndex = 1;
    children: any[] = [];
    maskMode: any = 6413; // MaskMode.ADD
    inverted = false;
    private parentGroup: MockPropertyGroup | null = null;

    constructor(name: string, matchName: string) {
      this.name = name;
      this.matchName = matchName;
    }

    get numProperties() {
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

    canAddProperty(matchName: string): boolean {
      return typeof matchName === "string" && matchName.length > 0;
    }

    addProperty(matchName: string): any {
      let item: any;
      if (matchName === "ADBE Mask Atom") {
        const idx = this.children.length + 1;
        const m = new MockPropertyGroup(`Mask ${idx}`, "ADBE Mask Atom");
        m.maskMode = 6413;
        m.inverted = false;
        m._push(new MockProperty("Mask Path", "ADBE Mask Shape", new MockShape()));
        m._push(new MockProperty("Mask Feather", "ADBE Mask Feather", [0, 0]));
        m._push(new MockProperty("Mask Opacity", "ADBE Mask Opacity", 100));
        m._push(new MockProperty("Mask Expansion", "ADBE Mask Expansion", 0));
        item = m;
      } else if (matchName === "ADBE Vector Group") {
        const idx = this.children.length + 1;
        const g = new MockPropertyGroup(`Group ${idx}`, "ADBE Vector Group");
        g._push(new MockPropertyGroup("Contents", "ADBE Vectors Group"));
        item = g;
      } else if (matchName === "ADBE Vector Shape - Group") {
        const g = new MockPropertyGroup("Path 1", "ADBE Vector Shape - Group");
        g._push(new MockProperty("Path", "ADBE Vector Shape", new MockShape()));
        item = g;
      } else if (matchName === "ADBE Vector Graphic - Fill") {
        const g = new MockPropertyGroup("Fill 1", "ADBE Vector Graphic - Fill");
        g._push(new MockProperty("Color", "ADBE Vector Fill Color", [1, 1, 1]));
        g._push(new MockProperty("Opacity", "ADBE Vector Fill Opacity", 100));
        item = g;
      } else if (matchName === "ADBE Vector Graphic - Stroke") {
        const g = new MockPropertyGroup("Stroke 1", "ADBE Vector Graphic - Stroke");
        g._push(new MockProperty("Color", "ADBE Vector Stroke Color", [1, 1, 1]));
        g._push(new MockProperty("Stroke Width", "ADBE Vector Stroke Width", 2));
        g._push(new MockProperty("Opacity", "ADBE Vector Stroke Opacity", 100));
        g._push(new MockProperty("Line Cap", "ADBE Vector Stroke Line Cap", 1));
        g._push(new MockProperty("Line Join", "ADBE Vector Stroke Line Join", 1));
        g._push(new MockPropertyGroup("Dashes", "ADBE Vector Stroke Dashes"));
        item = g;
      } else if (matchName.startsWith("ADBE Vector Stroke Dash") || matchName.startsWith("ADBE Vector Stroke Gap") || matchName === "ADBE Vector Stroke Offset") {
        item = new MockProperty(matchName, matchName, 10);
      } else if (matchName === "ADBE Vector Filter - Trim") {
        const g = new MockPropertyGroup("Trim Paths 1", matchName);
        g._push(new MockProperty("Start", "ADBE Vector Trim Start", 0));
        g._push(new MockProperty("End", "ADBE Vector Trim End", 100));
        g._push(new MockProperty("Offset", "ADBE Vector Trim Offset", 0));
        g._push(new MockProperty("Trim Multiple Shapes", "ADBE Vector Trim Type", 1));
        item = g;
      } else if (matchName === "ADBE Vector Filter - Repeater") {
        const g = new MockPropertyGroup("Repeater 1", matchName);
        g._push(new MockProperty("Copies", "ADBE Vector Repeater Copies", 3));
        g._push(new MockProperty("Offset", "ADBE Vector Repeater Offset", 0));
        g._push(new MockProperty("Composite", "ADBE Vector Repeater Order", 1));
        const tr = new MockPropertyGroup("Transform: Repeater 1", "ADBE Vector Repeater Transform");
        tr._push(new MockProperty("Position", "ADBE Vector Repeater Position", [100, 0]));
        tr._push(new MockProperty("Scale", "ADBE Vector Repeater Scale", [100, 100]));
        tr._push(new MockProperty("Rotation", "ADBE Vector Repeater Rotation", 0));
        tr._push(new MockProperty("Start Opacity", "ADBE Vector Repeater Opacity 1", 100));
        tr._push(new MockProperty("End Opacity", "ADBE Vector Repeater Opacity 2", 100));
        g._push(tr);
        item = g;
      } else if (matchName === "ADBE Vector Filter - Merge") {
        const g = new MockPropertyGroup("Merge Paths 1", matchName);
        g._push(new MockProperty("Mode", "ADBE Vector Merge Type", 1));
        item = g;
      } else if (matchName === "ADBE Vector Filter - Roughen") {
        const g = new MockPropertyGroup("Wiggle Paths 1", matchName);
        g._push(new MockProperty("Size", "ADBE Vector Roughen Size", 10));
        g._push(new MockProperty("Detail", "ADBE Vector Roughen Detail", 10));
        g._push(new MockProperty("Points", "ADBE Vector Roughen Points", 1));
        g._push(new MockProperty("Wiggles/Second", "ADBE Vector Temporal Freq", 2));
        g._push(new MockProperty("Correlation", "ADBE Vector Correlation", 50));
        g._push(new MockProperty("Random Seed", "ADBE Vector Random Seed", 0));
        item = g;
      } else if (matchName === "ADBE Vector Filter - Offset") {
        const g = new MockPropertyGroup("Offset Paths 1", matchName);
        g._push(new MockProperty("Amount", "ADBE Vector Offset Amount", 10));
        g._push(new MockProperty("Line Join", "ADBE Vector Offset Line Join", 1));
        g._push(new MockProperty("Miter Limit", "ADBE Vector Offset Miter Limit", 4));
        if (offsetHasCopies) {
          g._push(new MockProperty("Copies", "ADBE Vector Offset Copies", 1));
          g._push(new MockProperty("Copy Offset", "ADBE Vector Offset Copy Offset", 0));
        }
        item = g;
      } else if (matchName === "ADBE Vector Filter - RC") {
        const g = new MockPropertyGroup("Round Corners 1", matchName);
        g._push(new MockProperty("Radius", "ADBE Vector RoundCorner Radius", 10));
        item = g;
      } else {
        throw new Error(`Unsupported mock matchName: ${matchName}`);
      }

      this._push(item);
      return item;
    }

    _push(child: any) {
      child.parentGroup = this;
      this.children.push(child);
      this._reindex();
    }

    _reindex() {
      for (let i = 0; i < this.children.length; i++) {
        this.children[i].propertyIndex = i + 1;
      }
    }

    remove() {
      if (!this.parentGroup) return;
      const idx = this.parentGroup.children.indexOf(this);
      if (idx >= 0) {
        this.parentGroup.children.splice(idx, 1);
        this.parentGroup._reindex();
      }
    }
  }

  class MockAVLayer {
    index = 1;
    name: string;
    width = 1920;
    height = 1080;
    inPoint = 0;
    outPoint = 10;
    startTime = 0;
    enabled = true;
    threeDLayer = false;
    parent: any = null;
    nullLayer = false;
    adjustmentLayer = false;
    source: any = null;
    protected props: Map<string, MockPropertyGroup> = new Map();

    constructor(name: string) {
      this.name = name;
      this.props.set("ADBE Mask Parade", new MockPropertyGroup("Masks", "ADBE Mask Parade"));
    }

    property(key: string) {
      return this.props.get(key) ?? null;
    }
  }

  class MockShapeLayer extends MockAVLayer {
    constructor(name: string) {
      super(name);
      this.props.set("ADBE Root Vectors Group", new MockPropertyGroup("Contents", "ADBE Root Vectors Group"));
    }
  }

  class MockCameraLayer {
    index = 1;
    name = "Camera 1";
    inPoint = 0;
    outPoint = 10;
    startTime = 0;
    enabled = true;
    parent: any = null;
    property(_key: string) {
      return null;
    }
  }
  class MockLightLayer extends MockCameraLayer {}
  class MockTextLayer extends MockAVLayer {}
  class MockFolderItem {}
  class MockFootageItem {}
  class MockSolidSource {}

  class MockCompItem {
    id: number;
    name: string;
    width = 1920;
    height = 1080;
    duration = 10;
    frameRate = 30;
    private _layers: any[] = [];

    constructor(id: number, name: string) {
      this.id = id;
      this.name = name;
    }

    get numLayers() {
      return this._layers.length;
    }

    layer(index: number) {
      return this._layers[index - 1] ?? null;
    }

    layers = {
      addShape: () => {
        const sl = new MockShapeLayer(`Shape Layer ${this._layers.length + 1}`);
        this._addLayer(sl);
        return sl;
      },
      addSolidLayer: (name: string) => {
        const l = new MockAVLayer(name);
        this._addLayer(l);
        return l;
      },
      addCameraLayer: (name: string) => {
        const c = new MockCameraLayer();
        c.name = name;
        this._addLayer(c);
        return c;
      }
    };

    _addLayer(l: any) {
      this._layers.unshift(l);
      for (let i = 0; i < this._layers.length; i++) {
        this._layers[i].index = i + 1;
      }
    }
  }

  const comp = new MockCompItem(101, "MainComp");
  const solidLayer = comp.layers.addSolidLayer("Hero Solid");
  const shapeLayer = comp.layers.addShape();
  shapeLayer.name = "Existing Shape";
  const cameraLayer = comp.layers.addCameraLayer("Main Camera");

  const items: any[] = [undefined, comp];

  const MaskMode = {
    NONE: 6412,
    ADD: 6413,
    SUBTRACT: 6414,
    INTERSECT: 6415,
    LIGHTEN: 6416,
    DARKEN: 6417,
    DIFFERENCE: 6418
  };

  const sandbox: any = {
    app: {
      version: aeVersion,
      project: {
        activeItem: comp,
        numItems: 1,
        items
      },
      beginUndoGroup: (name: string) => {
        undoStack.push(name);
        undoHistory.push({ action: "begin", name });
      },
      endUndoGroup: () => {
        undoStack.pop();
        undoHistory.push({ action: "end" });
      }
    },
    CompItem: MockCompItem,
    AVLayer: MockAVLayer,
    ShapeLayer: MockShapeLayer,
    CameraLayer: MockCameraLayer,
    LightLayer: MockLightLayer,
    TextLayer: MockTextLayer,
    FolderItem: MockFolderItem,
    FootageItem: MockFootageItem,
    SolidSource: MockSolidSource,
    Shape: MockShape,
    MaskMode,
    $: {
      global: {
        aeBridge: {
          handlers: {}
        }
      }
    }
  };
  sandbox.$.global = sandbox.$.global;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(HELPERS_JSX_PATH, "utf-8"), ctx, { filename: "helpers.jsx" });
  // Expose helpers directly on context global just like ExtendScript $.global
  for (const [k, v] of Object.entries(sandbox.$.global)) {
    if (k !== "aeBridge") {
      sandbox[k] = v;
    }
  }
  vm.runInContext(fs.readFileSync(SHAPES_JSX_PATH, "utf-8"), ctx, { filename: "shapes.jsx" });

  return {
    handlers: sandbox.$.global.aeBridge.handlers as Record<string, (p: any) => any>,
    comp,
    solidLayer,
    shapeLayer,
    cameraLayer,
    undoStack,
    undoHistory
  };
}

describe("Phase 2: Shapes & Masks Domain", () => {
  describe("1. Registry & Toolset Metadata", () => {
    it("registers all 6 new tools in toolset 'shapes' with accurate safety classifications", () => {
      const expectedMeta: Record<
        string,
        { readOnly: boolean; access: "readOnly" | "mutating"; destructive: boolean }
      > = {
        ae_add_shape: { readOnly: false, access: "mutating", destructive: false },
        ae_list_masks: { readOnly: true, access: "readOnly", destructive: false },
        ae_add_mask: { readOnly: false, access: "mutating", destructive: false },
        ae_update_mask: { readOnly: false, access: "mutating", destructive: false },
        ae_remove_mask: { readOnly: false, access: "mutating", destructive: true },
        ae_add_shape_path: { readOnly: false, access: "mutating", destructive: false },
        ae_add_shape_operator: { readOnly: false, access: "mutating", destructive: false },
        ae_add_shape_gradient: { readOnly: false, access: "mutating", destructive: false }
      };

      const catalog = getToolCatalog();
      const shapesCatalog = catalog.filter((t) => t.toolset === "shapes");

      expect(shapesCatalog.map((t) => t.name).sort()).toEqual(Object.keys(expectedMeta).sort());

      for (const [name, expected] of Object.entries(expectedMeta)) {
        const meta = getToolMetadata(name);
        expect(meta, `Missing TOOL_METADATA for ${name}`).toBeDefined();
        expect(meta!.toolset).toBe("shapes");
        expect(meta!.readOnly).toBe(expected.readOnly);
        expect(meta!.access).toBe(expected.access);
        expect(meta!.destructive).toBe(expected.destructive);
      }
    });
  });

  describe("2. Zod Schema Validation", () => {
    it("validates listMasksSchema", () => {
      expect(listMasksSchema.parse({ layerRef: { layerName: "Solid 1" } })).toEqual({
        layerRef: { layerName: "Solid 1" }
      });
      expect(listMasksSchema.parse({ layerRef: { layerIndex: 2 }, time: 1.5 })).toMatchObject({
        time: 1.5
      });
      expect(() => listMasksSchema.parse({ layerRef: { layerIndex: 1 }, time: -1 })).toThrow();
    });

    it("validates addMaskSchema across rectangle, ellipse, and custom Bezier path", () => {
      const rect = addMaskSchema.parse({
        layerRef: { layerIndex: 1 },
        shapeType: "rectangle",
        bounds: { x: 100, y: 50, width: 400, height: 300 },
        feather: 12,
        expansion: -5,
        opacity: 80
      });
      expect(rect.maskMode).toBe("ADD");
      expect(rect.inverted).toBe(false);
      expect(rect.closed).toBe(true);

      const pathMask = addMaskSchema.parse({
        layerRef: { layerName: "Footage" },
        shapeType: "path",
        vertices: [[0, 0], [100, 0], [100, 100]],
        inTangents: [[0, 0], [-10, 0], [0, -10]],
        outTangents: [[10, 0], [0, 10], [0, 0]],
        closed: false,
        maskMode: "SUBTRACT",
        inverted: true,
        feather: [8, 16]
      });
      expect(pathMask.closed).toBe(false);
      expect(pathMask.maskMode).toBe("SUBTRACT");

      // Reject path without vertices
      expect(() =>
        addMaskSchema.parse({ layerRef: { layerIndex: 1 }, shapeType: "path" })
      ).toThrow(/vertices/i);

      // Reject path with mismatched tangent count
      expect(() =>
        addMaskSchema.parse({
          layerRef: { layerIndex: 1 },
          shapeType: "path",
          vertices: [[0, 0], [100, 0], [100, 100]],
          inTangents: [[0, 0]]
        })
      ).toThrow(/inTangents length/i);

      // Reject invalid maskMode, negative feather, out-of-range opacity
      expect(() =>
        addMaskSchema.parse({ layerRef: { layerIndex: 1 }, maskMode: "MULTIPLY" })
      ).toThrow();
      expect(() =>
        addMaskSchema.parse({ layerRef: { layerIndex: 1 }, feather: -2 })
      ).toThrow();
      expect(() =>
        addMaskSchema.parse({ layerRef: { layerIndex: 1 }, opacity: 150 })
      ).toThrow();
    });

    it("validates updateMaskSchema and removeMaskSchema maskRef forms", () => {
      expect(updateMaskSchema.parse({ layerRef: { layerIndex: 1 }, maskRef: 1, opacity: 50 }).opacity).toBe(50);
      expect(updateMaskSchema.parse({ layerRef: { layerIndex: 1 }, maskRef: "Mask 1", inverted: true }).inverted).toBe(true);
      expect(
        updateMaskSchema.parse({
          layerRef: { layerIndex: 1 },
          maskRef: { maskName: "Hero Mask" },
          name: "Renamed Mask"
        }).name
      ).toBe("Renamed Mask");

      expect(() => updateMaskSchema.parse({ layerRef: { layerIndex: 1 }, maskRef: {} })).toThrow(/maskRef/i);
      expect(() => updateMaskSchema.parse({ layerRef: { layerIndex: 1 }, maskRef: 0 })).toThrow();
      expect(() => removeMaskSchema.parse({ layerRef: { layerIndex: 1 }, maskRef: {} })).toThrow(/maskRef/i);
    });

    it("validates addShapePathSchema fill, stroke, lineCap, lineJoin, dashes, and tangents", () => {
      const valid = addShapePathSchema.parse({
        name: "Custom Ribbon",
        groupName: "Ribbon Path",
        vertices: [[0, 0], [200, 100], [400, 0]],
        inTangents: [[0, 0], [-50, 0], [-50, 0]],
        outTangents: [[50, 0], [50, 0], [0, 0]],
        closed: false,
        fill: { color: "#FF5500", opacity: 90 },
        stroke: {
          color: [0.1, 0.2, 0.9],
          width: 6,
          opacity: 100,
          lineCap: "round",
          lineJoin: "bevel",
          dashes: [20, 10, 5, 10],
          dashOffset: 4
        }
      });
      expect(valid.stroke?.dashes).toEqual([20, 10, 5, 10]);

      // Reject too few vertices
      expect(() => addShapePathSchema.parse({ vertices: [[0, 0]] })).toThrow();
      // Reject mismatched outTangents
      expect(() =>
        addShapePathSchema.parse({
          vertices: [[0, 0], [100, 0]],
          outTangents: [[0, 0], [10, 0], [20, 0]]
        })
      ).toThrow(/outTangents length/i);
      // Reject > 6 dash entries or non-positive dash
      expect(() =>
        addShapePathSchema.parse({
          vertices: [[0, 0], [100, 0]],
          stroke: { dashes: [10, 5, 10, 5, 10, 5, 10] }
        })
      ).toThrow();
      expect(() =>
        addShapePathSchema.parse({
          vertices: [[0, 0], [100, 0]],
          stroke: { dashes: [0, 5] }
        })
      ).toThrow();
      // Reject invalid lineCap
      expect(() =>
        addShapePathSchema.parse({
          vertices: [[0, 0], [100, 0]],
          stroke: { lineCap: "square" }
        })
      ).toThrow();
    });

    it("validates addShapeOperatorSchema strictly per operator type", () => {
      expect(
        addShapeOperatorSchema.parse({
          layerRef: { layerName: "Logo" },
          operator: "trim",
          settings: { start: 0, end: 75, offset: 45, trimMultipleShapes: "individually" }
        }).operator
      ).toBe("trim");

      expect(
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "repeater",
          settings: {
            copies: 6,
            offset: -1,
            composite: "above",
            position: [120, 0],
            scale: [95, 95],
            rotation: 15,
            startOpacity: 100,
            endOpacity: 20
          }
        }).operator
      ).toBe("repeater");

      expect(
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "merge",
          settings: { mode: "excludeIntersections" }
        }).operator
      ).toBe("merge");

      expect(
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "wiggle",
          settings: {
            size: 18,
            detail: 12,
            points: "smooth",
            wigglesPerSecond: 3,
            correlation: 60,
            randomSeed: 42
          }
        }).operator
      ).toBe("wiggle");

      expect(
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "offset",
          settings: { amount: 15, lineJoin: "round", miterLimit: 4, copies: 3, copyOffset: 8 }
        }).operator
      ).toBe("offset");

      expect(
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "roundCorners",
          settings: { radius: 24 }
        }).operator
      ).toBe("roundCorners");

      // Strictly reject settings belonging to a DIFFERENT operator
      expect(() =>
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "trim",
          settings: { radius: 10 }
        })
      ).toThrow();

      expect(() =>
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "roundCorners",
          settings: { start: 10 }
        })
      ).toThrow();

      expect(() =>
        addShapeOperatorSchema.parse({
          layerRef: { layerIndex: 1 },
          operator: "merge",
          settings: { mode: "xor" }
        })
      ).toThrow();
    });
  });

  describe("3. MCP Server + Mocked Dispatcher & Destructive Confirm Guard", () => {
    let client: Client;
    let server: McpServer;
    let dispatched: Array<{ method: string; params: any }>;

    beforeEach(async () => {
      dispatched = [];
      setCallDispatcher(async (method, params) => {
        dispatched.push({ method, params });
        return { ok: true, method, echo: params };
      });

      server = new McpServer({ name: "shapes-test-server", version: "1.0.0" });
      registerShapeTools(server);

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      await server.connect(serverTransport);
      client = new Client({ name: "shapes-test-client", version: "1.0.0" }, { capabilities: {} });
      await client.connect(clientTransport);
    });

    afterEach(async () => {
      setCallDispatcher(null);
      await client.close();
    });

    it("dispatches ae_list_masks, ae_add_mask, and ae_update_mask with validated JSON params", async () => {
      const listRes = await client.callTool({
        name: "ae_list_masks",
        arguments: { layerRef: { layerIndex: 1 } }
      });
      expect(listRes.isError).toBeFalsy();
      expect(dispatched[0].method).toBe("ae_list_masks");

      const addRes = await client.callTool({
        name: "ae_add_mask",
        arguments: {
          layerRef: { layerName: "BG" },
          shapeType: "ellipse",
          bounds: { x: 10, y: 20, width: 300, height: 200 },
          maskMode: "INTERSECT",
          feather: [10, 10]
        }
      });
      expect(addRes.isError).toBeFalsy();
      expect(dispatched[1].method).toBe("ae_add_mask");
      expect(dispatched[1].params.maskMode).toBe("INTERSECT");

      const updRes = await client.callTool({
        name: "ae_update_mask",
        arguments: {
          layerRef: { layerName: "BG" },
          maskRef: 1,
          inverted: true,
          expansion: 12
        }
      });
      expect(updRes.isError).toBeFalsy();
      expect(dispatched[2].method).toBe("ae_update_mask");
      expect(dispatched[2].params.inverted).toBe(true);
    });

    it("blocks ae_remove_mask when confirm is missing or false, and allows when confirm=true", async () => {
      const missingConfirm = await client.callTool({
        name: "ae_remove_mask",
        arguments: {
          layerRef: { layerIndex: 1 },
          maskRef: 1
        }
      });
      expect(missingConfirm.isError).toBe(true);
      expect((missingConfirm.content as any)[0].text).toMatch(/ae_remove_mask.*confirm=true/i);
      expect(dispatched.length).toBe(0);

      const falseConfirm = await client.callTool({
        name: "ae_remove_mask",
        arguments: {
          layerRef: { layerIndex: 1 },
          maskRef: "Mask 1",
          confirm: false
        }
      });
      expect(falseConfirm.isError).toBe(true);
      expect((falseConfirm.content as any)[0].text).toMatch(/ae_remove_mask.*confirm=true/i);
      expect(dispatched.length).toBe(0);

      const confirmed = await client.callTool({
        name: "ae_remove_mask",
        arguments: {
          layerRef: { layerIndex: 1 },
          maskRef: "Mask 1",
          confirm: true
        }
      });
      expect(confirmed.isError).toBeFalsy();
      expect(dispatched.length).toBe(1);
      expect(dispatched[0].method).toBe("ae_remove_mask");
      expect(dispatched[0].params.confirm).toBe(true);
    });

    it("dispatches ae_add_shape_path and ae_add_shape_operator and rejects invalid cross-field inputs before dispatch", async () => {
      const pathRes = await client.callTool({
        name: "ae_add_shape_path",
        arguments: {
          name: "Wave",
          groupName: "Wave Group",
          vertices: [[0, 0], [100, 50], [200, 0]],
          closed: false,
          stroke: { color: "#00FFAA", width: 4, lineCap: "round", dashes: [12, 6] }
        }
      });
      expect(pathRes.isError).toBeFalsy();
      expect(dispatched[0].method).toBe("ae_add_shape_path");

      const opRes = await client.callTool({
        name: "ae_add_shape_operator",
        arguments: {
          layerRef: { layerName: "Wave" },
          groupName: "Wave Group",
          operator: "trim",
          settings: { start: 10, end: 90, offset: 30, trimMultipleShapes: "simultaneously" }
        }
      });
      expect(opRes.isError).toBeFalsy();
      expect(dispatched[1].method).toBe("ae_add_shape_operator");

      // Mismatched settings for operator must return toolError without calling dispatcher
      const badOpRes = await client.callTool({
        name: "ae_add_shape_operator",
        arguments: {
          layerRef: { layerName: "Wave" },
          operator: "trim",
          settings: { radius: 15 }
        }
      });
      expect(badOpRes.isError).toBe(true);
      expect(dispatched.length).toBe(2);
    });
  });

  describe("4. ExtendScript Handler Execution & Safety Verification (shapes.jsx)", () => {
    it("contains no eval(), wraps every mutating handler in AE Bridge undo groups with try/finally", () => {
      const src = fs.readFileSync(SHAPES_JSX_PATH, "utf-8");
      expect(src).not.toMatch(/\beval\s*\(/);

      for (const tool of [
        "ae_add_mask",
        "ae_update_mask",
        "ae_remove_mask",
        "ae_add_shape_path",
        "ae_add_shape_operator"
      ]) {
        expect(src).toContain(`app.beginUndoGroup("AE Bridge: ${tool}")`);
      }
      const endMatches = src.match(/finally\s*\{\s*app\.endUndoGroup\(\);\s*\}/g) ?? [];
      expect(endMatches.length).toBe(5);
    });

    it("executes Masks CRUD end-to-end in mock AE DOM with proper Bezier geometry and undo pairing", () => {
      const env = createMockAEEnvironment();
      const { handlers, undoStack, undoHistory } = env;

      // 1. Add rectangle mask
      const rectRes = handlers.ae_add_mask({
        layerRef: { layerName: "Hero Solid" },
        shapeType: "rectangle",
        bounds: { x: 100, y: 200, width: 400, height: 300 },
        maskMode: "ADD",
        feather: 15,
        expansion: 4,
        opacity: 85,
        name: "Rect Mask"
      });
      expect(rectRes.mask.name).toBe("Rect Mask");
      expect(rectRes.mask.vertices).toEqual([
        [100, 200],
        [500, 200],
        [500, 500],
        [100, 500]
      ]);
      expect(rectRes.mask.feather).toEqual([15, 15]);
      expect(rectRes.mask.expansion).toBe(4);
      expect(rectRes.mask.opacity).toBe(85);
      expect(rectRes.mask.maskMode).toBe("ADD");
      expect(undoStack.length).toBe(0);
      expect(undoHistory[0]).toEqual({ action: "begin", name: "AE Bridge: ae_add_mask" });
      expect(undoHistory[1]).toEqual({ action: "end" });

      // 2. Add ellipse mask and verify Bezier kappa tangents
      const ellRes = handlers.ae_add_mask({
        layerRef: { layerName: "Hero Solid" },
        shapeType: "ellipse",
        bounds: { x: 0, y: 0, width: 200, height: 100 },
        maskMode: "SUBTRACT",
        inverted: true,
        name: "Ellipse Mask"
      });
      expect(ellRes.mask.vertices).toEqual([
        [100, 0],
        [200, 50],
        [100, 100],
        [0, 50]
      ]);
      expect(ellRes.mask.outTangents[0][0]).toBeCloseTo(55.228475, 4);
      expect(ellRes.mask.inTangents[0][0]).toBeCloseTo(-55.228475, 4);
      expect(ellRes.mask.maskMode).toBe("SUBTRACT");
      expect(ellRes.mask.inverted).toBe(true);

      // 3. Add custom Bezier path mask
      const customRes = handlers.ae_add_mask({
        layerRef: { layerName: "Hero Solid" },
        shapeType: "path",
        vertices: [[0, 0], [100, 0], [50, 100]],
        closed: false,
        maskMode: "DIFFERENCE",
        name: "Triangle Open"
      });
      expect(customRes.mask.closed).toBe(false);
      expect(customRes.mask.inTangents).toEqual([[0, 0], [0, 0], [0, 0]]);

      // 4. List masks (read-only: does not push undo group)
      const histBeforeList = undoHistory.length;
      const listRes = handlers.ae_list_masks({ layerRef: { layerName: "Hero Solid" } });
      expect(listRes.maskCount).toBe(3);
      expect(listRes.masks.map((m: any) => m.name)).toEqual(["Rect Mask", "Ellipse Mask", "Triangle Open"]);
      expect(undoHistory.length).toBe(histBeforeList);

      // 5. Update mask by name
      const updRes = handlers.ae_update_mask({
        layerRef: { layerName: "Hero Solid" },
        maskRef: "Rect Mask",
        name: "Updated Rect",
        maskMode: "LIGHTEN",
        inverted: true,
        feather: [5, 25],
        opacity: 60
      });
      expect(updRes.updated).toBe(true);
      expect(updRes.mask.name).toBe("Updated Rect");
      expect(updRes.mask.maskMode).toBe("LIGHTEN");
      expect(updRes.mask.feather).toEqual([5, 25]);
      expect(updRes.mask.opacity).toBe(60);

      // 6. Remove mask: defense-in-depth blocks without confirm=true
      expect(() =>
        handlers.ae_remove_mask({ layerRef: { layerName: "Hero Solid" }, maskRef: 2 })
      ).toThrow(/confirm=true/i);

      // Remove mask with confirm=true
      const remRes = handlers.ae_remove_mask({
        layerRef: { layerName: "Hero Solid" },
        maskRef: "Ellipse Mask",
        confirm: true
      });
      expect(remRes.removed).toBe(true);
      expect(remRes.mask.name).toBe("Ellipse Mask");
      expect(remRes.remainingMasks).toBe(2);
      expect(undoStack.length).toBe(0);

      // Error during mutating call still closes undo group via finally
      expect(() =>
        handlers.ae_remove_mask({
          layerRef: { layerName: "Hero Solid" },
          maskRef: "Nonexistent",
          confirm: true
        })
      ).toThrow(/not found/i);
      expect(undoStack.length).toBe(0);

      // Camera layer without masks returns empty mask list cleanly
      const camList = handlers.ae_list_masks({ layerRef: { layerName: "Main Camera" } });
      expect(camList.maskCount).toBe(0);
      expect(camList.masks).toEqual([]);
    });

    it("executes ae_add_shape_path and all 6 ae_add_shape_operator types in mock AE DOM", () => {
      const env = createMockAEEnvironment();
      const { handlers, undoStack } = env;

      // 1. Create new shape layer with Bezier path + fill + stroke + dashes
      const newPath = handlers.ae_add_shape_path({
        name: "Bezier Badge",
        groupName: "Outer Ring",
        vertices: [[0, -100], [100, 0], [0, 100], [-100, 0]],
        inTangents: [[-55, 0], [0, -55], [55, 0], [0, 55]],
        outTangents: [[55, 0], [0, 55], [-55, 0], [0, -55]],
        closed: true,
        fill: { color: "#112233", opacity: 80 },
        stroke: {
          color: "#FFFFFF",
          width: 8,
          opacity: 90,
          lineCap: "round",
          lineJoin: "bevel",
          dashes: [24, 12],
          dashOffset: 5
        }
      });
      expect(newPath.createdNewLayer).toBe(true);
      expect(newPath.layer.name).toBe("Bezier Badge");
      expect(newPath.groupName).toBe("Outer Ring");
      expect(newPath.vertexCount).toBe(4);
      expect(newPath.stroke.dashes).toEqual([24, 12]);
      expect(newPath.stroke.dashOffset).toBe(5);
      expect(newPath.stroke.lineCap).toBe("round");
      expect(newPath.stroke.lineJoin).toBe("bevel");
      expect(newPath.fill.opacity).toBe(80);

      // 2. Append second ADBE Vector Group to existing Shape Layer
      const appendPath = handlers.ae_add_shape_path({
        layerRef: { layerName: "Bezier Badge" },
        groupName: "Inner Accent",
        vertices: [[-40, 0], [40, 0]],
        closed: false,
        stroke: { color: [1, 0.5, 0], width: 4 }
      });
      expect(appendPath.createdNewLayer).toBe(false);
      expect(appendPath.groupName).toBe("Inner Accent");
      expect(appendPath.groupIndex).toBe(2);

      // Reject non-shape layer
      expect(() =>
        handlers.ae_add_shape_path({
          layerRef: { layerName: "Hero Solid" },
          vertices: [[0, 0], [10, 10]]
        })
      ).toThrow(/not a Shape Layer/i);
      expect(undoStack.length).toBe(0);

      // 3. Test all 6 operators (root + named group)
      const trimRes = handlers.ae_add_shape_operator({
        layerRef: { layerName: "Bezier Badge" },
        groupName: "Inner Accent",
        operator: "trim",
        settings: { start: 5, end: 85, offset: 90, trimMultipleShapes: "individually" }
      });
      expect(trimRes.matchName).toBe("ADBE Vector Filter - Trim");
      expect(trimRes.targetGroup).toBe("Inner Accent");
      expect(trimRes.settings).toEqual({
        start: 5,
        end: 85,
        offset: 90,
        trimMultipleShapes: "individually"
      });

      const repRes = handlers.ae_add_shape_operator({
        layerRef: { layerName: "Bezier Badge" },
        operator: "repeater",
        settings: {
          copies: 5,
          offset: 0,
          composite: "above",
          position: [50, 10],
          scale: 90,
          rotation: 12,
          startOpacity: 100,
          endOpacity: 10
        }
      });
      expect(repRes.matchName).toBe("ADBE Vector Filter - Repeater");
      expect(repRes.targetGroup).toBeNull();
      expect(repRes.settings.scale).toEqual([90, 90]);

      const mergeRes = handlers.ae_add_shape_operator({
        layerRef: { layerName: "Bezier Badge" },
        operator: "merge",
        settings: { mode: "subtract" }
      });
      expect(mergeRes.matchName).toBe("ADBE Vector Filter - Merge");
      expect(mergeRes.settings.mode).toBe("subtract");

      const wigRes = handlers.ae_add_shape_operator({
        layerRef: { layerName: "Bezier Badge" },
        operator: "wiggle",
        settings: {
          size: 14,
          detail: 8,
          points: "smooth",
          wigglesPerSecond: 4,
          correlation: 75,
          randomSeed: 7
        }
      });
      expect(wigRes.matchName).toBe("ADBE Vector Filter - Roughen");
      expect(wigRes.settings.points).toBe("smooth");

      const offRes = handlers.ae_add_shape_operator({
        layerRef: { layerName: "Bezier Badge" },
        operator: "offset",
        settings: { amount: 12, lineJoin: "miter", miterLimit: 6, copies: 2, copyOffset: 4 }
      });
      expect(offRes.matchName).toBe("ADBE Vector Filter - Offset");
      expect(offRes.settings.copies).toBe(2);

      const rcRes = handlers.ae_add_shape_operator({
        layerRef: { layerName: "Bezier Badge" },
        groupName: "Outer Ring",
        operator: "roundCorners",
        name: "Smooth Corners",
        settings: { radius: 18 }
      });
      expect(rcRes.matchName).toBe("ADBE Vector Filter - RC");
      expect(rcRes.operatorName).toBe("Smooth Corners");
      expect(rcRes.settings.radius).toBe(18);
      expect(undoStack.length).toBe(0);
    });

    it("returns clear version error when Offset Paths copies/copyOffset is unavailable on older AE", () => {
      const env = createMockAEEnvironment({ aeVersion: "17.1.0", offsetHasCopies: false });
      expect(() =>
        env.handlers.ae_add_shape_operator({
          layerRef: { layerName: "Existing Shape" },
          operator: "offset",
          settings: { amount: 10, copies: 3 }
        })
      ).toThrow(/unsupported in AE 17\.1\.0.*AE 17\.5\+/i);
      expect(env.undoStack.length).toBe(0);
    });
  });
});
