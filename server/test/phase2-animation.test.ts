import { describe, it, expect, vi, beforeEach } from "vitest";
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

import {
  dropdownItemsSchema,
  keyframeInterpolationSchema,
  keyframeItemSchema,
  spatialTangentSchema
} from "../src/tools/schemas.js";
import { registerAnimationTools } from "../src/tools/animation.js";
import { registerRigTools } from "../src/tools/rigs.js";
import { getToolMetadata } from "../src/tools/toolsets.js";
import { getToolCatalog } from "../src/tools/registry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

// ---------------------------------------------------------------------------
// Realistic Mock AE DOM for Node vm ExtendScript JSX testing
// ---------------------------------------------------------------------------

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

class MockKeyframeEase {
  speed: number;
  influence: number;
  constructor(speed: number, influence: number) {
    this.speed = speed;
    this.influence = influence;
  }
}

interface MockKey {
  time: number;
  value: any;
  inInterpolationType: number;
  outInterpolationType: number;
  inTemporalEase: MockKeyframeEase[];
  outTemporalEase: MockKeyframeEase[];
  inSpatialTangent: number[];
  outSpatialTangent: number[];
  spatialAutoBezier: boolean;
  spatialContinuous: boolean;
  roving: boolean;
}

class MockProperty {
  propertyType = PropertyType.PROPERTY;
  name: string;
  matchName: string;
  propertyValueType: number;
  isSpatial: boolean;
  canSetExpression: boolean;
  canVaryOverTime = true;
  isModified = false;
  expression = "";
  expressionEnabled = false;
  expressionError = "";
  parentProperty: MockPropertyGroup | null = null;
  isDropdownEffect?: boolean;
  dropdownItems: string[] = [];
  private _value: any;
  private _keys: MockKey[] = [];
  public calls: Array<{ fn: string; args: any[] }> = [];
  public setPropertyParameters?: (items: string[]) => MockProperty;

  constructor(opts: {
    name: string;
    matchName: string;
    propertyValueType: number;
    value: any;
    canSetExpression?: boolean;
    isDropdownEffect?: boolean;
    supportsSetPropertyParameters?: boolean;
  }) {
    this.name = opts.name;
    this.matchName = opts.matchName;
    this.propertyValueType = opts.propertyValueType;
    this.isSpatial =
      opts.propertyValueType === PropertyValueType.TwoD_SPATIAL ||
      opts.propertyValueType === PropertyValueType.ThreeD_SPATIAL;
    this._value = opts.value;
    this.canSetExpression = opts.canSetExpression ?? true;

    if (opts.isDropdownEffect !== undefined) {
      this.isDropdownEffect = opts.isDropdownEffect;
    }

    if (opts.supportsSetPropertyParameters !== false && opts.isDropdownEffect) {
      this.setPropertyParameters = (items: string[]) => {
        this.calls.push({ fn: "setPropertyParameters", args: [items] });
        // Simulate AE 17.0.1+ rebuilding and returning a fresh Property reference
        const rebuilt = new MockProperty({
          name: this.name,
          matchName: this.matchName,
          propertyValueType: this.propertyValueType,
          value: this._value,
          canSetExpression: this.canSetExpression,
          isDropdownEffect: true,
          supportsSetPropertyParameters: true
        });
        rebuilt.dropdownItems = [...items];
        rebuilt.parentProperty = this.parentProperty;
        if (this.parentProperty) {
          this.parentProperty.replaceChild(this, rebuilt);
        }
        return rebuilt;
      };
    }
  }

  get value() {
    return this._value;
  }

  get numKeys() {
    return this._keys.length;
  }

  get hasExpression() {
    return this.expression.length > 0;
  }

  setValue(v: any) {
    this._value = v;
  }

  setValueAtTime(time: number, value: any) {
    const dim = this.propertyValueType === PropertyValueType.TwoD_SPATIAL ? 2 : 3;
    const zero = dim === 2 ? [0, 0] : [0, 0, 0];
    const existing = this._keys.find((k) => Math.abs(k.time - time) <= 0.0001);
    if (existing) {
      existing.value = value;
      return;
    }
    this._keys.push({
      time,
      value,
      inInterpolationType: KeyframeInterpolationType.LINEAR,
      outInterpolationType: KeyframeInterpolationType.LINEAR,
      inTemporalEase: [new MockKeyframeEase(0, 33.33)],
      outTemporalEase: [new MockKeyframeEase(0, 33.33)],
      inSpatialTangent: [...zero],
      outSpatialTangent: [...zero],
      spatialAutoBezier: false,
      spatialContinuous: false,
      roving: false
    });
    this._keys.sort((a, b) => a.time - b.time);
  }

  nearestKeyIndex(time: number): number {
    if (this._keys.length === 0) throw new Error("No keys");
    let bestIdx = 1;
    let bestDist = Infinity;
    for (let i = 0; i < this._keys.length; i++) {
      const d = Math.abs(this._keys[i].time - time);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i + 1;
      }
    }
    return bestIdx;
  }

  private getKey(k: number): MockKey {
    if (k < 1 || k > this._keys.length) throw new Error(`Key index ${k} out of range`);
    return this._keys[k - 1];
  }

  keyTime(k: number) {
    return this.getKey(k).time;
  }

  keyValue(k: number) {
    return this.getKey(k).value;
  }

  removeKey(k: number) {
    this._keys.splice(k - 1, 1);
  }

  keyInInterpolationType(k: number) {
    return this.getKey(k).inInterpolationType;
  }

  keyOutInterpolationType(k: number) {
    return this.getKey(k).outInterpolationType;
  }

  setInterpolationTypeAtKey(k: number, inType: number, outType?: number) {
    const key = this.getKey(k);
    key.inInterpolationType = inType;
    key.outInterpolationType = outType !== undefined ? outType : inType;
    this.calls.push({ fn: "setInterpolationTypeAtKey", args: [k, inType, key.outInterpolationType] });
  }

  setTemporalEaseAtKey(k: number, inEase: MockKeyframeEase[], outEase?: MockKeyframeEase[]) {
    const key = this.getKey(k);
    key.inTemporalEase = inEase;
    key.outTemporalEase = outEase || inEase;
    key.inInterpolationType = KeyframeInterpolationType.BEZIER;
    key.outInterpolationType = KeyframeInterpolationType.BEZIER;
    this.calls.push({ fn: "setTemporalEaseAtKey", args: [k, inEase, outEase] });
  }

  keyInSpatialTangent(k: number) {
    return [...this.getKey(k).inSpatialTangent];
  }

  keyOutSpatialTangent(k: number) {
    return [...this.getKey(k).outSpatialTangent];
  }

  setSpatialTangentsAtKey(k: number, inTangent: number[], outTangent?: number[]) {
    if (!this.isSpatial) throw new Error("Not spatial");
    const key = this.getKey(k);
    key.inSpatialTangent = [...inTangent];
    key.outSpatialTangent = outTangent ? [...outTangent] : inTangent.map((n) => -n);
    key.spatialAutoBezier = false;
    this.calls.push({ fn: "setSpatialTangentsAtKey", args: [k, [...inTangent], [...key.outSpatialTangent]] });
  }

  keySpatialAutoBezier(k: number) {
    return this.getKey(k).spatialAutoBezier;
  }

  setSpatialAutoBezierAtKey(k: number, flag: boolean) {
    if (!this.isSpatial) throw new Error("Not spatial");
    this.getKey(k).spatialAutoBezier = Boolean(flag);
    this.calls.push({ fn: "setSpatialAutoBezierAtKey", args: [k, Boolean(flag)] });
  }

  keySpatialContinuous(k: number) {
    return this.getKey(k).spatialContinuous;
  }

  setSpatialContinuousAtKey(k: number, flag: boolean) {
    if (!this.isSpatial) throw new Error("Not spatial");
    this.getKey(k).spatialContinuous = Boolean(flag);
    this.calls.push({ fn: "setSpatialContinuousAtKey", args: [k, Boolean(flag)] });
  }

  keyRoving(k: number) {
    return this.getKey(k).roving;
  }

  setRovingAtKey(k: number, flag: boolean) {
    if (!this.isSpatial) throw new Error("Not spatial");
    // Mirrors AE behavior: silently ignores first/last if caller didn't validate
    if (k > 1 && k < this._keys.length) {
      this.getKey(k).roving = Boolean(flag);
    }
    this.calls.push({ fn: "setRovingAtKey", args: [k, Boolean(flag)] });
  }
}

class MockPropertyGroup {
  propertyType = PropertyType.NAMED_GROUP;
  name: string;
  matchName: string;
  parentProperty: MockPropertyGroup | null = null;
  children: Array<MockProperty | MockPropertyGroup> = [];
  private _onAddProperty?: (matchName: string) => MockPropertyGroup | MockProperty;

  constructor(
    name: string,
    matchName: string,
    onAddProperty?: (matchName: string) => MockPropertyGroup | MockProperty
  ) {
    this.name = name;
    this.matchName = matchName;
    this._onAddProperty = onAddProperty;
  }

  get numProperties() {
    return this.children.length;
  }

  addChild<T extends MockProperty | MockPropertyGroup>(child: T): T {
    child.parentProperty = this;
    this.children.push(child);
    return child;
  }

  replaceChild(oldChild: MockProperty | MockPropertyGroup, newChild: MockProperty | MockPropertyGroup) {
    const idx = this.children.indexOf(oldChild);
    if (idx !== -1) {
      newChild.parentProperty = this;
      this.children[idx] = newChild;
    }
  }

  removeChild(child: MockProperty | MockPropertyGroup) {
    const idx = this.children.indexOf(child);
    if (idx !== -1) {
      this.children.splice(idx, 1);
    }
  }

  remove() {
    if (this.parentProperty) {
      this.parentProperty.removeChild(this);
    }
  }

  addProperty(matchName: string) {
    if (!this._onAddProperty) {
      throw new Error(`Cannot addProperty('${matchName}') on ${this.name}`);
    }
    const created = this._onAddProperty(matchName);
    return this.addChild(created);
  }

  property(key: string | number): any {
    if (typeof key === "number") {
      return this.children[key - 1] || null;
    }
    for (const c of this.children) {
      if (c.name === key || c.matchName === key) {
        return c;
      }
    }
    return null;
  }
}

class MockAVLayer extends MockPropertyGroup {
  index: number;
  enabled = true;
  inPoint = 0;
  outPoint = 10;
  startTime = 0;
  threeDLayer = false;
  parent: MockAVLayer | null = null;

  constructor(index: number, name: string, opts?: { supportsDropdownParams?: boolean }) {
    super(name, "ADBE AV Layer");
    this.index = index;

    const transform = this.addChild(new MockPropertyGroup("Transform", "ADBE Transform Group"));
    transform.addChild(
      new MockProperty({
        name: "Anchor Point",
        matchName: "ADBE Anchor Point",
        propertyValueType: PropertyValueType.ThreeD_SPATIAL,
        value: [0, 0, 0]
      })
    );
    transform.addChild(
      new MockProperty({
        name: "Position",
        matchName: "ADBE Position",
        propertyValueType: PropertyValueType.ThreeD_SPATIAL,
        value: [960, 540, 0]
      })
    );
    transform.addChild(
      new MockProperty({
        name: "Scale",
        matchName: "ADBE Scale",
        propertyValueType: PropertyValueType.ThreeD,
        value: [100, 100, 100]
      })
    );
    transform.addChild(
      new MockProperty({
        name: "Opacity",
        matchName: "ADBE Opacity",
        propertyValueType: PropertyValueType.OneD,
        value: 100
      })
    );

    const supportsDropdown = opts?.supportsDropdownParams ?? true;
    const fxParade = this.addChild(
      new MockPropertyGroup("Effects", "ADBE Effect Parade", (matchName: string) => {
        if (matchName === "ADBE Dropdown Control") {
          const grp = new MockPropertyGroup("Dropdown Menu Control", "ADBE Dropdown Control");
          grp.addChild(
            new MockProperty({
              name: "Menu",
              matchName: "ADBE Dropdown Control-0001",
              propertyValueType: PropertyValueType.OneD,
              value: 1,
              isDropdownEffect: true,
              supportsSetPropertyParameters: supportsDropdown
            })
          );
          return grp;
        }
        if (matchName === "ADBE Point Control") {
          const grp = new MockPropertyGroup("Point Control", "ADBE Point Control");
          grp.addChild(
            new MockProperty({
              name: "Point",
              matchName: "ADBE Point Control-0001",
              propertyValueType: PropertyValueType.TwoD_SPATIAL,
              value: [100, 100]
            })
          );
          return grp;
        }
        const grp = new MockPropertyGroup(matchName, matchName);
        grp.addChild(
          new MockProperty({
            name: "Slider",
            matchName: `${matchName}-0001`,
            propertyValueType: PropertyValueType.OneD,
            value: 0,
            isDropdownEffect: false
          })
        );
        return grp;
      })
    );

    // Pre-add a 2D spatial Point Control so tests can exercise TwoD_SPATIAL directly
    const ptCtrl = fxParade.addProperty("ADBE Point Control");
    ptCtrl.name = "Target Point";
  }
}

class MockCompItem {
  id: number;
  name: string;
  width = 1920;
  height = 1080;
  frameRate = 30;
  frameDuration = 1 / 30;
  duration = 10;
  private _layers: MockAVLayer[] = [];

  constructor(id: number, name: string, layers: MockAVLayer[]) {
    this.id = id;
    this.name = name;
    this._layers = layers;
  }

  get numLayers() {
    return this._layers.length;
  }

  layer(idx: number) {
    return this._layers[idx - 1];
  }
}

function createJSXTestHarness(opts?: { aeVersion?: string; supportsDropdownParams?: boolean }) {
  const undoLog: Array<{ action: "begin" | "end"; name?: string }> = [];
  const autoFixCalls: Array<{ oldText: string; newText: string }> = [];

  const layer1 = new MockAVLayer(1, "Hero Layer", {
    supportsDropdownParams: opts?.supportsDropdownParams
  });
  const layer2 = new MockAVLayer(2, "BG Layer", {
    supportsDropdownParams: opts?.supportsDropdownParams
  });
  const comp1 = new MockCompItem(101, "MainComp", [layer1, layer2]);

  const layerComp2 = new MockAVLayer(1, "Secondary Layer", {
    supportsDropdownParams: opts?.supportsDropdownParams
  });
  const comp2 = new MockCompItem(102, "SecondComp", [layerComp2]);

  const items: Record<number, any> = { 1: comp1, 2: comp2 };

  function walkProps(group: MockPropertyGroup, fn: (p: MockProperty) => void) {
    for (let i = 1; i <= group.numProperties; i++) {
      const child = group.property(i);
      if (child instanceof MockProperty) {
        fn(child);
      } else if (child instanceof MockPropertyGroup) {
        walkProps(child, fn);
      }
    }
  }

  const app = {
    version: opts?.aeVersion ?? "24.5.0x53",
    beginUndoGroup(name: string) {
      undoLog.push({ action: "begin", name });
    },
    endUndoGroup() {
      undoLog.push({ action: "end" });
    },
    project: {
      numItems: 2,
      items,
      activeItem: comp1,
      autoFixExpressions(oldText: string, newText: string) {
        autoFixCalls.push({ oldText, newText });
        // Simulate AE replacing oldText -> newText in broken expressions and clearing error if "FIXED" or valid
        for (const comp of [comp1, comp2]) {
          for (let i = 1; i <= comp.numLayers; i++) {
            walkProps(comp.layer(i), (prop) => {
              if (prop.expressionError && prop.expression.includes(oldText)) {
                prop.expression = prop.expression.split(oldText).join(newText);
                if (!prop.expression.includes("MISSING_LAYER")) {
                  prop.expressionError = "";
                }
              }
            });
          }
        }
      }
    }
  };

  const sandbox: any = {
    app,
    PropertyType,
    PropertyValueType,
    KeyframeInterpolationType,
    KeyframeEase: MockKeyframeEase,
    CompItem: MockCompItem,
    AVLayer: MockAVLayer,
    CameraLayer: class {},
    LightLayer: class {},
    ShapeLayer: class {},
    TextLayer: class {},
    FootageItem: class {},
    FolderItem: class {},
    SolidSource: class {},
    $: { global: {} as any }
  };
  sandbox.$.global = sandbox;
  sandbox.aeBridge = { handlers: {} };

  const ctx = vm.createContext(sandbox);

  const loadJsx = (relPath: string) => {
    const absPath = path.join(REPO_ROOT, relPath);
    const code = fs.readFileSync(absPath, "utf-8");
    vm.runInContext(code, ctx, { filename: absPath });
  };

  loadJsx("cep-panel/jsx/lib/helpers.jsx");
  loadJsx("cep-panel/jsx/tools/animation.jsx");
  loadJsx("cep-panel/jsx/tools/rigs.jsx");

  return {
    ctx,
    handlers: sandbox.aeBridge.handlers as Record<string, (params?: any) => any>,
    app,
    comp1,
    comp2,
    layer1,
    layer2,
    layerComp2,
    undoLog,
    autoFixCalls
  };
}

// ---------------------------------------------------------------------------
// 1. Zod Schemas & Registry Metadata
// ---------------------------------------------------------------------------

describe("Phase 2 Animation — Schemas & Registry Metadata", () => {
  it("registers all 3 new tools in TOOL_METADATA under toolset 'animation' as mutating non-destructive", () => {
    const newTools = [
      "ae_set_spatial_keyframe",
      "ae_set_dropdown_items",
      "ae_autofix_expressions"
    ];

    const catalog = getToolCatalog();
    const catalogMap = new Map(catalog.map((t) => [t.name, t]));

    for (const name of newTools) {
      const meta = getToolMetadata(name);
      expect(meta, `Missing TOOL_METADATA for ${name}`).toBeDefined();
      expect(meta!.toolset).toBe("animation");
      expect(meta!.readOnly).toBe(false);
      expect(meta!.access).toBe("mutating");
      expect(meta!.destructive).toBe(false);

      const entry = catalogMap.get(name);
      expect(entry, `Missing catalog entry for ${name}`).toBeDefined();
      expect(entry!.toolset).toBe("animation");
    }
  });

  it("validates spatialTangentSchema for 2D/3D vectors and rejects invalid lengths or non-finite values", () => {
    expect(spatialTangentSchema.parse([10, -20])).toEqual([10, -20]);
    expect(spatialTangentSchema.parse([10, -20, 30])).toEqual([10, -20, 30]);
    expect(() => spatialTangentSchema.parse([10])).toThrow();
    expect(() => spatialTangentSchema.parse([1, 2, 3, 4])).toThrow();
    expect(() => spatialTangentSchema.parse([10, Number.NaN])).toThrow();
    expect(() => spatialTangentSchema.parse([Number.POSITIVE_INFINITY, 0])).toThrow();
  });

  it("validates dropdownItemsSchema (non-empty strings, no duplicates, no '|' delimiter)", () => {
    expect(dropdownItemsSchema.parse(["Light", "Dark", "High Contrast"])).toEqual([
      "Light",
      "Dark",
      "High Contrast"
    ]);
    expect(() => dropdownItemsSchema.parse([])).toThrow(/at least one/i);
    expect(() => dropdownItemsSchema.parse(["Valid", ""])).toThrow(/empty/i);
    expect(() => dropdownItemsSchema.parse(["Valid", "   "])).toThrow(/empty/i);
    expect(() => dropdownItemsSchema.parse(["A|B", "C"])).toThrow(/delimiter/i);
    expect(() => dropdownItemsSchema.parse(["One", "Two", "One"])).toThrow(/duplicate/i);
  });

  it("preserves backwards compatibility on keyframeItemSchema and accepts new optional fields", () => {
    const legacy = keyframeItemSchema.parse({ time: 0, value: 100 });
    expect(legacy.ease).toBe("linear");
    expect(legacy.inType).toBeUndefined();
    expect(legacy.outType).toBeUndefined();

    const extended = keyframeItemSchema.parse({
      time: 1.5,
      value: [500, 300, 0],
      inType: "bezier",
      outType: "hold",
      easeInInfluence: 75,
      inSpatialTangent: [-50, 20, 0],
      outSpatialTangent: [50, -20, 0],
      roving: true
    });
    expect(extended.inType).toBe("bezier");
    expect(extended.outType).toBe("hold");
    expect(extended.inSpatialTangent).toEqual([-50, 20, 0]);
    expect(extended.outSpatialTangent).toEqual([50, -20, 0]);
    expect(extended.roving).toBe(true);

    expect(() => keyframeInterpolationSchema.parse("elastic")).toThrow();
  });
});

// ---------------------------------------------------------------------------
// 2. MCP Tool Handler Validation & Mocked Dispatcher Wiring
// ---------------------------------------------------------------------------

describe("Phase 2 Animation — MCP Server & Mocked Dispatcher Wiring", () => {
  let client: Client;
  let server: McpServer;

  beforeEach(async () => {
    mockCallAE.mockReset();
    server = new McpServer({ name: "phase2-animation-test", version: "1.0.0" });
    registerAnimationTools(server);
    registerRigTools(server);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
    await client.connect(clientTransport);
  });

  it("dispatches ae_set_spatial_keyframe with validated JSON params and rejects missing selectors/settings", async () => {
    mockCallAE.mockResolvedValueOnce({
      keyIndex: 2,
      inSpatialTangent: [-40, 0, 0],
      outSpatialTangent: [40, 0, 0],
      roving: true
    });

    const okRes = await client.callTool({
      name: "ae_set_spatial_keyframe",
      arguments: {
        layerRef: { layerIndex: 1 },
        path: "position",
        keyIndex: 2,
        inTangent: [-40, 0, 0],
        outTangent: [40, 0, 0],
        roving: true
      }
    });
    expect(okRes.isError).toBeFalsy();
    expect(mockCallAE).toHaveBeenCalledWith(
      "ae_set_spatial_keyframe",
      expect.objectContaining({
        layerRef: { layerIndex: 1 },
        path: "position",
        keyIndex: 2,
        inTangent: [-40, 0, 0],
        outTangent: [40, 0, 0],
        roving: true
      })
    );

    // Missing both keyIndex and time
    const missingKey = await client.callTool({
      name: "ae_set_spatial_keyframe",
      arguments: {
        layerRef: { layerIndex: 1 },
        path: "position",
        roving: true
      }
    });
    expect(missingKey.isError).toBe(true);
    expect((missingKey.content as any)[0].text).toMatch(/keyIndex.*time/i);

    // Missing any spatial setting
    const missingSetting = await client.callTool({
      name: "ae_set_spatial_keyframe",
      arguments: {
        layerRef: { layerIndex: 1 },
        path: "position",
        keyIndex: 2
      }
    });
    expect(missingSetting.isError).toBe(true);
    expect((missingSetting.content as any)[0].text).toMatch(/At least one spatial setting/i);
  });

  it("dispatches ae_set_dropdown_items and ae_add_expression_control with items validation", async () => {
    mockCallAE.mockResolvedValueOnce({ controlName: "Theme", items: ["Light", "Dark"], value: 2 });

    const okDrop = await client.callTool({
      name: "ae_set_dropdown_items",
      arguments: {
        layerRef: { layerName: "Hero Layer" },
        control: "Theme",
        items: ["Light", "Dark"],
        value: 2
      }
    });
    expect(okDrop.isError).toBeFalsy();
    expect(mockCallAE).toHaveBeenCalledWith(
      "ae_set_dropdown_items",
      expect.objectContaining({
        control: "Theme",
        items: ["Light", "Dark"],
        value: 2
      })
    );

    // Rejects missing control and path
    const missingTarget = await client.callTool({
      name: "ae_set_dropdown_items",
      arguments: {
        layerRef: { layerIndex: 1 },
        items: ["A", "B"]
      }
    });
    expect(missingTarget.isError).toBe(true);

    // Rejects out-of-range value
    const badVal = await client.callTool({
      name: "ae_set_dropdown_items",
      arguments: {
        layerRef: { layerIndex: 1 },
        control: "Theme",
        items: ["A", "B"],
        value: 5
      }
    });
    expect(badVal.isError).toBe(true);
    expect((badVal.content as any)[0].text).toMatch(/exceeds/i);

    // Rejects items on non-dropdown ae_add_expression_control
    const badType = await client.callTool({
      name: "ae_add_expression_control",
      arguments: {
        layerRef: { layerIndex: 1 },
        type: "slider",
        name: "Bad Slider",
        items: ["A", "B"]
      }
    });
    expect(badType.isError).toBe(true);
    expect((badType.content as any)[0].text).toMatch(/only supported when type is 'dropdown'/i);
  });

  it("dispatches ae_set_expression with enabled-only toggle and ae_autofix_expressions", async () => {
    mockCallAE.mockResolvedValueOnce({
      name: "Opacity",
      expression: "wiggle(2, 10)",
      expressionEnabled: false,
      expressionError: null
    });

    const toggleRes = await client.callTool({
      name: "ae_set_expression",
      arguments: {
        layerRef: { layerIndex: 1 },
        path: "opacity",
        enabled: false
      }
    });
    expect(toggleRes.isError).toBeFalsy();
    expect(mockCallAE).toHaveBeenCalledWith(
      "ae_set_expression",
      expect.objectContaining({ path: "opacity", enabled: false })
    );

    // Neither expression nor enabled -> error
    const emptyExprCall = await client.callTool({
      name: "ae_set_expression",
      arguments: {
        layerRef: { layerIndex: 1 },
        path: "opacity"
      }
    });
    expect(emptyExprCall.isError).toBe(true);

    mockCallAE.mockResolvedValueOnce({
      oldText: "OldLayer",
      newText: "NewLayer",
      scanned: true,
      remainingErrorCount: 0,
      remainingErrors: []
    });

    const fixRes = await client.callTool({
      name: "ae_autofix_expressions",
      arguments: {
        oldText: "OldLayer",
        newText: "NewLayer"
      }
    });
    expect(fixRes.isError).toBeFalsy();
    expect(mockCallAE).toHaveBeenCalledWith(
      "ae_autofix_expressions",
      expect.objectContaining({
        oldText: "OldLayer",
        newText: "NewLayer",
        scanErrors: true
      })
    );
  });
});

// ---------------------------------------------------------------------------
// 3. Node vm ExtendScript JSX Execution Tests
// ---------------------------------------------------------------------------

describe("Phase 2 Animation — ExtendScript JSX Execution (Node vm)", () => {
  describe("1. ae_set_spatial_keyframe", () => {
    it("sets 3D spatial tangents, continuous/autoBezier, and intermediate roving with undo group", () => {
      const h = createJSXTestHarness();

      // Add 3 Position keyframes
      h.handlers.ae_add_keyframes({
        layerRef: { layerIndex: 1 },
        path: "position",
        keyframes: [
          { time: 0, value: [100, 500, 0] },
          { time: 1, value: [960, 200, 0] },
          { time: 2, value: [1800, 500, 0] }
        ]
      });
      h.undoLog.length = 0;

      // Set tangents + continuous:false + roving:true on key 2 (intermediate)
      const res = h.handlers.ae_set_spatial_keyframe({
        layerRef: { layerIndex: 1 },
        path: "position",
        keyIndex: 2,
        inTangent: [-120, 40], // 2-element tangent padded to 3D for ThreeD_SPATIAL Position
        outTangent: [120, -40, 15],
        continuous: false,
        roving: true
      });

      expect(res.keyIndex).toBe(2);
      expect(res.inSpatialTangent).toEqual([-120, 40, 0]);
      expect(res.outSpatialTangent).toEqual([120, -40, 15]);
      expect(res.spatialContinuous).toBe(false);
      expect(res.roving).toBe(true);
      expect(h.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_set_spatial_keyframe" },
        { action: "end" }
      ]);

      // Verify continuous: false was applied BEFORE setSpatialTangentsAtKey
      const posProp = h.layer1.property("Transform").property("Position") as MockProperty;
      const fnNames = posProp.calls.map((c) => c.fn);
      expect(fnNames.indexOf("setSpatialContinuousAtKey")).toBeLessThan(
        fnNames.indexOf("setSpatialTangentsAtKey")
      );
    });

    it("resolves keyframe by time, preserves unspecified tangent side, and toggles autoBezier", () => {
      const h = createJSXTestHarness();
      h.handlers.ae_add_keyframes({
        layerRef: { layerIndex: 1 },
        path: "position",
        keyframes: [
          { time: 0, value: [0, 0, 0] },
          { time: 1.5, value: [500, 300, 0] }
        ]
      });

      h.handlers.ae_set_spatial_keyframe({
        layerRef: { layerIndex: 1 },
        path: "position",
        time: 1.5,
        inTangent: [-50, 10, 0],
        outTangent: [60, -10, 0]
      });

      // Now update ONLY inTangent -> outTangent is preserved
      const updated = h.handlers.ae_set_spatial_keyframe({
        layerRef: { layerIndex: 1 },
        path: "position",
        time: 1.5,
        inTangent: [-80, 25, 0]
      });
      expect(updated.inSpatialTangent).toEqual([-80, 25, 0]);
      expect(updated.outSpatialTangent).toEqual([60, -10, 0]);

      // Enable autoBezier
      const autoRes = h.handlers.ae_set_spatial_keyframe({
        layerRef: { layerIndex: 1 },
        path: "position",
        keyIndex: 2,
        autoBezier: true
      });
      expect(autoRes.spatialAutoBezier).toBe(true);
    });

    it("validates 2D_SPATIAL tangent dimension and rejects non-spatial or first/last roving", () => {
      const h = createJSXTestHarness();

      // TwoD_SPATIAL property: Effects > Target Point > Point
      h.handlers.ae_add_keyframes({
        layerRef: { layerIndex: 1 },
        path: ["Effects", "Target Point", "Point"],
        keyframes: [
          { time: 0, value: [0, 0] },
          { time: 1, value: [100, 200] },
          { time: 2, value: [300, 100] }
        ]
      });

      const ok2D = h.handlers.ae_set_spatial_keyframe({
        layerRef: { layerIndex: 1 },
        path: ["Effects", "Target Point", "Point"],
        keyIndex: 2,
        inTangent: [-25, 10],
        outTangent: [25, -10],
        roving: true
      });
      expect(ok2D.inSpatialTangent).toEqual([-25, 10]);
      expect(ok2D.roving).toBe(true);

      // Reject 3D tangent on 2D_SPATIAL property
      expect(() =>
        h.handlers.ae_set_spatial_keyframe({
          layerRef: { layerIndex: 1 },
          path: ["Effects", "Target Point", "Point"],
          keyIndex: 2,
          inTangent: [-25, 10, 5]
        })
      ).toThrow(/2 elements.*2D spatial/i);

      // Reject roving on first keyframe (keyIndex 1) AND verify zero partial mutation of tangents/continuous
      const ptProp = h.layer1.property("Effects").property("Target Point").property("Point") as MockProperty;
      const origInT = ptProp.keyInSpatialTangent(1);
      const origCont = ptProp.keySpatialContinuous(1);
      expect(() =>
        h.handlers.ae_set_spatial_keyframe({
          layerRef: { layerIndex: 1 },
          path: ["Effects", "Target Point", "Point"],
          keyIndex: 1,
          inTangent: [-99, 99],
          continuous: true,
          roving: true
        })
      ).toThrow(/intermediate keyframes/i);
      expect(ptProp.keyInSpatialTangent(1)).toEqual(origInT);
      expect(ptProp.keySpatialContinuous(1)).toBe(origCont);

      // Reject roving on last keyframe (keyIndex 3)
      expect(() =>
        h.handlers.ae_set_spatial_keyframe({
          layerRef: { layerIndex: 1 },
          path: ["Effects", "Target Point", "Point"],
          keyIndex: 3,
          roving: true
        })
      ).toThrow(/intermediate keyframes/i);

      // Reject non-spatial property (Opacity)
      h.handlers.ae_add_keyframes({
        layerRef: { layerIndex: 1 },
        path: "opacity",
        keyframes: [
          { time: 0, value: 0 },
          { time: 1, value: 50 },
          { time: 2, value: 100 }
        ]
      });
      expect(() =>
        h.handlers.ae_set_spatial_keyframe({
          layerRef: { layerIndex: 1 },
          path: "opacity",
          keyIndex: 2,
          roving: true
        })
      ).toThrow(/not a spatial property/i);
    });
  });

  describe("2. Dropdown Control items (ae_add_expression_control & ae_set_dropdown_items)", () => {
    it("populates items on ae_add_expression_control (dropdown) and sets value on rebuilt property", () => {
      const h = createJSXTestHarness({ aeVersion: "24.5.0" });

      const added = h.handlers.ae_add_expression_control({
        layerRef: { layerIndex: 1 },
        type: "dropdown",
        name: "Theme Selector",
        items: ["Light", "Dark", "Neon"],
        value: 2
      });

      expect(added.controlName).toBe("Theme Selector");
      expect(added.type).toBe("dropdown");
      expect(added.items).toEqual(["Light", "Dark", "Neon"]);
      expect(added.itemCount).toBe(3);
      expect(added.value).toBe(2);
      expect(h.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_add_expression_control" },
        { action: "end" }
      ]);

      // Update existing dropdown items by control name via ae_set_dropdown_items
      h.undoLog.length = 0;
      const updated = h.handlers.ae_set_dropdown_items({
        layerRef: { layerIndex: 1 },
        control: "Theme Selector",
        items: ["Day", "Night"],
        value: 1
      });
      expect(updated.controlName).toBe("Theme Selector");
      expect(updated.items).toEqual(["Day", "Night"]);
      expect(updated.itemCount).toBe(2);
      expect(updated.value).toBe(1);
      expect(h.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_set_dropdown_items" },
        { action: "end" }
      ]);

      // Also works via explicit property path
      const viaPath = h.handlers.ae_set_dropdown_items({
        layerRef: { layerIndex: 1 },
        path: ["Effects", "Theme Selector", "Menu"],
        items: ["Alpha", "Beta", "Gamma"]
      });
      expect(viaPath.items).toEqual(["Alpha", "Beta", "Gamma"]);
    });

    it("keeps ae_add_expression_control backwards-compatible when items is omitted", () => {
      const h = createJSXTestHarness();
      const res = h.handlers.ae_add_expression_control({
        layerRef: { layerIndex: 1 },
        type: "slider",
        name: "Amount",
        value: 42
      });
      expect(res.controlName).toBe("Amount");
      expect(res.type).toBe("slider");
      expect(res.value).toBe(42);
      expect(res.items).toBeUndefined();
    });

    it("guards setPropertyParameters on AE < 17.0.1 and when method is absent with exact message", () => {
      // Old AE version string (< 17.0.1)
      const oldVer = createJSXTestHarness({ aeVersion: "17.0.0x555" });
      expect(() =>
        oldVer.handlers.ae_add_expression_control({
          layerRef: { layerIndex: 1 },
          type: "dropdown",
          name: "Old Drop",
          items: ["A", "B"]
        })
      ).toThrow("unsupported in AE 17.0.0x555: Dropdown Control setPropertyParameters requires AE 17.0.1+");

      // Missing setPropertyParameters method even on newer version string
      const noFn = createJSXTestHarness({ aeVersion: "16.1.3", supportsDropdownParams: false });
      noFn.handlers.ae_add_expression_control({
        layerRef: { layerIndex: 1 },
        type: "dropdown",
        name: "Legacy Drop"
      });
      expect(() =>
        noFn.handlers.ae_set_dropdown_items({
          layerRef: { layerIndex: 1 },
          control: "Legacy Drop",
          items: ["One", "Two"]
        })
      ).toThrow("unsupported in AE 16.1.3: Dropdown Control setPropertyParameters requires AE 17.0.1+");

      // Exactly 17.0.1 succeeds
      const minVer = createJSXTestHarness({ aeVersion: "17.0.1x5" });
      const ok = minVer.handlers.ae_add_expression_control({
        layerRef: { layerIndex: 1 },
        type: "dropdown",
        name: "Exact Min",
        items: ["X", "Y"]
      });
      expect(ok.items).toEqual(["X", "Y"]);
    });

    it("validates dropdown items in JSX (empty, duplicates, '|' delimiter, non-dropdown target)", () => {
      const h = createJSXTestHarness();
      h.handlers.ae_add_expression_control({
        layerRef: { layerIndex: 1 },
        type: "dropdown",
        name: "MenuCtrl"
      });
      h.handlers.ae_add_expression_control({
        layerRef: { layerIndex: 1 },
        type: "slider",
        name: "NotDrop"
      });

      expect(() =>
        h.handlers.ae_set_dropdown_items({
          layerRef: { layerIndex: 1 },
          control: "MenuCtrl",
          items: ["OK", ""]
        })
      ).toThrow(/empty/i);

      expect(() =>
        h.handlers.ae_set_dropdown_items({
          layerRef: { layerIndex: 1 },
          control: "MenuCtrl",
          items: ["Foo|Bar"]
        })
      ).toThrow(/delimiter/i);

      expect(() =>
        h.handlers.ae_set_dropdown_items({
          layerRef: { layerIndex: 1 },
          control: "MenuCtrl",
          items: ["Dup", "Dup"]
        })
      ).toThrow(/duplicate/i);

      expect(() =>
        h.handlers.ae_set_dropdown_items({
          layerRef: { layerIndex: 1 },
          control: "NotDrop",
          items: ["A", "B"]
        })
      ).toThrow(/not a Dropdown Menu Control/i);
    });
  });

  describe("3. Expression enable/disable & ae_autofix_expressions", () => {
    it("toggles prop.expressionEnabled without wiping prop.expression and returns expressionError", () => {
      const h = createJSXTestHarness();
      const opProp = h.layer1.property("Transform").property("Opacity") as MockProperty;

      // Legacy set expression
      const setRes = h.handlers.ae_set_expression({
        layerRef: { layerIndex: 1 },
        path: "opacity",
        expression: "wiggle(2, 15)"
      });
      expect(setRes.expression).toBe("wiggle(2, 15)");
      expect(setRes.expressionEnabled).toBe(true);
      expect(setRes.expressionError).toBeNull();

      // Disable without wiping expression
      const offRes = h.handlers.ae_set_expression({
        layerRef: { layerIndex: 1 },
        path: "opacity",
        enabled: false
      });
      expect(offRes.expression).toBe("wiggle(2, 15)");
      expect(offRes.expressionEnabled).toBe(false);

      // Re-enable without resending expression
      const onRes = h.handlers.ae_set_expression({
        layerRef: { layerIndex: 1 },
        path: "opacity",
        enabled: true
      });
      expect(onRes.expression).toBe("wiggle(2, 15)");
      expect(onRes.expressionEnabled).toBe(true);

      // Set expression initially disabled + inspect expressionError
      opProp.expressionError = "ReferenceError: badVar is not defined";
      const errRes = h.handlers.ae_set_expression({
        layerRef: { layerIndex: 1 },
        path: "opacity",
        expression: "badVar * 2",
        enabled: false
      });
      expect(errRes.expression).toBe("badVar * 2");
      expect(errRes.expressionEnabled).toBe(false);
      expect(errRes.expressionError).toBe("ReferenceError: badVar is not defined");

      // Legacy empty string clears expression
      opProp.expressionError = "";
      const clearRes = h.handlers.ae_set_expression({
        layerRef: { layerIndex: 1 },
        path: "opacity",
        expression: ""
      });
      expect(clearRes.expression).toBe("");
      expect(clearRes.expressionEnabled).toBe(false);
    });

    it("wraps app.project.autoFixExpressions in undo group and reports remaining expressionErrors", () => {
      const h = createJSXTestHarness();
      const op1 = h.layer1.property("Transform").property("Opacity") as MockProperty;
      op1.expression = 'thisComp.layer("OLD_CTRL").transform.opacity';
      op1.expressionEnabled = true;
      op1.expressionError = "Layer 'OLD_CTRL' not found";

      const op2 = h.layerComp2.property("Transform").property("Opacity") as MockProperty;
      op2.expression = 'thisComp.layer("MISSING_LAYER").transform.opacity';
      op2.expressionEnabled = true;
      op2.expressionError = "Layer 'MISSING_LAYER' not found";

      const res = h.handlers.ae_autofix_expressions({
        oldText: "OLD_CTRL",
        newText: "NEW_CTRL"
      });

      expect(h.autoFixCalls).toEqual([{ oldText: "OLD_CTRL", newText: "NEW_CTRL" }]);
      expect(h.undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_autofix_expressions" },
        { action: "end" }
      ]);
      expect(res.scanned).toBe(true);
      expect(res.scannedComps).toBe(2);
      expect(res.errorsBefore).toBe(2);
      expect(res.fixedCount).toBe(1);
      expect(res.remainingErrorCount).toBe(1);
      expect(res.remainingErrors).toHaveLength(1);
      expect(res.remainingErrors[0].compName).toBe("SecondComp");
      expect(res.remainingErrors[0].expressionError).toContain("MISSING_LAYER");
      expect(op1.expression).toContain("NEW_CTRL");
    });
  });

  describe("4. Split inType/outType on ae_add_keyframes & enriched ae_get_property", () => {
    it("applies separate inType/outType via setInterpolationTypeAtKey and spatial/roving in two-pass batch", () => {
      const h = createJSXTestHarness();

      const res = h.handlers.ae_add_keyframes({
        layerRef: { layerIndex: 1 },
        path: "position",
        keyframes: [
          { time: 0, value: [0, 0, 0], inType: "linear", outType: "bezier", easeOutInfluence: 70 },
          {
            time: 1,
            value: [500, 300, 0],
            inType: "bezier",
            outType: "hold",
            easeInInfluence: 65,
            inSpatialTangent: [-80, 20, 0],
            outSpatialTangent: [80, -20, 0],
            roving: true
          },
          { time: 2, value: [1000, 0, 0], inType: "hold", outType: "linear" }
        ]
      });

      expect(res.numKeys).toBe(3);
      expect(res.added[0].inInterpolationType).toBe(KeyframeInterpolationType.LINEAR);
      expect(res.added[0].outInterpolationType).toBe(KeyframeInterpolationType.BEZIER);
      expect(res.added[1].inInterpolationType).toBe(KeyframeInterpolationType.BEZIER);
      expect(res.added[1].outInterpolationType).toBe(KeyframeInterpolationType.HOLD);
      expect(res.added[1].inSpatialTangent).toEqual([-80, 20, 0]);
      expect(res.added[1].outSpatialTangent).toEqual([80, -20, 0]);
      expect(res.added[1].roving).toBe(true);
      expect(res.added[2].inInterpolationType).toBe(KeyframeInterpolationType.HOLD);
      expect(res.added[2].outInterpolationType).toBe(KeyframeInterpolationType.LINEAR);

      // Read back via ae_get_property
      const posProp = h.layer1.property("Transform").property("Position") as MockProperty;
      posProp.expression = "value + [10, 0, 0]";
      posProp.expressionEnabled = true;
      posProp.expressionError = "Test warning";

      const readback = h.handlers.ae_get_property({
        layerRef: { layerIndex: 1 },
        path: "position"
      });

      expect(readback.isSpatial).toBe(true);
      expect(readback.expressionEnabled).toBe(true);
      expect(readback.expressionError).toBe("Test warning");
      expect(readback.keyframes).toHaveLength(3);
      expect(readback.keyframes[1].inInterpolationType).toBe(KeyframeInterpolationType.BEZIER);
      expect(readback.keyframes[1].outInterpolationType).toBe(KeyframeInterpolationType.HOLD);
      expect(readback.keyframes[1].inSpatialTangent).toEqual([-80, 20, 0]);
      expect(readback.keyframes[1].outSpatialTangent).toEqual([80, -20, 0]);
      expect(readback.keyframes[1].roving).toBe(true);
    });

    it("omits spatial keyframe fields on non-spatial ae_get_property and rejects spatial args on non-spatial ae_add_keyframes", () => {
      const h = createJSXTestHarness();

      expect(() =>
        h.handlers.ae_add_keyframes({
          layerRef: { layerIndex: 1 },
          path: "opacity",
          keyframes: [{ time: 0, value: 50, inSpatialTangent: [10, 10] }]
        })
      ).toThrow(/not a spatial property/i);

      h.handlers.ae_add_keyframes({
        layerRef: { layerIndex: 1 },
        path: "opacity",
        keyframes: [
          { time: 0, value: 0, inType: "linear", outType: "hold" },
          { time: 1, value: 100, ease: "easyEase" }
        ]
      });

      const readback = h.handlers.ae_get_property({
        layerRef: { layerIndex: 1 },
        path: "opacity"
      });

      expect(readback.isSpatial).toBe(false);
      expect(readback.expressionEnabled).toBe(false);
      expect(readback.expressionError).toBeNull();
      expect(readback.keyframes[0].inSpatialTangent).toBeUndefined();
      expect(readback.keyframes[0].outSpatialTangent).toBeUndefined();
      expect(readback.keyframes[0].roving).toBeUndefined();
      expect(readback.keyframes[0].outInterpolationType).toBe(KeyframeInterpolationType.HOLD);
    });
  });
});
