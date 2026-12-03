import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { startBridge, stopBridge, getOrCreateAuthToken } from "../src/bridge.js";
import { MockAEPanel } from "./harness/mock-panel.js";
import { registerTemplateTools } from "../src/tools/templates.js";
import { getToolMetadata } from "../src/tools/toolsets.js";
import { getToolCatalog } from "../src/tools/registry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const HELPERS_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx");
const TEMPLATES_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "templates.jsx");

// ---- Node VM harness for ExtendScript (helpers.jsx + templates.jsx) ----

class MockFolderItem {
  id: number;
  name: string;
  constructor(id: number, name: string) {
    this.id = id;
    this.name = name;
  }
}

class MockFootageItem {
  id: number;
  name: string;
  mainSource: any;
  constructor(id: number, name: string, mainSource: any = {}) {
    this.id = id;
    this.name = name;
    this.mainSource = mainSource;
  }
}

class MockSolidSource {
  color: number[];
  constructor(color: number[] = [0, 0, 0]) {
    this.color = color;
  }
}

class MockLayer {
  index: number;
  name: string;
  matchName: string;
  enabled = true;
  inPoint = 0;
  outPoint = 10;
  startTime = 0;
  parent: any = null;
  containingComp: any = null;
  propertyDepth = 0;
  protected _props: Record<string, any> = {};

  constructor(index: number, name: string, matchName = "ADBE Layer") {
    this.index = index;
    this.name = name;
    this.matchName = matchName;
  }

  setProps(props: Record<string, any>) {
    this._props = props;
    return this;
  }

  property(key: string | number) {
    if (typeof key === "number") {
      const vals = Object.values(this._props);
      return vals[key - 1] ?? null;
    }
    return this._props[key] ?? null;
  }

  get numProperties() {
    return Object.keys(this._props).length;
  }
}

class MockAVLayer extends MockLayer {
  source: any;
  nullLayer = false;
  adjustmentLayer = false;
  canAddToMotionGraphicsTemplate?: (comp: any) => boolean;
  addToMotionGraphicsTemplateAs?: (comp: any, name: string) => boolean;
  addToMotionGraphicsTemplate?: (comp: any) => boolean;

  constructor(index: number, name: string, source: any = null, matchName = "ADBE AV Layer") {
    super(index, name, matchName);
    this.source = source;
  }
}

class MockTextLayer extends MockAVLayer {
  constructor(index: number, name: string) {
    super(index, name, null, "ADBE Text Layer");
  }
}

class MockCameraLayer extends MockLayer {
  constructor(index: number, name: string) {
    super(index, name, "ADBE Camera Layer");
  }
}

class MockLightLayer extends MockLayer {
  constructor(index: number, name: string) {
    super(index, name, "ADBE Light Layer");
  }
}

class MockShapeLayer extends MockAVLayer {
  constructor(index: number, name: string) {
    super(index, name, null, "ADBE Vector Layer");
  }
}

class MockCompItem {
  id: number;
  name: string;
  layers: MockLayer[] = [];
  motionGraphicsTemplateName?: string;

  constructor(id: number, name: string, includeTemplateName = true) {
    this.id = id;
    this.name = name;
    if (includeTemplateName) {
      this.motionGraphicsTemplateName = "";
    }
  }

  get numLayers() {
    return this.layers.length;
  }

  layer(index: number) {
    return this.layers[index - 1] ?? null;
  }

  addLayer(l: MockLayer) {
    l.containingComp = this;
    this.layers.push(l);
    return l;
  }
}

const MOCK_PROPERTY_TYPE = {
  PROPERTY: 6212,
  INDEXED_GROUP: 6213,
  NAMED_GROUP: 6214
};

const MOCK_PROPERTY_VALUE_TYPE = {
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

function makePropertyGroup(name: string, matchName: string, children: any[]) {
  return {
    name,
    matchName,
    propertyType: MOCK_PROPERTY_TYPE.NAMED_GROUP,
    numProperties: children.length,
    property(key: number | string) {
      if (typeof key === "number") {
        return children[key - 1] ?? null;
      }
      return children.find((c) => c.name === key || c.matchName === key) ?? null;
    }
  };
}

function createTemplatesVm(options: {
  aeVersion?: string;
  items?: any[];
  activeItem?: any;
}) {
  const undoEvents: Array<{ type: "begin" | "end"; name?: string }> = [];
  const itemsList = options.items ?? [];
  const itemsMap: any = {
    addFolder(name: string) {
      const f = new MockFolderItem(itemsList.length + 100, name);
      itemsList.push(f);
      itemsMap[itemsList.length] = f;
      return f;
    }
  };
  itemsList.forEach((it, idx) => {
    itemsMap[idx + 1] = it;
  });

  const sandbox: any = {
    $: { global: {} },
    app: {
      version: options.aeVersion ?? "24.5.0",
      project: {
        get numItems() {
          return itemsList.length;
        },
        items: itemsMap,
        activeItem: options.activeItem ?? itemsList.find((x) => x instanceof MockCompItem) ?? null,
        rootFolder: new MockFolderItem(0, "Root")
      },
      beginUndoGroup(name: string) {
        undoEvents.push({ type: "begin", name });
      },
      endUndoGroup() {
        undoEvents.push({ type: "end" });
      }
    },
    CompItem: MockCompItem,
    AVLayer: MockAVLayer,
    Layer: MockLayer,
    TextLayer: MockTextLayer,
    CameraLayer: MockCameraLayer,
    LightLayer: MockLightLayer,
    ShapeLayer: MockShapeLayer,
    FolderItem: MockFolderItem,
    FootageItem: MockFootageItem,
    SolidSource: MockSolidSource,
    PropertyType: MOCK_PROPERTY_TYPE,
    PropertyValueType: MOCK_PROPERTY_VALUE_TYPE,
    File: function MockFile(p: string) {
      return { fsName: p, parent: { exists: true, create() {} } };
    }
  };

  sandbox.$.global = sandbox;
  sandbox.$.global.aeBridge = { handlers: {} };

  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(HELPERS_JSX_PATH, "utf-8"), context, { filename: "helpers.jsx" });
  vm.runInContext(fs.readFileSync(TEMPLATES_JSX_PATH, "utf-8"), context, { filename: "templates.jsx" });

  return {
    handlers: sandbox.aeBridge.handlers as Record<string, (params: any) => any>,
    undoEvents,
    sandbox
  };
}

describe("Phase 2 Templates (Essential Graphics / MOGRT)", () => {
  describe("Toolset & Registry Metadata", () => {
    it("registers ae_list_essential_properties (readOnly) and ae_set_essential_property (mutating) in the render toolset", () => {
      const listMeta = getToolMetadata("ae_list_essential_properties");
      expect(listMeta).toEqual({
        toolset: "render",
        readOnly: true,
        access: "readOnly",
        destructive: false
      });

      const setMeta = getToolMetadata("ae_set_essential_property");
      expect(setMeta).toEqual({
        toolset: "render",
        readOnly: false,
        access: "mutating",
        destructive: false
      });

      const catalog = getToolCatalog();
      const names = new Set(catalog.map((t) => t.name));
      expect(names.has("ae_add_to_essential_graphics")).toBe(true);
      expect(names.has("ae_list_essential_properties")).toBe(true);
      expect(names.has("ae_set_essential_property")).toBe(true);
      expect(names.has("ae_export_mogrt")).toBe(true);
      expect(names.has("ae_render_mogrt")).toBe(true);
      expect(names.has("ae_batch_csv_replace")).toBe(true);

      // ae_add_to_essential_graphics path parameter is now optional
      const addEg = catalog.find((t) => t.name === "ae_add_to_essential_graphics")!;
      const pathParam = addEg.params.find((p) => p.name === "path");
      expect(pathParam).toBeDefined();
      expect(pathParam!.required).toBe(false);
      expect(addEg.params.some((p) => p.name === "mediaReplacement")).toBe(true);
      expect(addEg.params.some((p) => p.name === "templateName")).toBe(true);
    });
  });

  describe("MCP Tools: Zod Validation, Dispatching & AE_BRIDGE_ALLOWED_DIRS Hardening", () => {
    let tempHome: string;
    let tempRoot: string;
    let allowedDir: string;
    let outsideDir: string;
    const originalHome = process.env.AE_BRIDGE_HOME;
    const originalAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;
    const testPort = 19782;
    let mockPanel: MockAEPanel;
    let client: Client;

    beforeEach(async () => {
      tempHome = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-p2-tpl-home-"));
      tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-p2-tpl-fs-"));
      allowedDir = path.join(tempRoot, "allowed");
      outsideDir = path.join(tempRoot, "outside");
      fs.mkdirSync(allowedDir, { recursive: true });
      fs.mkdirSync(outsideDir, { recursive: true });

      process.env.AE_BRIDGE_HOME = tempHome;
      delete process.env.AE_BRIDGE_ALLOWED_DIRS;

      mockPanel = new MockAEPanel();
      await startBridge(testPort);
      const token = getOrCreateAuthToken();
      await mockPanel.connect(testPort, token);

      const server = new McpServer({ name: "test-templates", version: "1.0.0" });
      registerTemplateTools(server);

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
      await server.connect(serverTransport);
      await client.connect(clientTransport);
    });

    afterEach(async () => {
      try {
        await client.close();
      } catch {}
      mockPanel.disconnect();
      await stopBridge();

      if (originalHome !== undefined) {
        process.env.AE_BRIDGE_HOME = originalHome;
      } else {
        delete process.env.AE_BRIDGE_HOME;
      }
      if (originalAllowedDirs !== undefined) {
        process.env.AE_BRIDGE_ALLOWED_DIRS = originalAllowedDirs;
      } else {
        delete process.env.AE_BRIDGE_ALLOWED_DIRS;
      }

      try {
        fs.rmSync(tempHome, { recursive: true, force: true });
      } catch {}
      try {
        fs.rmSync(tempRoot, { recursive: true, force: true });
      } catch {}
    });

    it("ae_add_to_essential_graphics supports property mode, media replacement mode (omitted path or flag), and templateName", async () => {
      // 1. Property mode (backwards-compatible)
      const propRes = await client.callTool({
        name: "ae_add_to_essential_graphics",
        arguments: {
          layerRef: { layerName: "Title Layer" },
          path: ["Text", "Source Text"],
          label: "Main Title",
          templateName: "Lower Third Pro"
        }
      });
      expect(propRes.isError).toBeFalsy();
      expect(mockPanel.receivedCalls[0].method).toBe("ae_add_to_essential_graphics");
      expect(mockPanel.receivedCalls[0].params.templateName).toBe("Lower Third Pro");

      // 2. Media Replacement mode (path omitted)
      const mediaOmitRes = await client.callTool({
        name: "ae_add_to_essential_graphics",
        arguments: {
          layerRef: { layerIndex: 2 },
          label: "Hero Footage"
        }
      });
      expect(mediaOmitRes.isError).toBeFalsy();
      expect(mockPanel.receivedCalls[1].method).toBe("ae_add_to_essential_graphics");
      expect(mockPanel.receivedCalls[1].params.path).toBeUndefined();

      // 3. Media Replacement mode (explicit flag)
      const mediaFlagRes = await client.callTool({
        name: "ae_add_to_essential_graphics",
        arguments: {
          layerRef: { layerIndex: 2 },
          mediaReplacement: true,
          label: "Hero Footage"
        }
      });
      expect(mediaFlagRes.isError).toBeFalsy();

      // 4. Rejects mediaReplacement: false with omitted path
      const badRes = await client.callTool({
        name: "ae_add_to_essential_graphics",
        arguments: {
          layerRef: { layerIndex: 2 },
          mediaReplacement: false
        }
      });
      expect(badRes.isError).toBe(true);
      expect((badRes.content as any)[0].text).toMatch(/path is required/i);
    });

    it("ae_list_essential_properties dispatches cleanly with compRef and layerRef", async () => {
      const res = await client.callTool({
        name: "ae_list_essential_properties",
        arguments: {
          compRef: { compName: "MainComp" },
          layerRef: { layerIndex: 1 }
        }
      });
      expect(res.isError).toBeFalsy();
      expect(mockPanel.receivedCalls[0].method).toBe("ae_list_essential_properties");
      expect(mockPanel.receivedCalls[0].params).toEqual({
        compRef: { compName: "MainComp" },
        layerRef: { layerIndex: 1 }
      });
    });

    it("ae_set_essential_property validates required target & override fields before dispatching", async () => {
      // Missing propertyIndex and propertyName
      const noTarget = await client.callTool({
        name: "ae_set_essential_property",
        arguments: {
          layerRef: { layerIndex: 1 },
          value: "Hello"
        }
      });
      expect(noTarget.isError).toBe(true);
      expect((noTarget.content as any)[0].text).toMatch(/propertyIndex or propertyName/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // Missing value/expression/expressionEnabled/alternateSource
      const noMutation = await client.callTool({
        name: "ae_set_essential_property",
        arguments: {
          layerRef: { layerIndex: 1 },
          propertyName: "Headline"
        }
      });
      expect(noMutation.isError).toBe(true);
      expect((noMutation.content as any)[0].text).toMatch(/at least one of/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // Empty alternateSource object
      const emptyAlt = await client.callTool({
        name: "ae_set_essential_property",
        arguments: {
          layerRef: { layerIndex: 1 },
          propertyIndex: 2,
          alternateSource: {}
        }
      });
      expect(emptyAlt.isError).toBe(true);
      expect((emptyAlt.content as any)[0].text).toMatch(/itemId or itemName/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // Valid value override
      const okValue = await client.callTool({
        name: "ae_set_essential_property",
        arguments: {
          layerRef: { layerName: "Card Precomp" },
          propertyName: "Headline",
          value: "Updated Title"
        }
      });
      expect(okValue.isError).toBeFalsy();
      expect(mockPanel.receivedCalls[0].method).toBe("ae_set_essential_property");

      // Valid alternateSource override
      const okAlt = await client.callTool({
        name: "ae_set_essential_property",
        arguments: {
          layerRef: { layerIndex: 1 },
          propertyIndex: 3,
          alternateSource: { itemId: 12 }
        }
      });
      expect(okAlt.isError).toBeFalsy();
      expect(mockPanel.receivedCalls[1].params.alternateSource).toEqual({ itemId: 12 });
    });

    it("hardens ae_export_mogrt and ae_render_mogrt against AE_BRIDGE_ALLOWED_DIRS escapes", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      // Allowed output path succeeds for ae_export_mogrt
      const goodMogrt = path.join(allowedDir, "out", "lower_third.mogrt");
      const okExport = await client.callTool({
        name: "ae_export_mogrt",
        arguments: { outputPath: goodMogrt }
      });
      expect(okExport.isError).toBeFalsy();
      expect(mockPanel.receivedCalls.some((c) => c.method === "ae_export_mogrt")).toBe(true);

      // Disallowed output path blocked BEFORE calling AE
      mockPanel.receivedCalls = [];
      const badMogrt = path.join(outsideDir, "evil.mogrt");
      const blockedExport = await client.callTool({
        name: "ae_export_mogrt",
        arguments: { outputPath: badMogrt }
      });
      expect(blockedExport.isError).toBe(true);
      expect((blockedExport.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // Path traversal blocked on ae_render_mogrt
      const traversalMogrt = path.join(allowedDir, "..", "outside", "escape.mogrt");
      const blockedRender = await client.callTool({
        name: "ae_render_mogrt",
        arguments: { outputPath: traversalMogrt }
      });
      expect(blockedRender.isError).toBe(true);
      expect((blockedRender.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // Symlink/junction escape blocked on ae_render_mogrt
      const linkDir = path.join(allowedDir, "escape-link");
      fs.symlinkSync(outsideDir, linkDir, process.platform === "win32" ? "junction" : "dir");
      const symlinkMogrt = path.join(linkDir, "via_link.mogrt");
      const blockedSymlink = await client.callTool({
        name: "ae_render_mogrt",
        arguments: { outputPath: symlinkMogrt }
      });
      expect(blockedSymlink.isError).toBe(true);
      expect((blockedSymlink.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // Allowed output path succeeds for ae_render_mogrt
      const okRender = await client.callTool({
        name: "ae_render_mogrt",
        arguments: { outputPath: path.join(allowedDir, "alias.mogrt") }
      });
      expect(okRender.isError).toBeFalsy();
      expect(mockPanel.receivedCalls.some((c) => c.method === "ae_export_mogrt")).toBe(true);
    });

    it("hardens ae_batch_csv_replace file reads against AE_BRIDGE_ALLOWED_DIRS while preserving inline CSV", async () => {
      const csvContent = "id,Title,Accent\nv1,Hello World,#ff0066\nv2,Second Card,#00ccff\n";
      const allowedCsv = path.join(allowedDir, "rows.csv");
      const outsideCsv = path.join(outsideDir, "secret.csv");
      fs.writeFileSync(allowedCsv, csvContent, "utf-8");
      fs.writeFileSync(outsideCsv, csvContent, "utf-8");

      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      // 1. Inline multiline CSV continues to work when AE_BRIDGE_ALLOWED_DIRS is set
      const inlineRes = await client.callTool({
        name: "ae_batch_csv_replace",
        arguments: { csvData: csvContent, suffixColumn: "id" }
      });
      expect(inlineRes.isError).toBeFalsy();
      expect(JSON.parse((inlineRes.content as any)[0].text).csvRowsProcessed).toBe(2);

      // 2. CSV file inside allowedDir succeeds
      const allowedRes = await client.callTool({
        name: "ae_batch_csv_replace",
        arguments: { csvData: allowedCsv, suffixColumn: "id" }
      });
      expect(allowedRes.isError).toBeFalsy();
      expect(JSON.parse((allowedRes.content as any)[0].text).csvRowsProcessed).toBe(2);

      // 3. CSV file outside allowedDir is blocked BEFORE calling AE
      mockPanel.receivedCalls = [];
      const blockedOutside = await client.callTool({
        name: "ae_batch_csv_replace",
        arguments: { csvData: outsideCsv, suffixColumn: "id" }
      });
      expect(blockedOutside.isError).toBe(true);
      expect((blockedOutside.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // 4. Traversal & symlink CSV escape blocked
      const linkDir = path.join(allowedDir, "csv-link");
      fs.symlinkSync(outsideDir, linkDir, process.platform === "win32" ? "junction" : "dir");
      const blockedSymlink = await client.callTool({
        name: "ae_batch_csv_replace",
        arguments: { csvData: path.join(linkDir, "secret.csv"), suffixColumn: "id" }
      });
      expect(blockedSymlink.isError).toBe(true);
      expect((blockedSymlink.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // 5. Render option blocked when default render dir is outside AE_BRIDGE_ALLOWED_DIRS
      const blockedRender = await client.callTool({
        name: "ae_batch_csv_replace",
        arguments: {
          csvData: csvContent,
          suffixColumn: "id",
          render: { preset: "mp4High" }
        }
      });
      expect(blockedRender.isError).toBe(true);
      expect((blockedRender.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockPanel.receivedCalls.length).toBe(0);

      // 6. Backwards-compatible when AE_BRIDGE_ALLOWED_DIRS is unset
      delete process.env.AE_BRIDGE_ALLOWED_DIRS;
      const unrestrictedRes = await client.callTool({
        name: "ae_batch_csv_replace",
        arguments: { csvData: outsideCsv, suffixColumn: "id" }
      });
      expect(unrestrictedRes.isError).toBeFalsy();
      expect(JSON.parse((unrestrictedRes.content as any)[0].text).csvRowsProcessed).toBe(2);
    });
  });

  describe("ExtendScript JSX Handlers (Node VM)", () => {
    it("ae_add_to_essential_graphics: adds AVLayer media replacement + sets templateName on AE 18.0+ with proper undo group", () => {
      const comp = new MockCompItem(1, "TemplateComp");
      const footage = new MockFootageItem(10, "Logo.png");
      const mediaLayer = new MockAVLayer(1, "Logo Placeholder", footage);
      const calls: Array<{ fn: string; comp: any; label?: string }> = [];

      mediaLayer.canAddToMotionGraphicsTemplate = (c) => {
        calls.push({ fn: "canAdd", comp: c });
        return true;
      };
      mediaLayer.addToMotionGraphicsTemplateAs = (c, lbl) => {
        calls.push({ fn: "addAs", comp: c, label: lbl });
        return true;
      };
      comp.addLayer(mediaLayer);

      const { handlers, undoEvents } = createTemplatesVm({
        aeVersion: "24.5.0",
        items: [comp, footage],
        activeItem: comp
      });

      const res = handlers.ae_add_to_essential_graphics({
        layerRef: { layerIndex: 1 },
        label: "Brand Logo",
        templateName: "Brand Lower Third"
      });

      expect(res.added).toBe(true);
      expect(res.kind).toBe("mediaReplacement");
      expect(res.mediaReplacement).toBe(true);
      expect(res.label).toBe("Brand Logo");
      expect(res.layerName).toBe("Logo Placeholder");
      expect(res.compId).toBe(1);
      expect(res.templateName).toBe("Brand Lower Third");
      expect(comp.motionGraphicsTemplateName).toBe("Brand Lower Third");
      expect(calls).toEqual([
        { fn: "canAdd", comp },
        { fn: "addAs", comp, label: "Brand Logo" }
      ]);
      expect(undoEvents).toEqual([
        { type: "begin", name: "AE Bridge: ae_add_to_essential_graphics" },
        { type: "end" }
      ]);
    });

    it("ae_add_to_essential_graphics: guards AE < 18.0 for media replacement and AE < 15.0 for templateName, closing undo group cleanly", () => {
      const comp17 = new MockCompItem(1, "OldComp");
      const mediaLayer17 = new MockAVLayer(1, "BG Clip", new MockFootageItem(2, "bg.mp4"));
      comp17.addLayer(mediaLayer17);

      const vm17 = createTemplatesVm({
        aeVersion: "17.7.0",
        items: [comp17],
        activeItem: comp17
      });

      expect(() =>
        vm17.handlers.ae_add_to_essential_graphics({
          layerRef: { layerIndex: 1 },
          mediaReplacement: true,
          label: "BG Media"
        })
      ).toThrow("unsupported in AE 17.7.0: Essential Graphics media replacement requires AE 18.0+");

      // Undo group must still close in finally
      expect(vm17.undoEvents).toEqual([
        { type: "begin", name: "AE Bridge: ae_add_to_essential_graphics" },
        { type: "end" }
      ]);

      // AE 18.0+ without addToMotionGraphicsTemplateAs method still returns AE 18.0+ unsupported message
      const vmMissingApi = createTemplatesVm({
        aeVersion: "22.0.0",
        items: [comp17],
        activeItem: comp17
      });
      expect(() =>
        vmMissingApi.handlers.ae_add_to_essential_graphics({
          layerRef: { layerIndex: 1 }
        })
      ).toThrow("unsupported in AE 22.0.0: Essential Graphics media replacement requires AE 18.0+");

      // AE < 15.0 guards comp.motionGraphicsTemplateName
      const comp14 = new MockCompItem(2, "LegacyComp", false);
      const textLayer14 = new MockTextLayer(1, "Headline");
      const sourceTextProp = {
        name: "Source Text",
        matchName: "ADBE Text Document",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        canAddToMotionGraphicsTemplate: () => true,
        addToMotionGraphicsTemplateAs: () => true
      };
      textLayer14.setProps({
        Text: makePropertyGroup("Text", "ADBE Text Properties", [sourceTextProp])
      });
      comp14.addLayer(textLayer14);

      const vm14 = createTemplatesVm({
        aeVersion: "14.2.1",
        items: [comp14],
        activeItem: comp14
      });
      expect(() =>
        vm14.handlers.ae_add_to_essential_graphics({
          layerRef: { layerIndex: 1 },
          path: ["Text", "Source Text"],
          templateName: "Legacy Template"
        })
      ).toThrow("unsupported in AE 14.2.1: motionGraphicsTemplateName requires AE 15.0+");
    });

    it("ae_add_to_essential_graphics: rejects non-AVLayer and canAddToMotionGraphicsTemplate=false in media replacement mode, and preserves property mode", () => {
      const comp = new MockCompItem(1, "MainComp");
      const camLayer = new MockCameraLayer(1, "Main Camera");
      const blockedMediaLayer = new MockAVLayer(2, "Unusable Layer", new MockFootageItem(5, "x.png"));
      blockedMediaLayer.canAddToMotionGraphicsTemplate = () => false;
      blockedMediaLayer.addToMotionGraphicsTemplateAs = () => true;

      const textLayer = new MockTextLayer(3, "Headline");
      let addedPropLabel: string | null = null;
      const sourceTextProp = {
        name: "Source Text",
        matchName: "ADBE Text Document",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        canAddToMotionGraphicsTemplate: () => true,
        addToMotionGraphicsTemplateAs: (_c: any, lbl: string) => {
          addedPropLabel = lbl;
          return true;
        }
      };
      textLayer.setProps({
        Text: makePropertyGroup("Text", "ADBE Text Properties", [sourceTextProp])
      });

      comp.addLayer(camLayer);
      comp.addLayer(blockedMediaLayer);
      comp.addLayer(textLayer);

      const { handlers } = createTemplatesVm({
        aeVersion: "24.5.0",
        items: [comp],
        activeItem: comp
      });

      expect(() =>
        handlers.ae_add_to_essential_graphics({ layerRef: { layerIndex: 1 } })
      ).toThrow(/not an AVLayer/i);

      expect(() =>
        handlers.ae_add_to_essential_graphics({ layerRef: { layerIndex: 2 } })
      ).toThrow(/cannot be added as an Essential Graphics media replacement/i);

      const propRes = handlers.ae_add_to_essential_graphics({
        layerRef: { layerIndex: 3 },
        path: ["Text", "Source Text"],
        label: "Hero Headline",
        templateName: "Hero Pack"
      });
      expect(propRes.added).toBe(true);
      expect(propRes.kind).toBe("property");
      expect(propRes.mediaReplacement).toBe(false);
      expect(propRes.property).toBe("Source Text");
      expect(propRes.label).toBe("Hero Headline");
      expect(addedPropLabel).toBe("Hero Headline");
      expect(comp.motionGraphicsTemplateName).toBe("Hero Pack");
    });

    it("ae_list_essential_properties: inspects ADBE Layer Overrides on AE 22.0+ and safely guards CUSTOM_VALUE / NO_VALUE and AE < 22.0", () => {
      const masterComp = new MockCompItem(2, "Card Master");
      const mainComp = new MockCompItem(1, "MainComp");
      const altItem = new MockFootageItem(77, "OverrideLogo.png");

      // Source layer + property inside masterComp (for AE 22.0+ essentialPropertySource)
      const masterTextLayer = new MockTextLayer(1, "Master Title Layer");
      const masterSourceProp = {
        name: "Source Text",
        propertyDepth: 2,
        propertyGroup(depth: number) {
          return depth === 2 ? masterTextLayer : null;
        }
      };
      const masterMediaLayer = new MockAVLayer(2, "Master Logo Layer", altItem);
      masterMediaLayer.containingComp = masterComp;

      let customGetterCalled = false;
      let noValueGetterCalled = false;
      let epSourceGetterCalledOnOldAe = false;

      const textEp = {
        propertyIndex: 1,
        name: "Card Headline",
        matchName: "ADBE Text Document",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        propertyValueType: MOCK_PROPERTY_VALUE_TYPE.TEXT_DOCUMENT,
        value: { text: "Quarterly Report", fontSize: 64 },
        isModified: true,
        canSetAlternateSource: false,
        canSetExpression: true,
        hasExpression: false,
        expression: "",
        expressionEnabled: false,
        get essentialPropertySource() {
          epSourceGetterCalledOnOldAe = true;
          return masterSourceProp;
        }
      };

      const mediaEp = {
        propertyIndex: 2,
        name: "Logo Dropzone",
        matchName: "ADBE Media Replacement",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        propertyValueType: MOCK_PROPERTY_VALUE_TYPE.NO_VALUE,
        get value() {
          noValueGetterCalled = true;
          throw new Error("NO_VALUE property cannot be read!");
        },
        isModified: true,
        canSetAlternateSource: true,
        alternateSource: altItem,
        canSetExpression: false,
        hasExpression: false,
        get essentialPropertySource() {
          epSourceGetterCalledOnOldAe = true;
          return masterMediaLayer;
        }
      };

      const customEp = {
        propertyIndex: 3,
        name: "Custom Curve",
        matchName: "ADBE Custom Control",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        propertyValueType: MOCK_PROPERTY_VALUE_TYPE.CUSTOM_VALUE,
        get value() {
          customGetterCalled = true;
          throw new Error("CUSTOM_VALUE property cannot be read!");
        },
        isModified: false,
        canSetAlternateSource: false,
        canSetExpression: false,
        hasExpression: false,
        essentialPropertySource: null
      };

      const precompLayer = new MockAVLayer(1, "Card Precomp", masterComp);
      precompLayer.setProps({
        "ADBE Layer Overrides": makePropertyGroup("Essential Properties", "ADBE Layer Overrides", [
          textEp,
          mediaEp,
          customEp
        ])
      });
      mainComp.addLayer(precompLayer);

      // 1. AE 24.5.0 (>= 22.0): extracts sourceLayerName & sourcePropertyName, never reads CUSTOM_VALUE/NO_VALUE .value
      const vm24 = createTemplatesVm({
        aeVersion: "24.5.0",
        items: [mainComp, masterComp, altItem],
        activeItem: mainComp
      });

      const res24 = vm24.handlers.ae_list_essential_properties({
        layerRef: { layerIndex: 1 }
      });

      expect(vm24.undoEvents.length).toBe(0); // read-only
      expect(customGetterCalled).toBe(false);
      expect(noValueGetterCalled).toBe(false);
      expect(res24.essentialPropertySourceSupported).toBe(true);
      expect(res24.sourceCompId).toBe(2);
      expect(res24.sourceCompName).toBe("Card Master");
      expect(res24.count).toBe(3);

      expect(res24.properties[0]).toMatchObject({
        index: 1,
        name: "Card Headline",
        matchName: "ADBE Text Document",
        value: "Quarterly Report",
        valueType: "TEXT_DOCUMENT",
        unreadable: false,
        isModified: true,
        canSetAlternateSource: false,
        sourceLayerName: "Master Title Layer",
        sourcePropertyName: "Source Text"
      });

      expect(res24.properties[1]).toMatchObject({
        index: 2,
        name: "Logo Dropzone",
        value: null,
        valueType: "NO_VALUE",
        unreadable: true,
        isModified: true,
        canSetAlternateSource: true,
        alternateSource: { itemId: 77, itemName: "OverrideLogo.png" },
        sourceLayerName: "Master Logo Layer",
        sourcePropertyName: null
      });

      expect(res24.properties[2]).toMatchObject({
        index: 3,
        name: "Custom Curve",
        value: null,
        valueType: "CUSTOM_VALUE",
        unreadable: true,
        isModified: false,
        canSetAlternateSource: false
      });

      // 2. AE 21.0.0 (< 22.0): must NOT touch essentialPropertySource
      epSourceGetterCalledOnOldAe = false;
      const vm21 = createTemplatesVm({
        aeVersion: "21.0.0",
        items: [mainComp, masterComp, altItem],
        activeItem: mainComp
      });

      const res21 = vm21.handlers.ae_list_essential_properties({
        layerRef: { layerIndex: 1 }
      });

      expect(epSourceGetterCalledOnOldAe).toBe(false);
      expect(res21.essentialPropertySourceSupported).toBe(false);
      expect(res21.properties[0].sourceLayerName).toBeNull();
      expect(res21.properties[0].sourcePropertyName).toBeNull();
      expect(res21.properties[1].sourceLayerName).toBeNull();
    });

    it("ae_set_essential_property: updates value (text/color/number), expression, and AE 22.0+ setAlternateSource inside undo group", () => {
      const masterComp = new MockCompItem(2, "Card Master");
      const mainComp = new MockCompItem(1, "MainComp");
      const replacementFootage = new MockFootageItem(55, "NewHero.mp4");
      const folderItem = new MockFolderItem(99, "Assets Bin");

      const textDoc: any = { text: "Old Headline", font: "Inter-Bold", fontSize: 72 };
      const textEp: any = {
        propertyIndex: 1,
        name: "Headline",
        matchName: "ADBE Text Document",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        propertyValueType: MOCK_PROPERTY_VALUE_TYPE.TEXT_DOCUMENT,
        value: textDoc,
        isModified: false,
        canSetAlternateSource: false,
        canSetExpression: true,
        hasExpression: false,
        expression: "",
        expressionEnabled: false,
        setValue(v: any) {
          this.value = v;
          this.isModified = true;
        }
      };

      const colorEp: any = {
        propertyIndex: 2,
        name: "Accent Color",
        matchName: "ADBE Color Control-0001",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        propertyValueType: MOCK_PROPERTY_VALUE_TYPE.COLOR,
        value: [0, 0, 0],
        isModified: false,
        canSetAlternateSource: false,
        canSetExpression: true,
        hasExpression: false,
        expression: "",
        expressionEnabled: false,
        setValue(v: any) {
          this.value = v;
          this.isModified = true;
        }
      };

      let assignedAlt: any = null;
      const mediaEp: any = {
        propertyIndex: 3,
        name: "Hero Media",
        matchName: "ADBE Media Replacement",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        propertyValueType: MOCK_PROPERTY_VALUE_TYPE.NO_VALUE,
        isModified: false,
        canSetAlternateSource: true,
        alternateSource: null,
        canSetExpression: false,
        hasExpression: false,
        setAlternateSource(item: any) {
          assignedAlt = item;
          this.alternateSource = item;
          this.isModified = true;
        }
      };

      const precompLayer = new MockAVLayer(1, "Card Precomp", masterComp);
      precompLayer.setProps({
        "ADBE Layer Overrides": makePropertyGroup("Essential Properties", "ADBE Layer Overrides", [
          textEp,
          colorEp,
          mediaEp
        ])
      });
      mainComp.addLayer(precompLayer);

      // 1. AE 24.5.0: text value + preserves TextDocument styling
      const vm24 = createTemplatesVm({
        aeVersion: "24.5.0",
        items: [mainComp, masterComp, replacementFootage, folderItem],
        activeItem: mainComp
      });

      const r1 = vm24.handlers.ae_set_essential_property({
        layerRef: { layerIndex: 1 },
        propertyIndex: 1,
        value: "Launch Keynote"
      });
      expect(r1.updated).toBe(true);
      expect(r1.value).toBe("Launch Keynote");
      expect(textEp.value.font).toBe("Inter-Bold"); // preserved TextDocument properties!
      expect(vm24.undoEvents).toEqual([
        { type: "begin", name: "AE Bridge: ae_set_essential_property" },
        { type: "end" }
      ]);

      // 2. Color hex + expression by case-insensitive propertyName
      const r2 = vm24.handlers.ae_set_essential_property({
        layerRef: { layerIndex: 1 },
        propertyName: "accent color",
        value: "#ff8000",
        expression: "thisComp.layer('Ctrl').effect('Color')(1)",
        expressionEnabled: true
      });
      expect(r2.updated).toBe(true);
      expect(r2.value[0]).toBeCloseTo(1, 3);
      expect(r2.value[1]).toBeCloseTo(128 / 255, 3);
      expect(r2.value[2]).toBeCloseTo(0, 3);
      expect(r2.expression).toBe("thisComp.layer('Ctrl').effect('Color')(1)");
      expect(r2.expressionEnabled).toBe(true);

      // 3. Alternate source via setAlternateSource (AE 22.0+)
      const r3 = vm24.handlers.ae_set_essential_property({
        layerRef: { layerIndex: 1 },
        propertyName: "Hero Media",
        alternateSource: { itemId: 55 }
      });
      expect(r3.updated).toBe(true);
      expect(assignedAlt).toBe(replacementFootage);
      expect(r3.alternateSource).toEqual({ itemId: 55, itemName: "NewHero.mp4" });

      // 4. Rejects FolderItem as alternateSource
      expect(() =>
        vm24.handlers.ae_set_essential_property({
          layerRef: { layerIndex: 1 },
          propertyIndex: 3,
          alternateSource: { itemId: 99 }
        })
      ).toThrow(/not FolderItem/i);

      // 5. Rejects static value on NO_VALUE media replacement property
      expect(() =>
        vm24.handlers.ae_set_essential_property({
          layerRef: { layerIndex: 1 },
          propertyIndex: 3,
          value: 42
        })
      ).toThrow(/NO_VALUE/i);

      // 6. Rejects alternateSource on property with canSetAlternateSource=false
      expect(() =>
        vm24.handlers.ae_set_essential_property({
          layerRef: { layerIndex: 1 },
          propertyIndex: 1,
          alternateSource: { itemId: 55 }
        })
      ).toThrow(/canSetAlternateSource is false/i);

      // 6b. Rejects when setAlternateSource function is absent even if canSetAlternateSource=true
      const brokenMediaEp: any = {
        propertyIndex: 4,
        name: "Missing API Media",
        matchName: "ADBE Media Replacement",
        propertyType: MOCK_PROPERTY_TYPE.PROPERTY,
        propertyValueType: MOCK_PROPERTY_VALUE_TYPE.NO_VALUE,
        canSetAlternateSource: true
      };
      const precompLayerBroken = new MockAVLayer(2, "Broken Precomp", masterComp);
      precompLayerBroken.setProps({
        "ADBE Layer Overrides": makePropertyGroup("Essential Properties", "ADBE Layer Overrides", [
          brokenMediaEp
        ])
      });
      mainComp.addLayer(precompLayerBroken);
      expect(() =>
        vm24.handlers.ae_set_essential_property({
          layerRef: { layerIndex: 2 },
          propertyIndex: 1,
          alternateSource: { itemId: 55 }
        })
      ).toThrow("unsupported in AE 24.5.0: Essential Property setAlternateSource requires AE 22.0+");

      // 7. AE < 22.0 guards setAlternateSource
      const vm21 = createTemplatesVm({
        aeVersion: "21.5.0",
        items: [mainComp, masterComp, replacementFootage],
        activeItem: mainComp
      });
      expect(() =>
        vm21.handlers.ae_set_essential_property({
          layerRef: { layerIndex: 1 },
          propertyIndex: 3,
          alternateSource: { itemName: "NewHero.mp4" }
        })
      ).toThrow("unsupported in AE 21.5.0: Essential Property setAlternateSource requires AE 22.0+");
      expect(vm21.undoEvents).toEqual([
        { type: "begin", name: "AE Bridge: ae_set_essential_property" },
        { type: "end" }
      ]);
    });
  });
});
