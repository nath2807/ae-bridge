import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import sharp from "sharp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { startBridge, stopBridge, getOrCreateAuthToken } from "../src/bridge.js";
import { MockAEPanel } from "./harness/mock-panel.js";
import { registerQaTools, compareFrameBuffers } from "../src/tools/qa.js";
import { getToolCatalog } from "../src/tools/registry.js";
import { getToolMetadata } from "../src/tools/toolsets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

async function makeSolidPng(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number
): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r, g, b }
    }
  })
    .png()
    .toBuffer();
}

async function makeSplitPng(
  width: number,
  height: number,
  leftColor: [number, number, number],
  rightColor: [number, number, number]
): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  const halfX = Math.floor(width / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const c = x < halfX ? leftColor : rightColor;
      raw[idx] = c[0];
      raw[idx + 1] = c[1];
      raw[idx + 2] = c[2];
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

// ---- Node vm sandbox harness for ExtendScript (helpers.jsx + qa.jsx) ----

interface MockPropSpec {
  name: string;
  matchName?: string;
  propertyType?: number;
  value?: any;
  canSetExpression?: boolean;
  expression?: string;
  expressionEnabled?: boolean;
  expressionError?: string;
  numKeys?: number;
  keys?: Array<{ time: number; value: any }>;
  children?: MockPropSpec[];
  enabled?: boolean;
}

function createQaJsxSandbox(options: {
  aeVersion?: string;
  fonts?: { missingOrSubstitutedFonts?: any[] } | undefined;
  comps: any[];
  activeComp?: any;
}) {
  const PropertyType = {
    PROPERTY: 6212,
    INDEXED_GROUP: 6213,
    NAMED_GROUP: 6214
  };

  class CompItem {
    id: number;
    name: string;
    width: number;
    height: number;
    duration: number;
    frameRate: number;
    frameDuration: number;
    pixelAspect: number;
    resolutionFactor: [number, number];
    bgColor: [number, number, number];
    time: number;
    _layers: any[];

    constructor(spec: any) {
      this.id = spec.id;
      this.name = spec.name;
      this.width = spec.width ?? 1920;
      this.height = spec.height ?? 1080;
      this.duration = spec.duration ?? 5;
      this.frameRate = spec.frameRate ?? 30;
      this.frameDuration = 1 / this.frameRate;
      this.pixelAspect = spec.pixelAspect ?? 1;
      this.resolutionFactor = spec.resolutionFactor ?? [1, 1];
      this.bgColor = spec.bgColor ?? [0, 0, 0];
      this.time = spec.time ?? 0;
      this._layers = spec.layers ?? [];
    }

    get numLayers(): number {
      return this._layers.length;
    }

    layer(index: number) {
      return this._layers[index - 1];
    }
  }

  class AVLayer {
    index: number;
    name: string;
    enabled: boolean;
    inPoint: number;
    outPoint: number;
    startTime: number;
    threeDLayer: boolean;
    nullLayer: boolean;
    adjustmentLayer: boolean;
    width: number;
    height: number;
    parent: any;
    source: any;
    _props: any[];
    _rect: any;

    constructor(spec: any) {
      this.index = spec.index;
      this.name = spec.name;
      this.enabled = spec.enabled ?? true;
      this.inPoint = spec.inPoint ?? 0;
      this.outPoint = spec.outPoint ?? 5;
      this.startTime = spec.startTime ?? 0;
      this.threeDLayer = spec.threeDLayer ?? false;
      this.nullLayer = spec.nullLayer ?? false;
      this.adjustmentLayer = spec.adjustmentLayer ?? false;
      this.width = spec.width ?? 1920;
      this.height = spec.height ?? 1080;
      this.parent = spec.parent ?? null;
      this.source = spec.source ?? null;
      this._rect = spec.rect ?? { left: 0, top: 0, width: this.width, height: this.height };
      this._props = [];
    }

    sourceRectAtTime() {
      return this._rect;
    }

    get numProperties(): number {
      return this._props.length;
    }

    property(key: number | string) {
      if (typeof key === "number") return this._props[key - 1] ?? null;
      for (const p of this._props) {
        if (p.name === key || p.matchName === key) return p;
      }
      return null;
    }
  }

  class TextLayer extends AVLayer {}
  class ShapeLayer extends AVLayer {}
  class CameraLayer extends AVLayer {}
  class LightLayer extends AVLayer {}
  class FootageItem {
    name: string;
    footageMissing: boolean;
    mainSource: any;
    file: any;
    constructor(spec: any) {
      this.name = spec.name ?? "footage.mp4";
      this.footageMissing = spec.footageMissing ?? false;
      this.mainSource = spec.mainSource ?? null;
      this.file = spec.file ?? null;
    }
  }
  class SolidSource {}
  class FolderItem {}

  function buildPropNode(spec: MockPropSpec, parent: any): any {
    const isGroup = Array.isArray(spec.children);
    const node: any = {
      name: spec.name,
      matchName: spec.matchName ?? spec.name,
      propertyType: spec.propertyType ?? (isGroup ? PropertyType.NAMED_GROUP : PropertyType.PROPERTY),
      parentProperty: parent,
      enabled: spec.enabled ?? true,
      canSetExpression: spec.canSetExpression ?? !isGroup,
      expression: spec.expression ?? "",
      expressionEnabled: spec.expressionEnabled ?? false,
      expressionError: spec.expressionError ?? "",
      value: spec.value,
      numKeys: spec.keys ? spec.keys.length : (spec.numKeys ?? 0),
      keyTime: (k: number) => (spec.keys ? spec.keys[k - 1].time : 0),
      keyValue: (k: number) => (spec.keys ? spec.keys[k - 1].value : spec.value),
      valueAtTime: () => spec.value
    };
    if (isGroup) {
      const children = spec.children!.map((c) => buildPropNode(c, node));
      node.numProperties = children.length;
      node.property = (key: number | string) => {
        if (typeof key === "number") return children[key - 1] ?? null;
        for (const c of children) {
          if (c.name === key || c.matchName === key) return c;
        }
        return null;
      };
    }
    return node;
  }

  function makeLayer(spec: any) {
    let layer: AVLayer;
    if (spec.kind === "text") layer = new TextLayer(spec);
    else if (spec.kind === "shape") layer = new ShapeLayer(spec);
    else if (spec.kind === "camera") layer = new CameraLayer(spec);
    else if (spec.kind === "light") layer = new LightLayer(spec);
    else {
      layer = new AVLayer(spec);
      if (spec.kind === "solid") {
        layer.source = new FootageItem({ name: spec.name, mainSource: new SolidSource() });
      }
    }

    const pos = spec.position ?? [0, 0];
    const anchor = spec.anchor ?? [0, 0];
    const scale = spec.scale ?? [100, 100];
    const rotation = spec.rotation ?? 0;
    const opacity = spec.opacity ?? 100;

    const defaultProps: MockPropSpec[] = [
      {
        name: "Transform",
        matchName: "ADBE Transform Group",
        children: [
          { name: "Anchor Point", matchName: "ADBE Anchor Point", value: anchor },
          {
            name: "Position",
            matchName: "ADBE Position",
            value: pos,
            ...(spec.positionProp || {})
          },
          {
            name: "Scale",
            matchName: "ADBE Scale",
            value: scale,
            ...(spec.scaleProp || {})
          },
          {
            name: "Rotation",
            matchName: "ADBE Rotate Z",
            value: rotation,
            ...(spec.rotationProp || {})
          },
          {
            name: "Opacity",
            matchName: "ADBE Opacity",
            value: opacity,
            ...(spec.opacityProp || {})
          }
        ]
      }
    ];

    if (spec.kind === "text") {
      defaultProps.push({
        name: "Text",
        matchName: "ADBE Text Properties",
        children: [
          {
            name: "Source Text",
            matchName: "ADBE Text Document",
            value: {
              fontSize: spec.fontSize ?? 48,
              applyFill: true,
              fillColor: spec.fillColor ?? [1, 1, 1]
            },
            ...(spec.sourceTextProp || {})
          }
        ]
      });
    }

    if (spec.extraProps) {
      defaultProps.push(...spec.extraProps);
    }

    layer._props = defaultProps.map((p) => buildPropNode(p, layer));
    return layer;
  }

  const builtComps = options.comps.map((c) => {
    const layers = (c.layers || []).map((l: any, i: number) =>
      makeLayer({ index: i + 1, ...l })
    );
    return new CompItem({ ...c, layers });
  });

  const projectItems: Record<number, any> = {};
  builtComps.forEach((c, idx) => {
    projectItems[idx + 1] = c;
  });

  let beginUndoCount = 0;
  let endUndoCount = 0;

  const app: any = {
    version: options.aeVersion ?? "24.5.0",
    beginUndoGroup: () => {
      beginUndoCount++;
    },
    endUndoGroup: () => {
      endUndoCount++;
    },
    project: {
      numItems: builtComps.length,
      items: projectItems,
      item: (idx: number) => projectItems[idx],
      activeItem: options.activeComp
        ? builtComps.find((c) => c.id === options.activeComp) ?? builtComps[0]
        : builtComps[0] ?? null
    }
  };

  if (options.fonts !== undefined) {
    app.fonts = options.fonts;
  }

  const sandbox: any = {
    $: { global: {} },
    app,
    CompItem,
    AVLayer,
    TextLayer,
    ShapeLayer,
    CameraLayer,
    LightLayer,
    FootageItem,
    SolidSource,
    FolderItem,
    PropertyType,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Error,
    isNaN,
    parseInt,
    parseFloat
  };
  sandbox.$.global = sandbox;
  sandbox.aeBridge = { handlers: {} };

  const helpersSrc = fs.readFileSync(
    path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx"),
    "utf-8"
  );
  const qaSrc = fs.readFileSync(
    path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "qa.jsx"),
    "utf-8"
  );

  const ctx = vm.createContext(sandbox);
  vm.runInContext(helpersSrc, ctx, { filename: "helpers.jsx" });
  vm.runInContext(qaSrc, ctx, { filename: "qa.jsx" });

  return {
    handlers: sandbox.aeBridge.handlers,
    getUndoCalls: () => ({ begin: beginUndoCount, end: endUndoCount })
  };
}

describe("Phase 2 QA Domain (ae_lint_expressions, extended ae_qa_check, ae_compare_frames)", () => {
  let tempDir: string;
  let allowedDir: string;
  let outsideDir: string;
  let tempHome: string;
  const originalHome = process.env.AE_BRIDGE_HOME;
  const originalAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;
  const testPort = 19866;
  let mockPanel: MockAEPanel;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-p2qa-"));
    allowedDir = path.join(tempDir, "allowed");
    outsideDir = path.join(tempDir, "outside");
    tempHome = path.join(tempDir, "home");
    fs.mkdirSync(allowedDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.mkdirSync(tempHome, { recursive: true });

    process.env.AE_BRIDGE_HOME = tempHome;
    delete process.env.AE_BRIDGE_ALLOWED_DIRS;
    mockPanel = new MockAEPanel();
  });

  afterEach(async () => {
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
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {}
  });

  describe("1. Registry & Toolset Metadata", () => {
    it("registers ae_lint_expressions and ae_compare_frames in 'qa' toolset as read-only non-destructive", () => {
      const catalog = getToolCatalog();

      for (const name of ["ae_lint_expressions", "ae_compare_frames", "ae_qa_check"]) {
        const meta = getToolMetadata(name);
        expect(meta, `Missing TOOL_METADATA for ${name}`).toBeDefined();
        expect(meta!.toolset).toBe("qa");
        expect(meta!.readOnly).toBe(true);
        expect(meta!.access).toBe("readOnly");
        expect(meta!.destructive).toBe(false);

        const entry = catalog.find((t) => t.name === name);
        expect(entry, `Missing catalog entry for ${name}`).toBeDefined();
        expect(entry!.toolset).toBe("qa");
        expect(entry!.readOnly).toBe(true);
        expect(entry!.destructive).toBe(false);
      }

      const qaCheckEntry = catalog.find((t) => t.name === "ae_qa_check")!;
      const qaParamNames = qaCheckEntry.params.map((p) => p.name);
      expect(qaParamNames).toContain("compRef");
      expect(qaParamNames).toContain("checkTimes");
      expect(qaParamNames).toContain("includePreview");
      expect(qaParamNames).toContain("expectedFps");
      expect(qaParamNames).toContain("expectedResolution");
      // New params must remain optional for backwards compatibility
      expect(qaCheckEntry.params.find((p) => p.name === "expectedFps")!.required).toBe(false);
      expect(qaCheckEntry.params.find((p) => p.name === "expectedResolution")!.required).toBe(false);
    });
  });

  describe("2. sharp Optical Diff Engine (compareFrameBuffers)", () => {
    it("reports zero diff, null PSNR (infinite), and identical=true for identical frames", async () => {
      const img = await makeSolidPng(32, 24, 120, 80, 200);
      const res = await compareFrameBuffers(img, img);

      expect(res.metrics.width).toBe(32);
      expect(res.metrics.height).toBe(24);
      expect(res.metrics.dimensionMismatch).toBe(false);
      expect(res.metrics.meanAbsDiff).toBe(0);
      expect(res.metrics.rmse).toBe(0);
      expect(res.metrics.psnr).toBeNull();
      expect(res.metrics.changedPixelPercent).toBe(0);
      expect(res.metrics.brightnessDelta).toBe(0);
      expect(res.metrics.contrastDelta).toBe(0);
      expect(res.metrics.identical).toBe(true);
      expect(res.diffImageBuffer).toBeUndefined();
    });

    it("computes exact metrics for pure black vs pure white frames", async () => {
      const black = await makeSolidPng(16, 16, 0, 0, 0);
      const white = await makeSolidPng(16, 16, 255, 255, 255);
      const res = await compareFrameBuffers(black, white);

      expect(res.metrics.meanAbsDiff).toBe(255);
      expect(res.metrics.rmse).toBe(255);
      expect(res.metrics.psnr).toBe(0);
      expect(res.metrics.changedPixelPercent).toBe(100);
      expect(res.metrics.brightnessA).toBe(0);
      expect(res.metrics.brightnessB).toBe(255);
      expect(res.metrics.brightnessDelta).toBe(255);
      expect(res.metrics.contrastDelta).toBe(0);
      expect(res.metrics.identical).toBe(false);
    });

    it("detects partial spatial differences, brightness/contrast delta, and respects pixelThreshold", async () => {
      const flat = await makeSolidPng(40, 20, 50, 50, 50);
      const split = await makeSplitPng(40, 20, [50, 50, 50], [150, 150, 150]);

      const res = await compareFrameBuffers(flat, split, { pixelThreshold: 5 });
      expect(res.metrics.changedPixelPercent).toBe(50);
      expect(res.metrics.meanAbsDiff).toBe(50);
      expect(res.metrics.psnr).not.toBeNull();
      expect(res.metrics.psnr!).toBeGreaterThan(10);
      expect(res.metrics.brightnessDelta).toBe(50);
      expect(res.metrics.contrastA).toBe(0);
      expect(res.metrics.contrastB).toBe(50);
      expect(res.metrics.contrastDelta).toBe(50);

      // Subtle delta below vs above pixelThreshold
      const slightlyBrighter = await makeSolidPng(20, 20, 53, 53, 53);
      const highThresh = await compareFrameBuffers(flat, slightlyBrighter, { pixelThreshold: 5 });
      expect(highThresh.metrics.changedPixelPercent).toBe(0);

      const lowThresh = await compareFrameBuffers(flat, slightlyBrighter, { pixelThreshold: 1 });
      expect(lowThresh.metrics.changedPixelPercent).toBe(100);
    });

    it("handles dimension mismatch cleanly and generates valid diff & sideBySide PNGs", async () => {
      const imgA = await makeSolidPng(64, 32, 20, 40, 60);
      const imgB = await makeSolidPng(32, 16, 20, 40, 200);

      const diffRes = await compareFrameBuffers(imgA, imgB, {
        includeDiffImage: true,
        diffImageMode: "diff",
        maxWidth: 48
      });
      expect(diffRes.metrics.dimensionMismatch).toBe(true);
      expect(diffRes.metrics.dimensionsA).toEqual({ width: 64, height: 32 });
      expect(diffRes.metrics.dimensionsB).toEqual({ width: 32, height: 16 });
      expect(diffRes.metrics.identical).toBe(false);
      expect(diffRes.diffImageBuffer).toBeInstanceOf(Buffer);

      const diffMeta = await sharp(diffRes.diffImageBuffer!).metadata();
      expect(diffMeta.format).toBe("png");
      expect(diffMeta.width).toBe(48);

      const sbsRes = await compareFrameBuffers(imgA, imgB, {
        includeDiffImage: true,
        diffImageMode: "sideBySide",
        maxWidth: 100
      });
      expect(sbsRes.diffImageBuffer).toBeInstanceOf(Buffer);
      const sbsMeta = await sharp(sbsRes.diffImageBuffer!).metadata();
      expect(sbsMeta.format).toBe("png");
      expect(sbsMeta.width).toBeLessThanOrEqual(100);
    });
  });

  describe("3. MCP Tools, Zod Validation, Mocked Dispatcher & AE_BRIDGE_ALLOWED_DIRS", () => {
    async function createMcpClient() {
      const server = new McpServer({ name: "p2-qa-test", version: "1.0.0" });
      registerQaTools(server);
      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
      await server.connect(serverTransport);
      await client.connect(clientTransport);
      return client;
    }

    it("validates Zod schemas and forwards JSON params for ae_lint_expressions and extended ae_qa_check", async () => {
      await startBridge(testPort);
      const token = getOrCreateAuthToken();
      await mockPanel.connect(testPort, token);

      const client = await createMcpClient();

      // Invalid scope rejected by Zod
      const badScope = await client.callTool({
        name: "ae_lint_expressions",
        arguments: { scope: "invalid_scope" }
      });
      expect(badScope.isError).toBe(true);

      // Valid ae_lint_expressions forwards structured params cleanly
      const lintRes = await client.callTool({
        name: "ae_lint_expressions",
        arguments: {
          compRef: { compName: "MainComp" },
          scope: "comp",
          includeDisabled: true,
          includeAll: true
        }
      });
      expect(lintRes.isError).toBeFalsy();
      const lintCall = mockPanel.receivedCalls.find((c) => c.method === "ae_lint_expressions");
      expect(lintCall).toBeDefined();
      expect(lintCall!.params).toEqual({
        compRef: { compName: "MainComp" },
        scope: "comp",
        includeDisabled: true,
        includeAll: true
      });

      // Invalid expectedFps / expectedResolution rejected by Zod
      const badFps = await client.callTool({
        name: "ae_qa_check",
        arguments: { expectedFps: -24 }
      });
      expect(badFps.isError).toBe(true);

      const badRes = await client.callTool({
        name: "ae_qa_check",
        arguments: { expectedResolution: [1920] }
      });
      expect(badRes.isError).toBe(true);

      // Valid extended ae_qa_check forwards expectedFps and expectedResolution
      const qaRes = await client.callTool({
        name: "ae_qa_check",
        arguments: {
          compRef: { compId: 1 },
          expectedFps: 24,
          expectedResolution: [1920, 1080]
        }
      });
      expect(qaRes.isError).toBeFalsy();
      const qaCall = mockPanel.receivedCalls.find((c) => c.method === "ae_qa_check");
      expect(qaCall).toBeDefined();
      expect(qaCall!.params).toEqual({
        compRef: { compId: 1 },
        expectedFps: 24,
        expectedResolution: [1920, 1080]
      });

      await client.close();
    });

    it("ae_compare_frames enforces AE_BRIDGE_ALLOWED_DIRS for disk paths and blocks traversal/symlinks", async () => {
      const client = await createMcpClient();

      const imgA = path.join(allowedDir, "frame_a.png");
      const imgB = path.join(allowedDir, "frame_b.png");
      const outsideImg = path.join(outsideDir, "secret.png");

      await fs.promises.writeFile(imgA, await makeSolidPng(24, 24, 10, 20, 30));
      await fs.promises.writeFile(imgB, await makeSolidPng(24, 24, 110, 120, 130));
      await fs.promises.writeFile(outsideImg, await makeSolidPng(24, 24, 255, 0, 0));

      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      // Allowed disk paths succeed and return metrics + optional diff image
      const okRes = await client.callTool({
        name: "ae_compare_frames",
        arguments: {
          imagePathA: imgA,
          imagePathB: imgB,
          includeDiffImage: true,
          diffImageMode: "diff"
        }
      });
      expect(okRes.isError).toBeFalsy();
      const contents = okRes.content as Array<any>;
      expect(contents.length).toBe(2);
      const parsed = JSON.parse(contents[0].text);
      expect(parsed.meanAbsDiff).toBe(100);
      expect(parsed.changedPixelPercent).toBe(100);
      expect(parsed.dimensionMismatch).toBe(false);
      expect(contents[1].type).toBe("image");
      expect(contents[1].mimeType).toBe("image/png");

      // Outside path blocked on side B
      const blockedB = await client.callTool({
        name: "ae_compare_frames",
        arguments: { imagePathA: imgA, imagePathB: outsideImg }
      });
      expect(blockedB.isError).toBe(true);
      expect((blockedB.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Path traversal blocked on side A
      const traversalA = path.join(allowedDir, "..", "outside", "secret.png");
      const blockedTraversal = await client.callTool({
        name: "ae_compare_frames",
        arguments: { imagePathA: traversalA, imagePathB: imgB }
      });
      expect(blockedTraversal.isError).toBe(true);
      expect((blockedTraversal.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Symlink escape blocked
      const linkDir = path.join(allowedDir, "escape-link");
      fs.symlinkSync(outsideDir, linkDir, process.platform === "win32" ? "junction" : "dir");
      const blockedSymlink = await client.callTool({
        name: "ae_compare_frames",
        arguments: { imagePathA: path.join(linkDir, "secret.png"), imagePathB: imgB }
      });
      expect(blockedSymlink.isError).toBe(true);
      expect((blockedSymlink.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Missing comparison sources rejected
      const missingSources = await client.callTool({
        name: "ae_compare_frames",
        arguments: {}
      });
      expect(missingSources.isError).toBe(true);
      expect((missingSources.content as any)[0].text).toMatch(/Specify two frames to compare/i);

      await client.close();
    });

    it("ae_compare_frames captures two timestamps or two comps via mocked ae_preview_frame dispatcher", async () => {
      await startBridge(testPort);
      const token = getOrCreateAuthToken();
      await mockPanel.connect(testPort, token);

      const client = await createMcpClient();

      // Mode 1: two timestamps on one comp
      const timeCompare = await client.callTool({
        name: "ae_compare_frames",
        arguments: {
          compRef: { compName: "MainComp" },
          timeA: 0.5,
          timeB: 2.5
        }
      });
      expect(timeCompare.isError).toBeFalsy();
      const timePayload = JSON.parse((timeCompare.content as any)[0].text);
      expect(timePayload.identical).toBe(true);
      expect(timePayload.meanAbsDiff).toBe(0);
      expect(timePayload.sourceA.type).toBe("comp");
      expect(timePayload.sourceB.type).toBe("comp");

      const previewCalls = mockPanel.receivedCalls.filter((c) => c.method === "ae_preview_frame");
      expect(previewCalls.length).toBe(2);
      expect(previewCalls[0].params.compRef).toEqual({ compName: "MainComp" });
      expect(previewCalls[0].params.time).toBe(0.5);
      expect(previewCalls[1].params.compRef).toEqual({ compName: "MainComp" });
      expect(previewCalls[1].params.time).toBe(2.5);

      // Mode 2: two comps
      mockPanel.receivedCalls = [];
      const compCompare = await client.callTool({
        name: "ae_compare_frames",
        arguments: {
          compRefA: { compId: 1 },
          compRefB: { compId: 2 },
          timeA: 1.0,
          timeB: 1.0
        }
      });
      expect(compCompare.isError).toBeFalsy();
      const compPreviewCalls = mockPanel.receivedCalls.filter((c) => c.method === "ae_preview_frame");
      expect(compPreviewCalls.length).toBe(2);
      expect(compPreviewCalls[0].params.compRef).toEqual({ compId: 1 });
      expect(compPreviewCalls[1].params.compRef).toEqual({ compId: 2 });

      await client.close();
    });
  });

  describe("4. Node vm ExtendScript JSX Tests (ae_lint_expressions & extended ae_qa_check)", () => {
    it("ae_lint_expressions walks project-wide by default, reports errors (incl. auto-disabled), supports comp scope & includeDisabled/includeAll without undo groups", () => {
      const longExpr = "var x = " + "1 + ".repeat(80) + "0;";
      const { handlers, getUndoCalls } = createQaJsxSandbox({
        comps: [
          {
            id: 101,
            name: "Hero Comp",
            layers: [
              {
                name: "Headline",
                kind: "text",
                positionProp: {
                  expression: "wiggle(2, 15)",
                  expressionEnabled: true,
                  expressionError: ""
                },
                opacityProp: {
                  expression: "missingVar * 2",
                  expressionEnabled: false, // AE auto-disables errored expressions
                  expressionError: "ReferenceError: missingVar is not defined"
                },
                extraProps: [
                  {
                    name: "Effects",
                    matchName: "ADBE Effect Parade",
                    children: [
                      {
                        name: "Slider Control",
                        matchName: "ADBE Slider Control",
                        children: [
                          {
                            name: "Slider",
                            matchName: "ADBE Slider Control-0001",
                            value: 10,
                            canSetExpression: true,
                            expression: longExpr,
                            expressionEnabled: false,
                            expressionError: ""
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            ]
          },
          {
            id: 202,
            name: "Endcard Comp",
            layers: [
              {
                name: "Logo",
                kind: "shape",
                scaleProp: {
                  expression: "badFunc()",
                  expressionEnabled: true,
                  expressionError: "TypeError: badFunc is not a function"
                }
              }
            ]
          }
        ]
      });

      // Default (no compRef) -> project-wide scan across both comps
      const projectReport = handlers.ae_lint_expressions({});
      expect(projectReport.scope).toBe("project");
      expect(projectReport.compsScanned).toBe(2);
      expect(projectReport.totalExpressions).toBe(4);
      expect(projectReport.enabledExpressions).toBe(2);
      expect(projectReport.disabledExpressions).toBe(2);
      expect(projectReport.errorCount).toBe(2);
      expect(projectReport.errors.length).toBe(2);
      expect(projectReport.disabled).toBeUndefined();
      expect(projectReport.expressions).toBeUndefined();

      const err1 = projectReport.errors[0];
      expect(err1).toMatchObject({
        compId: 101,
        compName: "Hero Comp",
        layerIndex: 1,
        layerName: "Headline",
        propertyPath: "Transform > Opacity",
        matchName: "ADBE Opacity",
        expressionEnabled: false,
        expressionError: "ReferenceError: missingVar is not defined",
        expressionSnippet: "missingVar * 2"
      });

      const err2 = projectReport.errors[1];
      expect(err2).toMatchObject({
        compId: 202,
        compName: "Endcard Comp",
        layerIndex: 1,
        layerName: "Logo",
        propertyPath: "Transform > Scale",
        matchName: "ADBE Scale",
        expressionEnabled: true,
        expressionError: "TypeError: badFunc is not a function"
      });

      // Passing compRef defaults scope to "comp"
      const compReport = handlers.ae_lint_expressions({
        compRef: { compId: 101 },
        includeDisabled: true,
        includeAll: true
      });
      expect(compReport.scope).toBe("comp");
      expect(compReport.compsScanned).toBe(1);
      expect(compReport.totalExpressions).toBe(3);
      expect(compReport.errorCount).toBe(1);
      expect(compReport.disabled.length).toBe(2);
      expect(compReport.expressions.length).toBe(3);

      // Verify nested property path and snippet truncation (>200 chars)
      const sliderEntry = compReport.disabled.find((e: any) => e.matchName === "ADBE Slider Control-0001");
      expect(sliderEntry).toBeDefined();
      expect(sliderEntry.propertyPath).toBe("Effects > Slider Control > Slider");
      expect(sliderEntry.expressionSnippet.endsWith("...")).toBe(true);
      expect(sliderEntry.expressionSnippet.length).toBe(203);

      // includeAll with includeDisabled: false limits expressions list to enabled only
      const enabledOnlyAll = handlers.ae_lint_expressions({
        compRef: { compId: 101 },
        includeAll: true,
        includeDisabled: false
      });
      expect(enabledOnlyAll.expressions.length).toBe(1);
      expect(enabledOnlyAll.expressions[0].expressionEnabled).toBe(true);

      // Read-only guarantee: zero undo groups opened
      expect(getUndoCalls()).toEqual({ begin: 0, end: 0 });
    });

    it("extended ae_qa_check checks AE 24.0+ missing/substituted fonts and degrades cleanly on AE 23.x", () => {
      // AE 24.0+ with missing & substituted fonts
      const ae24 = createQaJsxSandbox({
        aeVersion: "24.5.0",
        fonts: {
          missingOrSubstitutedFonts: [
            {
              postScriptName: "Inter-Bold",
              familyName: "Inter",
              styleName: "Bold",
              fullName: "Inter Bold",
              isSubstitute: true
            },
            {
              postScriptName: "CustomBrand-Regular",
              familyName: "CustomBrand",
              styleName: "Regular",
              fullName: "CustomBrand Regular",
              isSubstitute: false
            }
          ]
        },
        comps: [
          {
            id: 1,
            name: "FontTestComp",
            layers: [
              {
                name: "Safe Text",
                kind: "text",
                position: [500, 500],
                rect: { left: 0, top: 0, width: 300, height: 60 },
                fontSize: 48
              }
            ]
          }
        ]
      });

      const res24 = ae24.handlers.ae_qa_check({ checkTimes: [0.5] });
      expect(res24.fontsCheckSupported).toBe(true);
      expect(res24.missingFonts.length).toBe(2);
      expect(res24.missingFonts[0]).toMatchObject({
        postScriptName: "Inter-Bold",
        familyName: "Inter",
        isSubstitute: true
      });
      const fontIssues = res24.issues.filter((i: any) => i.category === "font");
      expect(fontIssues.length).toBe(2);
      expect(fontIssues[0].message).toContain("Inter Bold");
      expect(fontIssues[0].message).toContain("substituted");
      expect(fontIssues[1].message).toContain("CustomBrand Regular");
      expect(fontIssues[1].message).toContain("missing");
      expect(ae24.getUndoCalls()).toEqual({ begin: 0, end: 0 });

      // AE 23.x (no app.fonts) -> must NOT throw, reports fontsCheckSupported: false
      const ae23 = createQaJsxSandbox({
        aeVersion: "23.6.0",
        fonts: undefined,
        comps: [
          {
            id: 1,
            name: "LegacyComp",
            layers: [
              {
                name: "Safe Text",
                kind: "text",
                position: [500, 500],
                rect: { left: 0, top: 0, width: 300, height: 60 },
                fontSize: 48
              }
            ]
          }
        ]
      });

      const res23 = ae23.handlers.ae_qa_check({ checkTimes: [0.5] });
      expect(res23.fontsCheckSupported).toBe(false);
      expect(res23.missingFonts).toEqual([]);
      expect(res23.issues.filter((i: any) => i.category === "font")).toEqual([]);
      expect(ae23.getUndoCalls()).toEqual({ begin: 0, end: 0 });
    });

    it("extended ae_qa_check distinguishes action-safe (90% / 5% inset) from title-safe (80% / 10% inset) and avoids full-bleed background false positives", () => {
      // 1920x1080:
      // action-safe x: [96, 1824], y: [54, 1026]
      // title-safe  x: [192, 1728], y: [108, 972]
      const { handlers } = createQaJsxSandbox({
        comps: [
          {
            id: 1,
            name: "SafeZoneComp",
            width: 1920,
            height: 1080,
            layers: [
              // 1. Text inside both safe zones (non-overlapping Y=200)
              {
                name: "Centered Title",
                kind: "text",
                position: [500, 200],
                rect: { left: 0, top: 0, width: 400, height: 80 }
              },
              // 2. Text inside action-safe (x=120 >= 96) but outside title-safe (120 < 192), Y=400
              {
                name: "TitleSafeOnlyViolation",
                kind: "text",
                position: [120, 400],
                rect: { left: 0, top: 0, width: 300, height: 60 }
              },
              // 3. Text outside action-safe (x=30 < 96) AND title-safe (30 < 192), Y=600
              {
                name: "ActionAndTitleViolation",
                kind: "text",
                position: [30, 600],
                rect: { left: 0, top: 0, width: 300, height: 60 }
              },
              // 4. Foreground shape logo outside action-safe (x=20 < 96)
              {
                name: "Corner Badge",
                kind: "shape",
                position: [20, 20],
                rect: { left: 0, top: 0, width: 120, height: 120 }
              },
              // 5. Full-bleed background solid (should NOT trigger action-safe warning)
              {
                name: "Full BG",
                kind: "solid",
                position: [0, 0],
                rect: { left: 0, top: 0, width: 1920, height: 1080 }
              }
            ]
          }
        ]
      });

      const res = handlers.ae_qa_check({ checkTimes: [1.0] });
      expect(res.safeZones.actionSafe).toEqual({
        insetPercent: 5,
        left: 96,
        right: 1824,
        top: 54,
        bottom: 1026
      });
      expect(res.safeZones.titleSafe).toEqual({
        insetPercent: 10,
        left: 192,
        right: 1728,
        top: 108,
        bottom: 972
      });

      const byLayer = (name: string) => res.issues.filter((i: any) => i.layerName === name && i.category === "layout");

      // Centered Title: zero layout issues
      expect(byLayer("Centered Title")).toEqual([]);

      // TitleSafeOnlyViolation: title-safe ONLY, no action-safe
      const titleOnly = byLayer("TitleSafeOnlyViolation");
      expect(titleOnly.some((i: any) => i.safeZone === "title-safe")).toBe(true);
      expect(titleOnly.some((i: any) => i.safeZone === "action-safe")).toBe(false);

      // ActionAndTitleViolation: BOTH action-safe and title-safe reported
      const bothZones = byLayer("ActionAndTitleViolation");
      expect(bothZones.some((i: any) => i.safeZone === "action-safe")).toBe(true);
      expect(bothZones.some((i: any) => i.safeZone === "title-safe")).toBe(true);

      // Corner Badge shape: explicit action-safe violation
      const badgeIssues = byLayer("Corner Badge");
      expect(badgeIssues.length).toBe(1);
      expect(badgeIssues[0].safeZone).toBe("action-safe");

      // Full-bleed BG: zero layout issues
      expect(byLayer("Full BG")).toEqual([]);
    });

    it("extended ae_qa_check validates comp delivery specs (pixelAspect, resolutionFactor, expectedFps, expectedResolution)", () => {
      const { handlers } = createQaJsxSandbox({
        comps: [
          {
            id: 1,
            name: "DeliveryCheckComp",
            width: 1280,
            height: 720,
            frameRate: 24,
            pixelAspect: 1.333,
            resolutionFactor: [2, 2],
            layers: [
              {
                name: "Safe Text",
                kind: "text",
                position: [300, 300],
                rect: { left: 0, top: 0, width: 300, height: 60 },
                fontSize: 48
              }
            ]
          }
        ]
      });

      const res = handlers.ae_qa_check({
        checkTimes: [1.0],
        expectedFps: 30,
        expectedResolution: [1920, 1080]
      });

      expect(res.pixelAspect).toBe(1.333);
      expect(res.resolutionFactor).toEqual([2, 2]);
      expect(res.frameRate).toBe(24);
      expect(res.deliverySpec).toEqual({
        width: 1280,
        height: 720,
        frameRate: 24,
        pixelAspect: 1.333,
        resolutionFactor: [2, 2],
        expectedFps: 30,
        expectedResolution: [1920, 1080]
      });

      const deliveryIssues = res.issues.filter((i: any) => i.category === "delivery");
      expect(deliveryIssues.length).toBe(4);
      expect(deliveryIssues.some((i: any) => /non-square pixel aspect/i.test(i.message) && i.severity === "warning")).toBe(true);
      expect(deliveryIssues.some((i: any) => /resolutionFactor/i.test(i.message) && i.severity === "warning")).toBe(true);
      expect(deliveryIssues.some((i: any) => /expectedFps/i.test(i.message) && i.severity === "error")).toBe(true);
      expect(deliveryIssues.some((i: any) => /expectedResolution/i.test(i.message) && i.severity === "error")).toBe(true);

      // Matching delivery specs produce zero delivery issues
      const clean = createQaJsxSandbox({
        comps: [
          {
            id: 2,
            name: "CleanDeliveryComp",
            width: 1920,
            height: 1080,
            frameRate: 29.97,
            pixelAspect: 1,
            resolutionFactor: [1, 1],
            layers: [
              {
                name: "Safe Text",
                kind: "text",
                position: [400, 400],
                rect: { left: 0, top: 0, width: 300, height: 60 },
                fontSize: 48
              }
            ]
          }
        ]
      });
      const cleanRes = clean.handlers.ae_qa_check({
        checkTimes: [1.0],
        expectedFps: 29.97,
        expectedResolution: [1920, 1080]
      });
      expect(cleanRes.issues.filter((i: any) => i.category === "delivery")).toEqual([]);
    });
  });
});
