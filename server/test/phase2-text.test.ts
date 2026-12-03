import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const mockCallAE = vi.fn();

vi.mock("../src/bridge.js", async () => {
  const actual = await vi.importActual<typeof import("../src/bridge.js")>("../src/bridge.js");
  return {
    ...actual,
    callAE: (...args: unknown[]) => mockCallAE(...args)
  };
});

import { registerTextTools } from "../src/tools/text.js";
import { registerLayerTools } from "../src/tools/layers.js";
import { registerTitleTools } from "../src/tools/titles.js";
import { getToolCatalog, TOOL_MODULES } from "../src/tools/registry.js";
import {
  getToolMetadata,
  resolveToolSurface,
  createToolSurfaceFilter
} from "../src/tools/toolsets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

async function createTestMcpClient() {
  const server = new McpServer({ name: "phase2-text-test", version: "1.0.0" });
  registerTextTools(server);
  registerLayerTools(server);
  registerTitleTools(server);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return { server, client };
}

/**
 * Lightweight mock After Effects ExtendScript sandbox for executing
 * helpers.jsx, text.jsx, layers.jsx, and titles.jsx handlers directly.
 */
function createMockAESandbox(options?: {
  aeVersion?: string;
  hasAppFonts?: boolean;
  hasCharacterRange?: boolean;
  hasFontCapsOption?: boolean;
  fauxReadOnly?: boolean;
}) {
  const aeVersion = options?.aeVersion ?? "24.5.0";
  const hasAppFonts = options?.hasAppFonts ?? true;
  const hasCharacterRange = options?.hasCharacterRange ?? true;
  const hasFontCapsOption = options?.hasFontCapsOption ?? true;
  const fauxReadOnly = options?.fauxReadOnly ?? false;

  const undoLog: Array<{ action: "begin" | "end"; name?: string }> = [];

  const ParagraphJustification = {
    LEFT_JUSTIFY: 7413,
    RIGHT_JUSTIFY: 7414,
    CENTER_JUSTIFY: 7415,
    FULL_JUSTIFY_LASTLINE_LEFT: 7416,
    FULL_JUSTIFY_LASTLINE_RIGHT: 7417,
    FULL_JUSTIFY_LASTLINE_CENTER: 7418,
    FULL_JUSTIFY_LASTLINE_FULL: 7419
  };

  const FontCapsOption = hasFontCapsOption
    ? {
        FONT_NORMAL_CAPS: 1,
        FONT_SMALL_CAPS: 2,
        FONT_ALL_CAPS: 3,
        FONT_ALL_SMALL_CAPS: 4
      }
    : undefined;

  class MockProperty {
    public name: string;
    public matchName: string;
    public value: any;
    public expression = "";
    public keys: Array<{ time: number; value: any }> = [];
    public dimensionsSeparated = false;
    public isSpatial = false;
    public children: MockProperty[] = [];

    constructor(name: string, matchName: string, initialValue?: any) {
      this.name = name;
      this.matchName = matchName;
      this.value = initialValue;
    }

    get numProperties() {
      return this.children.length;
    }

    get numKeys() {
      return this.keys.length;
    }

    property(key: string | number): MockProperty | null {
      if (typeof key === "number") {
        return this.children[key - 1] ?? null;
      }
      return (
        this.children.find((c) => c.matchName === key || c.name === key) ?? null
      );
    }

    addProperty(matchName: string): MockProperty {
      const prop = createMockPropertyByMatchName(matchName);
      this.children.push(prop);
      return prop;
    }

    setValue(v: any) {
      this.value = v;
    }

    valueAtTime(_t: number, _preExpr?: boolean) {
      return this.value;
    }

    setValueAtTime(t: number, v: any) {
      this.value = v;
      this.keys.push({ time: t, value: v });
    }

    setTemporalEaseAtKey() {}
  }

  function createMockPropertyByMatchName(matchName: string): MockProperty {
    if (matchName === "ADBE Text Animator") {
      const anim = new MockProperty("Animator 1", "ADBE Text Animator");
      const selectors = new MockProperty("Selectors", "ADBE Text Selectors");
      const props = new MockProperty("Properties", "ADBE Text Animator Properties");
      anim.children.push(selectors, props);
      return anim;
    }
    if (matchName === "ADBE Text Selector") {
      const sel = new MockProperty("Range Selector 1", "ADBE Text Selector");
      const adv = new MockProperty("Advanced", "ADBE Text Range Advanced");
      adv.children.push(new MockProperty("Based On", "ADBE Text Range Units Type2", 1));
      sel.children.push(
        new MockProperty("Start", "ADBE Text Percent Start", 0),
        new MockProperty("End", "ADBE Text Percent End", 100),
        new MockProperty("Offset", "ADBE Text Percent Offset", 0),
        adv
      );
      return sel;
    }
    if (matchName === "ADBE Text Wiggly Selector") {
      const sel = new MockProperty("Wiggly Selector 1", "ADBE Text Wiggly Selector");
      return sel;
    }
    if (matchName === "ADBE Text Expressible Selector") {
      const sel = new MockProperty("Expression Selector 1", "ADBE Text Expressible Selector");
      sel.children.push(
        new MockProperty("Based On", "ADBE Text Range Type2", 1),
        new MockProperty("Amount", "ADBE Text Expressible Amount", [100, 100, 100])
      );
      return sel;
    }
    return new MockProperty(matchName, matchName, 0);
  }

  function createMockTextDocument(init?: Partial<Record<string, any>>) {
    const state: Record<string, any> = {
      text: "Hello World",
      font: "ArialMT",
      fontSize: 72,
      applyFill: true,
      fillColor: [1, 1, 1],
      applyStroke: false,
      strokeColor: [0, 0, 0],
      strokeWidth: 0,
      strokeOverFill: false,
      tracking: 0,
      leading: 0,
      autoLeading: true,
      baselineShift: 0,
      justification: ParagraphJustification.LEFT_JUSTIFY,
      fauxBold: false,
      fauxItalic: false,
      allCaps: false,
      smallCaps: false,
      fontCapsOption: FontCapsOption ? FontCapsOption.FONT_NORMAL_CAPS : undefined,
      boxText: false,
      boxTextSize: [400, 200],
      ...init
    };

    const rangeEdits: Array<{ start: number; end: number; props: Record<string, any> }> = [];

    const doc: Record<string, any> = {
      _state: state,
      _rangeEdits: rangeEdits,
      get text() { return state.text; },
      set text(v: string) { state.text = v; },
      get font() { return state.font; },
      set font(v: string) { state.font = v; },
      get fontSize() { return state.fontSize; },
      set fontSize(v: number) { state.fontSize = v; },
      get applyFill() { return state.applyFill; },
      set applyFill(v: boolean) { state.applyFill = v; },
      get fillColor() {
        if (!state.applyFill) throw new Error("fillColor is unavailable when applyFill is false");
        return state.fillColor;
      },
      set fillColor(v: number[]) { state.fillColor = v; },
      get applyStroke() { return state.applyStroke; },
      set applyStroke(v: boolean) { state.applyStroke = v; },
      get strokeColor() {
        if (!state.applyStroke) throw new Error("strokeColor is unavailable when applyStroke is false");
        return state.strokeColor;
      },
      set strokeColor(v: number[]) { state.strokeColor = v; },
      get strokeWidth() { return state.strokeWidth; },
      set strokeWidth(v: number) { state.strokeWidth = v; },
      get strokeOverFill() { return state.strokeOverFill; },
      set strokeOverFill(v: boolean) { state.strokeOverFill = v; },
      get tracking() { return state.tracking; },
      set tracking(v: number) { state.tracking = v; },
      get leading() { return state.leading; },
      set leading(v: number) {
        state.leading = v;
        state.autoLeading = false;
      },
      get autoLeading() { return state.autoLeading; },
      set autoLeading(v: boolean) { state.autoLeading = v; },
      get baselineShift() { return state.baselineShift; },
      set baselineShift(v: number) { state.baselineShift = v; },
      get justification() { return state.justification; },
      set justification(v: number) { state.justification = v; },
      get fauxBold() { return state.fauxBold; },
      set fauxBold(v: boolean) {
        if (fauxReadOnly) throw new Error("fauxBold is read-only");
        state.fauxBold = v;
      },
      get fauxItalic() { return state.fauxItalic; },
      set fauxItalic(v: boolean) {
        if (fauxReadOnly) throw new Error("fauxItalic is read-only");
        state.fauxItalic = v;
      },
      get allCaps() { return state.allCaps; },
      get smallCaps() { return state.smallCaps; },
      get fontCapsOption() { return state.fontCapsOption; },
      set fontCapsOption(v: number) {
        state.fontCapsOption = v;
        if (FontCapsOption) {
          state.allCaps = v === FontCapsOption.FONT_ALL_CAPS || v === FontCapsOption.FONT_ALL_SMALL_CAPS;
          state.smallCaps = v === FontCapsOption.FONT_SMALL_CAPS || v === FontCapsOption.FONT_ALL_SMALL_CAPS;
        }
      },
      get boxText() { return state.boxText; },
      get boxTextSize() {
        if (!state.boxText) throw new Error("boxTextSize is only available on box text layers");
        return state.boxTextSize;
      },
      set boxTextSize(v: number[]) {
        if (!state.boxText) throw new Error("boxTextSize is only available on box text layers");
        state.boxTextSize = v;
      }
    };

    if (hasCharacterRange) {
      doc.characterRange = (start: number, end: number) => {
        if (start < 0 || end > state.text.length || start > end) {
          throw new Error(`Invalid characterRange(${start}, ${end}) for text length ${state.text.length}`);
        }
        const record: { start: number; end: number; props: Record<string, any> } = {
          start,
          end,
          props: {}
        };
        rangeEdits.push(record);
        return new Proxy(record.props, {
          set(target, prop, value) {
            if (end > state.text.length) {
              throw new Error(`CharacterRange [${start}, ${end}) is invalid after text length shrank to ${state.text.length}`);
            }
            if (prop === "text") {
              state.text = state.text.slice(0, start) + String(value) + state.text.slice(end);
            }
            target[String(prop)] = value;
            return true;
          },
          get(target, prop) {
            if (end > state.text.length) {
              throw new Error(`CharacterRange [${start}, ${end}) is invalid after text length shrank to ${state.text.length}`);
            }
            return target[String(prop)];
          }
        });
      };
    }

    return doc;
  }

  class AVLayer {
    public index: number;
    public name: string;
    public inPoint = 0;
    public outPoint = 10;
    public startTime = 0;
    public enabled = true;
    public threeDLayer = false;
    public parent: any = null;
    public nullLayer = false;
    public adjustmentLayer = false;
    public source: any = null;
    public props: Record<string, MockProperty> = {};

    constructor(index: number, name: string) {
      this.index = index;
      this.name = name;
      const transform = new MockProperty("Transform", "ADBE Transform Group");
      transform.children.push(
        new MockProperty("Position", "ADBE Position", [960, 540]),
        new MockProperty("Scale", "ADBE Scale", [100, 100]),
        new MockProperty("Opacity", "ADBE Opacity", 100)
      );
      this.props["ADBE Transform Group"] = transform;
    }

    property(name: string): MockProperty | null {
      return this.props[name] ?? null;
    }
  }

  class TextLayer extends AVLayer {
    public textDoc: any;
    public masks: MockProperty;
    public pathOptions: MockProperty;
    public animators: MockProperty;

    constructor(index: number, name: string, textDocInit?: Partial<Record<string, any>>) {
      super(index, name);
      this.textDoc = createMockTextDocument(textDocInit);

      const textProps = new MockProperty("Text", "ADBE Text Properties");
      const sourceText = new MockProperty("Source Text", "ADBE Text Document", this.textDoc);
      this.pathOptions = new MockProperty("Path Options", "ADBE Text Path Options");
      this.pathOptions.children.push(
        new MockProperty("Path", "ADBE Text Path", 0),
        new MockProperty("Reverse Path", "ADBE Text Reverse Path", false),
        new MockProperty("Perpendicular To Path", "ADBE Text Perpendicular To Path", true),
        new MockProperty("Force Alignment", "ADBE Text Force Align Path", false),
        new MockProperty("First Margin", "ADBE Text First Margin", 0),
        new MockProperty("Last Margin", "ADBE Text Last Margin", 0)
      );
      this.animators = new MockProperty("Animators", "ADBE Text Animators");
      textProps.children.push(sourceText, this.pathOptions, this.animators);

      this.masks = new MockProperty("Masks", "ADBE Mask Parade");

      this.props["ADBE Text Properties"] = textProps;
      this.props["Source Text"] = sourceText;
      this.props["ADBE Mask Parade"] = this.masks;
    }

    addMockMask(maskName: string) {
      const m = new MockProperty(maskName, "ADBE Mask Atom");
      this.masks.children.push(m);
      return m;
    }
  }

  class CameraLayer extends AVLayer {}
  class LightLayer extends AVLayer {}
  class ShapeLayer extends AVLayer {}
  class FootageItem {}
  class SolidSource {}
  class FolderItem {}

  class CompItem {
    public id: number;
    public name: string;
    public width = 1920;
    public height = 1080;
    public pixelAspect = 1;
    public duration = 10;
    public frameRate = 30;
    public _layers: AVLayer[] = [];
    public addTextCalls: Array<{ type: "point" | "box"; text: string; boxSize?: number[] }> = [];

    constructor(id: number, name: string) {
      this.id = id;
      this.name = name;
    }

    get numLayers() {
      return this._layers.length;
    }

    layer(index: number) {
      return this._layers[index - 1];
    }

    get layers() {
      const comp = this;
      return {
        addText(textStr: string) {
          comp.addTextCalls.push({ type: "point", text: textStr });
          const tl = new TextLayer(comp._layers.length + 1, textStr || "Text Layer", {
            text: textStr,
            boxText: false
          });
          comp._layers.push(tl);
          return tl;
        },
        addBoxText(boxSize: number[], textStr: string) {
          comp.addTextCalls.push({ type: "box", text: textStr, boxSize });
          const tl = new TextLayer(comp._layers.length + 1, textStr || "Box Text Layer", {
            text: textStr,
            boxText: true,
            boxTextSize: boxSize
          });
          comp._layers.push(tl);
          return tl;
        }
      };
    }
  }

  const mainComp = new CompItem(1, "MainComp");
  const pointTextLayer = new TextLayer(1, "Headline", {
    text: "Hello World",
    font: "HelveticaNeue-Bold",
    fontSize: 96,
    applyFill: true,
    fillColor: [1, 0.5, 0],
    applyStroke: false,
    strokeWidth: 0,
    tracking: 25,
    autoLeading: true,
    leading: 0,
    baselineShift: 0,
    justification: ParagraphJustification.CENTER_JUSTIFY,
    boxText: false
  });
  pointTextLayer.addMockMask("Arc Path");
  pointTextLayer.addMockMask("Wave Path");

  const boxTextLayer = new TextLayer(2, "BodyCopy", {
    text: "Paragraph text inside a box",
    font: "ArialMT",
    fontSize: 36,
    applyFill: true,
    fillColor: [0.9, 0.9, 0.9],
    applyStroke: true,
    strokeColor: [0, 0, 0],
    strokeWidth: 2,
    strokeOverFill: true,
    tracking: 10,
    autoLeading: false,
    leading: 44,
    baselineShift: -2,
    justification: ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT,
    fauxBold: true,
    fauxItalic: false,
    allCaps: false,
    smallCaps: false,
    boxText: true,
    boxTextSize: [800, 400]
  });

  const nonTextLayer = new AVLayer(3, "Background Solid");
  mainComp._layers.push(pointTextLayer, boxTextLayer, nonTextLayer);

  const mockFonts = hasAppFonts
    ? {
        allFonts: [
          [
            {
              postScriptName: "HelveticaNeue",
              familyName: "Helvetica Neue",
              styleName: "Regular",
              fullName: "Helvetica Neue Regular",
              isSubstitute: false,
              isFromAdobeFonts: false,
              technology: "FT_TRUETYPE",
              designAxesData: undefined
            },
            {
              postScriptName: "HelveticaNeue-Bold",
              familyName: "Helvetica Neue",
              styleName: "Bold",
              fullName: "Helvetica Neue Bold",
              isSubstitute: false,
              isFromAdobeFonts: false,
              technology: "FT_TRUETYPE",
              designAxesData: undefined
            }
          ],
          [
            {
              postScriptName: "Inter-Variable",
              familyName: "Inter",
              styleName: "Regular",
              fullName: "Inter Variable",
              isSubstitute: false,
              isFromAdobeFonts: true,
              technology: "FT_OPENTYPE",
              designAxesData: [{ tag: "wght", min: 100, max: 900 }]
            }
          ],
          [
            {
              postScriptName: "MissingBrand-Heavy",
              familyName: "MissingBrand",
              styleName: "Heavy",
              fullName: "MissingBrand Heavy",
              isSubstitute: true,
              isFromAdobeFonts: false,
              technology: "FT_OPENTYPE",
              designAxesData: undefined
            }
          ]
        ],
        missingOrSubstitutedFonts: [
          {
            postScriptName: "MissingBrand-Heavy",
            familyName: "MissingBrand",
            styleName: "Heavy",
            fullName: "MissingBrand Heavy",
            isSubstitute: true,
            isFromAdobeFonts: false,
            technology: "FT_OPENTYPE",
            designAxesData: undefined
          }
        ]
      }
    : undefined;

  const globalObj: Record<string, any> = {
    aeBridge: { handlers: {} }
  };

  const sandbox: Record<string, any> = {
    $: { global: globalObj },
    app: {
      version: aeVersion,
      fonts: mockFonts,
      project: {
        activeItem: mainComp,
        numItems: 1,
        items: [null, mainComp]
      },
      beginUndoGroup(name: string) {
        undoLog.push({ action: "begin", name });
      },
      endUndoGroup() {
        undoLog.push({ action: "end" });
      }
    },
    CompItem,
    AVLayer,
    TextLayer,
    CameraLayer,
    LightLayer,
    ShapeLayer,
    FootageItem,
    SolidSource,
    FolderItem,
    ParagraphJustification,
    FontCapsOption,
    BlendingMode: { NORMAL: 1 },
    LightType: { POINT: 1, SPOT: 2, PARALLEL: 3, AMBIENT: 4 },
    KeyframeEase: function KeyframeEase(s: number, i: number) {
      return { speed: s, influence: i };
    },
    KeyframeInterpolationType: { LINEAR: 1, BEZIER: 2, HOLD: 3 }
  };

  const ctx = vm.createContext(sandbox);

  const jsxFiles = [
    path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx"),
    path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "layers.jsx"),
    path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "titles.jsx"),
    path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "text.jsx")
  ];

  for (const file of jsxFiles) {
    const code = fs.readFileSync(file, "utf-8");
    vm.runInContext(code, ctx, { filename: file });
  }

  // Expose helper aliases registered on $.global directly into vm global scope
  for (const key of Object.keys(globalObj)) {
    if (!(key in sandbox)) {
      sandbox[key] = globalObj[key];
    }
  }

  return {
    handlers: globalObj.aeBridge.handlers as Record<string, (params?: any) => any>,
    mainComp,
    pointTextLayer,
    boxTextLayer,
    nonTextLayer,
    undoLog
  };
}

describe("Phase 2 Text Domain Tools", () => {
  beforeEach(() => {
    mockCallAE.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("Registry & Toolset Metadata", () => {
    it("registers all 5 new text tools in toolset 'text' with accurate readOnly/access/destructive metadata", () => {
      const expectedMeta: Record<string, { readOnly: boolean; access: "readOnly" | "mutating"; destructive: boolean }> = {
        ae_get_text_document: { readOnly: true, access: "readOnly", destructive: false },
        ae_update_text: { readOnly: false, access: "mutating", destructive: false },
        ae_list_fonts: { readOnly: true, access: "readOnly", destructive: false },
        ae_set_text_path: { readOnly: false, access: "mutating", destructive: false },
        ae_style_text_range: { readOnly: false, access: "mutating", destructive: false }
      };

      const catalog = getToolCatalog();
      const byName = new Map(catalog.map((t) => [t.name, t]));

      for (const [name, exp] of Object.entries(expectedMeta)) {
        const meta = getToolMetadata(name);
        expect(meta, `Missing TOOL_METADATA for ${name}`).toBeDefined();
        expect(meta!.toolset).toBe("text");
        expect(meta!.readOnly).toBe(exp.readOnly);
        expect(meta!.access).toBe(exp.access);
        expect(meta!.destructive).toBe(exp.destructive);

        const entry = byName.get(name);
        expect(entry, `Missing catalog entry for ${name}`).toBeDefined();
        expect(entry!.toolset).toBe("text");
        expect(entry!.readOnly).toBe(exp.readOnly);
        expect(entry!.access).toBe(exp.access);
        expect(entry!.destructive).toBe(exp.destructive);
      }
    });

    it("exposes all text tools when AE_BRIDGE_TOOLSETS=text", async () => {
      const surface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "text" });
      const rawServer = new McpServer({ name: "text-filter-test", version: "1.0.0" });
      const filteredServer = createToolSurfaceFilter(rawServer, surface);

      for (const mod of TOOL_MODULES) {
        mod.register(filteredServer);
      }

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
      await rawServer.connect(serverTransport);
      await client.connect(clientTransport);

      const listed = await client.listTools();
      const names = listed.tools.map((t) => t.name);

      expect(names).toContain("ae_get_text_document");
      expect(names).toContain("ae_update_text");
      expect(names).toContain("ae_add_text");
      expect(names).toContain("ae_list_fonts");
      expect(names).toContain("ae_set_text_path");
      expect(names).toContain("ae_add_text_animator");
      expect(names).toContain("ae_style_text_range");
      expect(names).toContain("list_toolsets");

      await client.close();
    });
  });

  describe("MCP Tool Wiring & Zod Schema Validation (Mocked Dispatcher)", () => {
    it("ae_get_text_document dispatches validated JSON params and returns structured result", async () => {
      const mockDoc = {
        compId: 1,
        compName: "MainComp",
        layerIndex: 1,
        layerName: "Headline",
        text: "Hello",
        font: "ArialMT",
        fontSize: 72,
        fillColor: [1, 1, 1],
        applyFill: true,
        strokeColor: null,
        applyStroke: false,
        strokeWidth: 0,
        strokeOverFill: false,
        tracking: 0,
        leading: 0,
        autoLeading: true,
        baselineShift: 0,
        justification: "center",
        fauxBold: false,
        fauxItalic: false,
        allCaps: false,
        smallCaps: false,
        boxText: false,
        boxTextSize: null
      };
      mockCallAE.mockResolvedValueOnce(mockDoc);

      const { client } = await createTestMcpClient();
      const res = await client.callTool({
        name: "ae_get_text_document",
        arguments: { layerRef: { layerIndex: 1 }, time: 1.5 }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_get_text_document", {
        layerRef: { layerIndex: 1 },
        time: 1.5
      });
      const parsed = JSON.parse((res.content as any)[0].text);
      expect(parsed.text).toBe("Hello");
      expect(parsed.boxText).toBe(false);

      // Reject negative time via Zod
      const badRes = await client.callTool({
        name: "ae_get_text_document",
        arguments: { layerRef: { layerIndex: 1 }, time: -1 }
      });
      expect(badRes.isError).toBe(true);

      await client.close();
    });

    it("ae_update_text validates subset updates and rejects invalid colors/fontSize/boxTextSize", async () => {
      mockCallAE.mockResolvedValueOnce({
        layerIndex: 1,
        updatedFields: ["text", "tracking", "strokeColor", "strokeWidth"],
        document: { text: "Updated", tracking: 80 }
      });

      const { client } = await createTestMcpClient();
      const res = await client.callTool({
        name: "ae_update_text",
        arguments: {
          layerRef: { layerName: "Headline" },
          text: "Updated",
          tracking: 80,
          strokeColor: "#FF00AA",
          strokeWidth: 4,
          strokeOverFill: true,
          justification: "fullJustifyLastLineLeft",
          fauxBold: true,
          smallCaps: true
        }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith(
        "ae_update_text",
        expect.objectContaining({
          layerRef: { layerName: "Headline" },
          text: "Updated",
          tracking: 80,
          strokeColor: "#FF00AA",
          strokeWidth: 4,
          strokeOverFill: true,
          justification: "fullJustifyLastLineLeft",
          fauxBold: true,
          smallCaps: true
        })
      );

      // Invalid hex color rejected by Zod
      const badColor = await client.callTool({
        name: "ae_update_text",
        arguments: { layerRef: { layerIndex: 1 }, fillColor: "not-a-color" }
      });
      expect(badColor.isError).toBe(true);

      // Negative fontSize rejected by Zod
      const badSize = await client.callTool({
        name: "ae_update_text",
        arguments: { layerRef: { layerIndex: 1 }, fontSize: -12 }
      });
      expect(badSize.isError).toBe(true);

      // boxTextSize with wrong tuple length rejected by Zod
      const badBox = await client.callTool({
        name: "ae_update_text",
        arguments: { layerRef: { layerIndex: 1 }, boxTextSize: [500] }
      });
      expect(badBox.isError).toBe(true);

      await client.close();
    });

    it("ae_add_text remains backwards-compatible and accepts new boxSize & typography params", async () => {
      mockCallAE.mockResolvedValueOnce({ index: 1, name: "Legacy", type: "text", boxText: false });
      mockCallAE.mockResolvedValueOnce({
        index: 2,
        name: "Box",
        type: "text",
        boxText: true,
        boxTextSize: [640, 320]
      });

      const { client } = await createTestMcpClient();

      // Legacy call (only original params)
      const legacyRes = await client.callTool({
        name: "ae_add_text",
        arguments: {
          text: "Legacy Title",
          fontSize: 80,
          fillColor: "#FFFFFF",
          justification: "center"
        }
      });
      expect(legacyRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenNthCalledWith(1, "ae_add_text", {
        text: "Legacy Title",
        fontSize: 80,
        fillColor: "#FFFFFF",
        justification: "center"
      });

      // Extended call with boxSize + new typography params
      const extendedRes = await client.callTool({
        name: "ae_add_text",
        arguments: {
          text: "Paragraph Copy",
          boxSize: [640, 320],
          tracking: 40,
          leading: 52,
          strokeColor: "#112233",
          strokeWidth: 2,
          applyStroke: true,
          baselineShift: -4,
          fauxBold: true,
          fauxItalic: false,
          allCaps: true
        }
      });
      expect(extendedRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenNthCalledWith(
        2,
        "ae_add_text",
        expect.objectContaining({
          text: "Paragraph Copy",
          boxSize: [640, 320],
          tracking: 40,
          leading: 52,
          strokeColor: "#112233",
          strokeWidth: 2,
          applyStroke: true,
          baselineShift: -4,
          fauxBold: true,
          fauxItalic: false,
          allCaps: true
        })
      );

      // Non-positive boxSize rejected by Zod
      const badBox = await client.callTool({
        name: "ae_add_text",
        arguments: { text: "Bad Box", boxSize: [0, 100] }
      });
      expect(badBox.isError).toBe(true);

      await client.close();
    });

    it("ae_list_fonts forwards search/family/missingOnly filters and surfaces unsupported AE errors", async () => {
      mockCallAE.mockResolvedValueOnce({
        aeVersion: "24.5.0",
        missingOnly: false,
        totalMatched: 1,
        returned: 1,
        truncated: false,
        missingOrSubstitutedCount: 0,
        fonts: [{ postScriptName: "Inter-Variable", familyName: "Inter" }]
      });
      mockCallAE.mockRejectedValueOnce(
        new Error("unsupported in AE 23.6.0: app.fonts requires AE 24.0+")
      );

      const { client } = await createTestMcpClient();

      const okRes = await client.callTool({
        name: "ae_list_fonts",
        arguments: { search: "inter", family: "Inter", missingOnly: false, limit: 50 }
      });
      expect(okRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_list_fonts", {
        search: "inter",
        family: "Inter",
        missingOnly: false,
        limit: 50
      });

      const unsupportedRes = await client.callTool({
        name: "ae_list_fonts",
        arguments: {}
      });
      expect(unsupportedRes.isError).toBe(true);
      expect((unsupportedRes.content as any)[0].text).toContain(
        "unsupported in AE 23.6.0: app.fonts requires AE 24.0+"
      );

      await client.close();
    });

    it("ae_set_text_path validates path options and rejects conflicting maskIndex + maskName", async () => {
      mockCallAE.mockResolvedValueOnce({
        layerIndex: 1,
        maskIndex: 1,
        maskName: "Arc Path",
        reversePath: true,
        perpendicularToPath: true,
        forceAlignPath: true,
        firstMargin: 20,
        lastMargin: -15
      });

      const { client } = await createTestMcpClient();

      const res = await client.callTool({
        name: "ae_set_text_path",
        arguments: {
          layerRef: { layerIndex: 1 },
          maskIndex: 1,
          reversePath: true,
          perpendicularToPath: true,
          forceAlignPath: true,
          firstMargin: 20,
          lastMargin: -15
        }
      });
      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_set_text_path", {
        layerRef: { layerIndex: 1 },
        maskIndex: 1,
        reversePath: true,
        perpendicularToPath: true,
        forceAlignPath: true,
        firstMargin: 20,
        lastMargin: -15
      });

      // Conflicting maskIndex + maskName rejected before calling AE
      const conflictRes = await client.callTool({
        name: "ae_set_text_path",
        arguments: {
          layerRef: { layerIndex: 1 },
          maskIndex: 1,
          maskName: "Arc Path"
        }
      });
      expect(conflictRes.isError).toBe(true);
      expect((conflictRes.content as any)[0].text).toContain("Specify either maskIndex or maskName");
      expect(mockCallAE).toHaveBeenCalledTimes(1);

      // Negative maskIndex rejected by Zod
      const badIdx = await client.callTool({
        name: "ae_set_text_path",
        arguments: { layerRef: { layerIndex: 1 }, maskIndex: -1 }
      });
      expect(badIdx.isError).toBe(true);

      await client.close();
    });

    it("ae_add_text_animator supports selectorType 'expression' alongside 'range' and 'wiggly'", async () => {
      mockCallAE.mockResolvedValueOnce({
        animatorName: "Expr Wave",
        layerName: "Headline",
        properties: ["position", "opacity"],
        selectorType: "expression",
        selectorMatchName: "ADBE Text Expressible Selector",
        expressionApplied: true
      });

      const { client } = await createTestMcpClient();

      const res = await client.callTool({
        name: "ae_add_text_animator",
        arguments: {
          layerRef: { layerName: "Headline" },
          name: "Expr Wave",
          properties: { position: [0, -40], opacity: 0 },
          selectorType: "expression",
          basedOn: "words",
          expression: "Math.sin(time * 4 + textIndex) * 100",
          amount: 100
        }
      });
      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith(
        "ae_add_text_animator",
        expect.objectContaining({
          selectorType: "expression",
          basedOn: "words",
          expression: "Math.sin(time * 4 + textIndex) * 100",
          amount: 100
        })
      );

      // Invalid selectorType rejected by Zod
      const badSel = await client.callTool({
        name: "ae_add_text_animator",
        arguments: {
          layerRef: { layerIndex: 1 },
          properties: { opacity: 0 },
          selectorType: "invalid_selector"
        }
      });
      expect(badSel.isError).toBe(true);

      await client.close();
    });

    it("ae_style_text_range validates startIndex/count and forwards style attributes", async () => {
      mockCallAE.mockResolvedValueOnce({
        layerIndex: 1,
        startIndex: 0,
        count: 5,
        endIndex: 5,
        updatedFields: ["fillColor", "fontSize", "fauxBold"],
        resultingText: "Hello World"
      });

      const { client } = await createTestMcpClient();

      const res = await client.callTool({
        name: "ae_style_text_range",
        arguments: {
          layerRef: { layerIndex: 1 },
          startIndex: 0,
          count: 5,
          fillColor: "#FF3300",
          fontSize: 120,
          fauxBold: true
        }
      });
      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_style_text_range", {
        layerRef: { layerIndex: 1 },
        startIndex: 0,
        count: 5,
        fillColor: "#FF3300",
        fontSize: 120,
        fauxBold: true
      });

      // count <= 0 rejected by Zod
      const badCount = await client.callTool({
        name: "ae_style_text_range",
        arguments: { layerRef: { layerIndex: 1 }, startIndex: 0, count: 0 }
      });
      expect(badCount.isError).toBe(true);

      // startIndex < 0 rejected by Zod
      const badStart = await client.callTool({
        name: "ae_style_text_range",
        arguments: { layerRef: { layerIndex: 1 }, startIndex: -1, count: 3 }
      });
      expect(badStart.isError).toBe(true);

      await client.close();
    });
  });

  describe("ExtendScript JSX Handlers Execution (Mock AE Sandbox)", () => {
    it("ae_get_text_document reads all 20 attributes for both point text and box text without throwing on unset fill/stroke/boxTextSize", () => {
      const { handlers } = createMockAESandbox();

      const pointDoc = handlers.ae_get_text_document({ layerRef: { layerIndex: 1 } });
      expect(pointDoc.text).toBe("Hello World");
      expect(pointDoc.font).toBe("HelveticaNeue-Bold");
      expect(pointDoc.fontSize).toBe(96);
      expect(pointDoc.applyFill).toBe(true);
      expect(pointDoc.fillColor).toEqual([1, 0.5, 0]);
      expect(pointDoc.applyStroke).toBe(false);
      expect(pointDoc.strokeColor).toBeNull();
      expect(pointDoc.strokeWidth).toBe(0);
      expect(pointDoc.strokeOverFill).toBe(false);
      expect(pointDoc.tracking).toBe(25);
      expect(pointDoc.leading).toBe(0);
      expect(pointDoc.autoLeading).toBe(true);
      expect(pointDoc.baselineShift).toBe(0);
      expect(pointDoc.justification).toBe("center");
      expect(pointDoc.fauxBold).toBe(false);
      expect(pointDoc.fauxItalic).toBe(false);
      expect(pointDoc.allCaps).toBe(false);
      expect(pointDoc.smallCaps).toBe(false);
      expect(pointDoc.boxText).toBe(false);
      expect(pointDoc.boxTextSize).toBeNull();

      const boxDoc = handlers.ae_get_text_document({ layerRef: { layerName: "BodyCopy" } });
      expect(boxDoc.boxText).toBe(true);
      expect(boxDoc.boxTextSize).toEqual([800, 400]);
      expect(boxDoc.applyStroke).toBe(true);
      expect(boxDoc.strokeColor).toEqual([0, 0, 0]);
      expect(boxDoc.strokeWidth).toBe(2);
      expect(boxDoc.strokeOverFill).toBe(true);
      expect(boxDoc.autoLeading).toBe(false);
      expect(boxDoc.leading).toBe(44);
      expect(boxDoc.baselineShift).toBe(-2);
      expect(boxDoc.justification).toBe("fullJustifyLastLineLeft");
      expect(boxDoc.fauxBold).toBe(true);

      // Non-text layer throws clear error
      expect(() => handlers.ae_get_text_document({ layerRef: { layerIndex: 3 } })).toThrow(
        /not a TextLayer/i
      );
    });

    it("ae_update_text updates partial attributes inside an undo group and guards boxTextSize on point text", () => {
      const { handlers, undoLog } = createMockAESandbox();

      const updated = handlers.ae_update_text({
        layerRef: { layerIndex: 1 },
        text: "Updated Title",
        fontSize: 120,
        strokeColor: "#00FF00",
        strokeWidth: 3,
        strokeOverFill: true,
        tracking: 150,
        leading: 130,
        baselineShift: 5,
        justification: "right",
        fauxBold: true,
        fauxItalic: true,
        allCaps: true
      });

      expect(updated.document.text).toBe("Updated Title");
      expect(updated.document.fontSize).toBe(120);
      expect(updated.document.applyStroke).toBe(true);
      expect(updated.document.strokeColor).toEqual([0, 1, 0]);
      expect(updated.document.strokeWidth).toBe(3);
      expect(updated.document.strokeOverFill).toBe(true);
      expect(updated.document.tracking).toBe(150);
      expect(updated.document.leading).toBe(130);
      expect(updated.document.autoLeading).toBe(false);
      expect(updated.document.baselineShift).toBe(5);
      expect(updated.document.justification).toBe("right");
      expect(updated.document.fauxBold).toBe(true);
      expect(updated.document.fauxItalic).toBe(true);
      expect(updated.document.allCaps).toBe(true);
      expect(undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_update_text" },
        { action: "end" }
      ]);

      // Resizing boxTextSize works on box text layer
      const boxUpdated = handlers.ae_update_text({
        layerRef: { layerName: "BodyCopy" },
        boxTextSize: [1000, 500]
      });
      expect(boxUpdated.document.boxTextSize).toEqual([1000, 500]);

      // Setting boxTextSize on point text throws clear error and still closes undo group
      const beforeCount = undoLog.length;
      expect(() =>
        handlers.ae_update_text({
          layerRef: { layerIndex: 1 },
          boxTextSize: [500, 200]
        })
      ).toThrow(/point text/i);
      expect(undoLog.slice(beforeCount)).toEqual([
        { action: "begin", name: "AE Bridge: ae_update_text" },
        { action: "end" }
      ]);
    });

    it("ae_add_text uses addText for point text and addBoxText when boxSize is provided, applying typography options", () => {
      const { handlers, mainComp, undoLog } = createMockAESandbox();

      const pt = handlers.ae_add_text({
        text: "Point Headline",
        fontSize: 64,
        fillColor: "#FFFFFF"
      });
      expect(pt.boxText).toBe(false);
      expect(mainComp.addTextCalls[0]).toEqual({ type: "point", text: "Point Headline" });

      const box = handlers.ae_add_text({
        text: "Box Paragraph",
        boxSize: [700, 300],
        tracking: 50,
        leading: 48,
        strokeColor: "#FF0000",
        strokeWidth: 2,
        baselineShift: 3,
        fauxBold: true,
        fauxItalic: true,
        allCaps: true
      });
      expect(box.boxText).toBe(true);
      expect(box.boxTextSize).toEqual([700, 300]);
      expect(mainComp.addTextCalls[1]).toEqual({
        type: "box",
        text: "Box Paragraph",
        boxSize: [700, 300]
      });

      const readBack = handlers.ae_get_text_document({ layerRef: { layerIndex: box.index } });
      expect(readBack.boxText).toBe(true);
      expect(readBack.boxTextSize).toEqual([700, 300]);
      expect(readBack.tracking).toBe(50);
      expect(readBack.leading).toBe(48);
      expect(readBack.applyStroke).toBe(true);
      expect(readBack.strokeColor).toEqual([1, 0, 0]);
      expect(readBack.strokeWidth).toBe(2);
      expect(readBack.baselineShift).toBe(3);
      expect(readBack.fauxBold).toBe(true);
      expect(readBack.fauxItalic).toBe(true);
      expect(readBack.allCaps).toBe(true);
      expect(undoLog[0]).toEqual({ action: "begin", name: "AE Bridge: ae_add_text" });
    });

    it("ae_list_fonts filters nested app.fonts.allFonts & missingOrSubstitutedFonts and errors cleanly on AE < 24.0", () => {
      const { handlers } = createMockAESandbox({ aeVersion: "24.5.0", hasAppFonts: true });

      const all = handlers.ae_list_fonts({});
      expect(all.totalMatched).toBe(4);
      expect(all.missingOrSubstitutedCount).toBe(1);
      expect(all.fonts.some((f: any) => f.postScriptName === "Inter-Variable" && f.isVariable === true)).toBe(true);

      const byFamily = handlers.ae_list_fonts({ family: "helvetica" });
      expect(byFamily.totalMatched).toBe(2);

      const bySearch = handlers.ae_list_fonts({ search: "bold" });
      expect(bySearch.totalMatched).toBe(1);
      expect(bySearch.fonts[0].postScriptName).toBe("HelveticaNeue-Bold");

      const missing = handlers.ae_list_fonts({ missingOnly: true });
      expect(missing.totalMatched).toBe(1);
      expect(missing.fonts[0].postScriptName).toBe("MissingBrand-Heavy");
      expect(missing.fonts[0].isMissingOrSubstituted).toBe(true);

      const limited = handlers.ae_list_fonts({ limit: 2 });
      expect(limited.returned).toBe(2);
      expect(limited.totalMatched).toBe(4);
      expect(limited.truncated).toBe(true);

      // AE < 24.0 without app.fonts must return exact clear unsupported error (never faked)
      const legacy = createMockAESandbox({ aeVersion: "23.6.0", hasAppFonts: false });
      expect(() => legacy.handlers.ae_list_fonts({})).toThrow(
        "unsupported in AE 23.6.0: app.fonts requires AE 24.0+"
      );
    });

    it("ae_set_text_path binds mask by index or name and updates ADBE Text Path Options inside undo group", () => {
      const { handlers, undoLog } = createMockAESandbox();

      const resByName = handlers.ae_set_text_path({
        layerRef: { layerIndex: 1 },
        maskName: "Wave Path",
        reversePath: true,
        perpendicularToPath: false,
        forceAlignPath: true,
        firstMargin: 45,
        lastMargin: -20
      });
      expect(resByName.maskIndex).toBe(2);
      expect(resByName.maskName).toBe("Wave Path");
      expect(resByName.reversePath).toBe(true);
      expect(resByName.perpendicularToPath).toBe(false);
      expect(resByName.forceAlignPath).toBe(true);
      expect(resByName.firstMargin).toBe(45);
      expect(resByName.lastMargin).toBe(-20);
      expect(undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_set_text_path" },
        { action: "end" }
      ]);

      // Detach with maskIndex: 0
      const detached = handlers.ae_set_text_path({
        layerRef: { layerIndex: 1 },
        maskIndex: 0
      });
      expect(detached.maskIndex).toBe(0);
      expect(detached.maskName).toBeNull();

      // Out-of-range maskIndex throws
      expect(() =>
        handlers.ae_set_text_path({ layerRef: { layerIndex: 1 }, maskIndex: 9 })
      ).toThrow(/out of range/i);
    });

    it("ae_add_text_animator supports expression selector (ADBE Text Expressible Selector) plus range and wiggly", () => {
      const { handlers, pointTextLayer, undoLog } = createMockAESandbox();

      const exprRes = handlers.ae_add_text_animator({
        layerRef: { layerIndex: 1 },
        name: "Wave Expr",
        properties: { position: [0, -30], opacity: 0 },
        selectorType: "expression",
        basedOn: "words",
        amount: 50,
        expression: "selectorValue * (textIndex / textTotal)"
      });

      expect(exprRes.selectorType).toBe("expression");
      expect(exprRes.selectorMatchName).toBe("ADBE Text Expressible Selector");
      expect(exprRes.expressionApplied).toBe(true);
      expect(exprRes.properties).toEqual(["opacity", "position"]);
      expect(undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_add_text_animator" },
        { action: "end" }
      ]);

      const addedAnim = pointTextLayer.animators.property(1)!;
      const sel = addedAnim.property("ADBE Text Selectors")!.property(1)!;
      expect(sel.matchName).toBe("ADBE Text Expressible Selector");
      expect(sel.property("ADBE Text Range Type2")!.value).toBe(3); // words
      expect(sel.property("ADBE Text Expressible Amount")!.value).toEqual([50, 50, 50]);
      expect(sel.property("ADBE Text Expressible Amount")!.expression).toBe(
        "selectorValue * (textIndex / textTotal)"
      );

      // Backwards-compatible range & wiggly still work
      const rangeRes = handlers.ae_add_text_animator({
        layerRef: { layerIndex: 1 },
        properties: { tracking: 100 },
        selectorType: "range",
        start: 10,
        end: 90
      });
      expect(rangeRes.selectorType).toBe("range");

      const wigglyRes = handlers.ae_add_text_animator({
        layerRef: { layerIndex: 1 },
        properties: { rotation: 15 },
        selectorType: "wiggly"
      });
      expect(wigglyRes.selectorType).toBe("wiggly");
    });

    it("ae_style_text_range invokes characterRange(start, start+count) and errors clearly when unavailable", () => {
      const { handlers, pointTextLayer, undoLog } = createMockAESandbox({
        aeVersion: "24.5.0",
        hasCharacterRange: true
      });

      const res = handlers.ae_style_text_range({
        layerRef: { layerIndex: 1 },
        startIndex: 6,
        count: 5,
        fillColor: "#00AAFF",
        fontSize: 110,
        fauxBold: true,
        allCaps: true
      });

      expect(res.startIndex).toBe(6);
      expect(res.count).toBe(5);
      expect(res.endIndex).toBe(11);
      expect(res.updatedFields).toEqual(["fontSize", "fillColor", "fauxBold", "allCaps"]);
      expect(pointTextLayer.textDoc._rangeEdits).toHaveLength(1);
      expect(pointTextLayer.textDoc._rangeEdits[0].start).toBe(6);
      expect(pointTextLayer.textDoc._rangeEdits[0].end).toBe(11);
      expect(pointTextLayer.textDoc._rangeEdits[0].props.fontSize).toBe(110);
      expect(pointTextLayer.textDoc._rangeEdits[0].props.fauxBold).toBe(true);
      expect(undoLog).toEqual([
        { action: "begin", name: "AE Bridge: ae_style_text_range" },
        { action: "end" }
      ]);

      // Replacement text shorter than original count must re-acquire CharacterRange without invalid-range throw
      const shorterRes = handlers.ae_style_text_range({
        layerRef: { layerIndex: 1 },
        startIndex: 6,
        count: 5, // "World" -> "AE"
        text: "AE",
        fillColor: "#FF0000",
        fontSize: 130
      });
      expect(shorterRes.resultingText).toBe("Hello AE");
      expect(shorterRes.startIndex).toBe(6);
      expect(shorterRes.count).toBe(2);
      expect(shorterRes.endIndex).toBe(8);
      expect(shorterRes.updatedFields).toEqual(["text", "fontSize", "fillColor"]);
      const lastShorterEdit = pointTextLayer.textDoc._rangeEdits[pointTextLayer.textDoc._rangeEdits.length - 1];
      expect(lastShorterEdit.start).toBe(6);
      expect(lastShorterEdit.end).toBe(8);
      expect(lastShorterEdit.props.fontSize).toBe(130);

      // Replacement text longer than original count styles the entire expanded replacement span
      const longerRes = handlers.ae_style_text_range({
        layerRef: { layerIndex: 1 },
        startIndex: 0,
        count: 5, // "Hello" -> "Greetings"
        text: "Greetings",
        fauxItalic: true
      });
      expect(longerRes.resultingText).toBe("Greetings AE");
      expect(longerRes.startIndex).toBe(0);
      expect(longerRes.count).toBe(9);
      expect(longerRes.endIndex).toBe(9);
      const lastLongerEdit = pointTextLayer.textDoc._rangeEdits[pointTextLayer.textDoc._rangeEdits.length - 1];
      expect(lastLongerEdit.start).toBe(0);
      expect(lastLongerEdit.end).toBe(9);
      expect(lastLongerEdit.props.fauxItalic).toBe(true);

      // Empty replacement deletes the span and safely skips character styling
      const emptyRes = handlers.ae_style_text_range({
        layerRef: { layerIndex: 1 },
        startIndex: 9,
        count: 3, // " AE" -> ""
        text: "",
        fontSize: 80
      });
      expect(emptyRes.resultingText).toBe("Greetings");
      expect(emptyRes.count).toBe(0);
      expect(emptyRes.endIndex).toBe(9);
      expect(emptyRes.updatedFields).toEqual(["text"]);

      // Out-of-bounds range throws
      expect(() =>
        handlers.ae_style_text_range({
          layerRef: { layerIndex: 1 },
          startIndex: 8,
          count: 10,
          fontSize: 50
        })
      ).toThrow(/out of bounds/i);

      // Runtime guard on AE < 24.2 without characterRange must return clear error (never faked)
      const legacy = createMockAESandbox({ aeVersion: "24.0.0", hasCharacterRange: false });
      expect(() =>
        legacy.handlers.ae_style_text_range({
          layerRef: { layerIndex: 1 },
          startIndex: 0,
          count: 5,
          fontSize: 50
        })
      ).toThrow("unsupported in AE 24.0.0: TextDocument.characterRange requires AE 24.2+");
    });

    it("enforces static safety: zero eval() in text.jsx and standardized undo groups on all mutating handlers", () => {
      const textJsx = fs.readFileSync(
        path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "text.jsx"),
        "utf-8"
      );
      expect(textJsx).not.toMatch(/\beval\s*\(/);
      expect(textJsx).toContain('app.beginUndoGroup("AE Bridge: ae_update_text")');
      expect(textJsx).toContain('app.beginUndoGroup("AE Bridge: ae_set_text_path")');
      expect(textJsx).toContain('app.beginUndoGroup("AE Bridge: ae_style_text_range")');
    });
  });
});
