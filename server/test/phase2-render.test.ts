import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const mockCallAE = vi.fn();
const mockStartRenderJob = vi.fn();

vi.mock("../src/bridge.js", () => ({
  callAE: (...args: unknown[]) => mockCallAE(...args)
}));

vi.mock("../src/render/jobs.js", () => ({
  startRenderJob: (...args: unknown[]) => mockStartRenderJob(...args),
  getRenderJob: vi.fn(),
  cancelRenderJob: vi.fn(),
  listRenderJobs: vi.fn(() => [])
}));

import { registerRenderTools } from "../src/tools/render.js";
import { getToolMetadata, listToolsetsInfo } from "../src/tools/toolsets.js";
import { getToolCatalog } from "../src/tools/registry.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const HELPERS_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx");
const RENDER_JSX_PATH = path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "render.jsx");

async function createRenderTestClient() {
  const server = new McpServer({ name: "phase2-render-test", version: "1.0.0" });
  registerRenderTools(server);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "phase2-render-client", version: "1.0.0" }, { capabilities: {} });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { server, client };
}

// ---- Mock AE Render Queue Environment for Node vm JSX tests ----

const RQ_STATUS = {
  WILL_CONTINUE: 3012,
  NEEDS_OUTPUT: 3013,
  UNQUEUED: 3014,
  QUEUED: 3015,
  RENDERING: 3016,
  USER_STOPPED: 3017,
  ERR_STOPPED: 3018,
  DONE: 3019
};

const LOG_TYPE = {
  ERRORS_ONLY: 3212,
  ERRORS_AND_SETTINGS: 3213,
  ERRORS_AND_PER_FRAME_INFO: 3214
};

const POST_RENDER_ACTION = {
  NONE: 3612,
  IMPORT: 3613,
  IMPORT_AND_REPLACE_USAGE: 3614,
  SET_PROXY: 3615
};

interface MockOM {
  name: string;
  file: { fsName: string; parent?: { exists: boolean; create: () => void } } | null;
  postRenderAction: number;
  templates: string[];
  appliedTemplates: string[];
  savedTemplates: string[];
  applyTemplate: (name: string) => void;
  saveAsTemplate: (name: string) => void;
  throwOnSave?: boolean;
}

interface MockRQItem {
  comp: { id: number; name: string };
  status: number;
  render: boolean;
  timeSpanStart: number;
  timeSpanDuration: number;
  logType: number;
  templates: string[];
  appliedTemplates: string[];
  outputModules: MockOM[];
  numOutputModules: number;
  outputModule: (idx: number) => MockOM;
  applyTemplate: (name: string) => void;
  remove: () => void;
}

function createMockAEVm(options?: {
  rendering?: boolean;
  canQueueInAME?: boolean;
  items?: Array<{
    compId: number;
    compName: string;
    status: number;
    render?: boolean;
    timeSpanStart?: number;
    timeSpanDuration?: number;
    logType?: number;
    templates?: string[];
    outputModules?: Array<{
      name?: string;
      file?: string | null;
      postRenderAction?: number;
      templates?: string[];
      throwOnSave?: boolean;
    }>;
  }>;
}) {
  const undoLog: Array<{ op: "begin" | "end"; name?: string }> = [];
  const removalOrder: Array<{ compId: number; compName: string }> = [];
  const createdDirs: string[] = [];
  const controlCalls: Array<{ fn: string; arg?: unknown }> = [];

  const rqItems: MockRQItem[] = [];

  const renderQueue: any = {
    rendering: options?.rendering ?? false,
    canQueueInAME: options?.canQueueInAME ?? true,
    get numItems() {
      return rqItems.length;
    },
    items: new Proxy(rqItems, {
      get(target, prop) {
        if (typeof prop === "string" && /^\d+$/.test(prop)) {
          return target[Number(prop) - 1];
        }
        return (target as any)[prop];
      }
    }),
    item(idx: number) {
      return rqItems[idx - 1];
    },
    stopRendering() {
      controlCalls.push({ fn: "stopRendering" });
      renderQueue.rendering = false;
    },
    pauseRendering(paused: boolean) {
      controlCalls.push({ fn: "pauseRendering", arg: paused });
    },
    queueInAME(renderImmediately: boolean) {
      controlCalls.push({ fn: "queueInAME", arg: renderImmediately });
    }
  };

  for (const spec of options?.items ?? []) {
    const oms: MockOM[] = (
      spec.outputModules ?? [
        {
          name: "Lossless",
          file: "/renders/output.mov",
          postRenderAction: POST_RENDER_ACTION.NONE,
          templates: ["Lossless", "H.264 - Match Render Settings - 15 Mbps"]
        }
      ]
    ).map((omSpec) => {
      const om: MockOM = {
        name: omSpec.name ?? "Lossless",
        file: omSpec.file ? { fsName: omSpec.file } : null,
        postRenderAction: omSpec.postRenderAction ?? POST_RENDER_ACTION.NONE,
        templates: [...(omSpec.templates ?? ["Lossless"])],
        appliedTemplates: [],
        savedTemplates: [],
        throwOnSave: omSpec.throwOnSave,
        applyTemplate(tplName: string) {
          om.appliedTemplates.push(tplName);
          om.name = tplName;
        },
        saveAsTemplate(tplName: string) {
          if (om.throwOnSave) {
            throw new Error("Simulated saveAsTemplate failure");
          }
          om.savedTemplates.push(tplName);
          if (!om.templates.includes(tplName)) {
            om.templates.push(tplName);
          }
        }
      };
      return om;
    });

    const rqItem: MockRQItem = {
      comp: { id: spec.compId, name: spec.compName },
      status: spec.status,
      render: spec.render ?? spec.status === RQ_STATUS.QUEUED,
      timeSpanStart: spec.timeSpanStart ?? 0,
      timeSpanDuration: spec.timeSpanDuration ?? 10,
      logType: spec.logType ?? LOG_TYPE.ERRORS_ONLY,
      templates: [...(spec.templates ?? ["Best Settings", "Draft Settings"])],
      appliedTemplates: [],
      outputModules: oms,
      get numOutputModules() {
        return oms.length;
      },
      outputModule(idx: number) {
        return oms[idx - 1];
      },
      applyTemplate(tplName: string) {
        rqItem.appliedTemplates.push(tplName);
      },
      remove() {
        const pos = rqItems.indexOf(rqItem);
        if (pos !== -1) {
          removalOrder.push({ compId: rqItem.comp.id, compName: rqItem.comp.name });
          rqItems.splice(pos, 1);
        }
      }
    };
    rqItems.push(rqItem);
  }

  function MockFile(filePath: string) {
    const normalized = String(filePath).replace(/\\/g, "/");
    const lastSlash = normalized.lastIndexOf("/");
    const parentPath = lastSlash > 0 ? normalized.slice(0, lastSlash) : "/";
    return {
      fsName: normalized,
      fullName: normalized,
      parent: {
        fsName: parentPath,
        exists: false,
        create() {
          createdDirs.push(parentPath);
        }
      }
    };
  }

  const sandbox: any = {
    $: { global: {} },
    CompItem: function CompItem() {},
    FolderItem: function FolderItem() {},
    AVLayer: function AVLayer() {},
    CameraLayer: function CameraLayer() {},
    LightLayer: function LightLayer() {},
    ShapeLayer: function ShapeLayer() {},
    TextLayer: function TextLayer() {},
    FootageItem: function FootageItem() {},
    SolidSource: function SolidSource() {},
    File: MockFile,
    RQItemStatus: RQ_STATUS,
    LogType: LOG_TYPE,
    PostRenderAction: POST_RENDER_ACTION,
    app: {
      version: "24.6.0",
      project: {
        numItems: 0,
        items: {},
        renderQueue
      },
      beginUndoGroup(name: string) {
        undoLog.push({ op: "begin", name });
      },
      endUndoGroup() {
        undoLog.push({ op: "end" });
      }
    }
  };
  sandbox.$.global.aeBridge = { handlers: {} };

  const context = vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(HELPERS_JSX_PATH, "utf-8"), context, { filename: "helpers.jsx" });
  vm.runInContext(fs.readFileSync(RENDER_JSX_PATH, "utf-8"), context, { filename: "render.jsx" });

  // Expose helper globals on context root just like ExtendScript $.global
  for (const [k, v] of Object.entries(sandbox.$.global)) {
    if (!(k in sandbox)) {
      sandbox[k] = v;
    }
  }

  return {
    handlers: sandbox.$.global.aeBridge.handlers as Record<string, (p: any) => any>,
    rqItems,
    renderQueue,
    undoLog,
    removalOrder,
    createdDirs,
    controlCalls
  };
}

describe("Phase 2 Render Domain Tools & Path Safety", () => {
  let rootTmp: string;
  let allowedDir: string;
  let outsideDir: string;
  const originalAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;

  beforeEach(() => {
    mockCallAE.mockReset();
    mockStartRenderJob.mockReset();
    rootTmp = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-p2-render-"));
    allowedDir = path.join(rootTmp, "allowed");
    outsideDir = path.join(rootTmp, "outside");
    fs.mkdirSync(allowedDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    delete process.env.AE_BRIDGE_ALLOWED_DIRS;
  });

  afterEach(() => {
    if (originalAllowedDirs !== undefined) {
      process.env.AE_BRIDGE_ALLOWED_DIRS = originalAllowedDirs;
    } else {
      delete process.env.AE_BRIDGE_ALLOWED_DIRS;
    }
    try {
      fs.rmSync(rootTmp, { recursive: true, force: true });
    } catch {}
  });

  describe("1. Registry & Toolset Metadata", () => {
    it("registers all 3 new render tools in TOOL_METADATA under toolset 'render' with accurate safety flags", () => {
      expect(getToolMetadata("ae_list_render_queue")).toEqual({
        toolset: "render",
        readOnly: true,
        access: "readOnly",
        destructive: false
      });

      expect(getToolMetadata("ae_manage_render_queue")).toEqual({
        toolset: "render",
        readOnly: false,
        access: "mutating",
        destructive: true
      });

      expect(getToolMetadata("ae_save_output_template")).toEqual({
        toolset: "render",
        readOnly: false,
        access: "mutating",
        destructive: false
      });

      const catalog = getToolCatalog();
      const names = new Set(catalog.map((t) => t.name));
      expect(names.has("ae_list_render_queue")).toBe(true);
      expect(names.has("ae_manage_render_queue")).toBe(true);
      expect(names.has("ae_save_output_template")).toBe(true);

      const info = listToolsetsInfo({});
      const renderTs = info.toolsets.find((t) => t.name === "render");
      expect(renderTs?.tools).toContain("ae_list_render_queue");
      expect(renderTs?.tools).toContain("ae_manage_render_queue");
      expect(renderTs?.tools).toContain("ae_save_output_template");
    });
  });

  describe("2. MCP Tool Schemas, Mocked Dispatcher & Confirmation Gates", () => {
    it("ae_list_render_queue dispatches to ae_list_render_queue and returns structured JSON", async () => {
      const mockResp = {
        rendering: false,
        canQueueInAME: true,
        numItems: 1,
        items: [{ index: 1, compName: "Hero", compId: 10, status: "QUEUED", render: true }]
      };
      mockCallAE.mockResolvedValueOnce(mockResp);

      const { client } = await createRenderTestClient();
      const res = await client.callTool({ name: "ae_list_render_queue", arguments: {} });
      await client.close();

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_list_render_queue", {});
      expect(JSON.parse((res.content as any)[0].text)).toEqual(mockResp);
    });

    it("ae_manage_render_queue blocks destructive actions (remove/clear/stop) without confirm=true before calling AE", async () => {
      const { client } = await createRenderTestClient();

      for (const call of [
        { action: "remove", itemIndices: [1] },
        { action: "remove", itemIndices: [1], confirm: false },
        { action: "clear" },
        { action: "clear", doneOnly: true, confirm: false },
        { action: "stop" },
        { action: "stop", confirm: false }
      ]) {
        const res = await client.callTool({ name: "ae_manage_render_queue", arguments: call });
        expect(res.isError).toBe(true);
        expect((res.content as any)[0].text).toMatch(/confirm=true/i);
      }

      expect(mockCallAE).not.toHaveBeenCalled();
      await client.close();
    });

    it("ae_manage_render_queue dispatches destructive actions when confirm=true is provided", async () => {
      mockCallAE.mockResolvedValue({ ok: true });
      const { client } = await createRenderTestClient();

      const remRes = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "remove", itemIndices: [1, 3], confirm: true }
      });
      expect(remRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenNthCalledWith(1, "ae_manage_render_queue", {
        action: "remove",
        confirm: true,
        itemIndices: [1, 3]
      });

      const clearRes = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "clear", doneOnly: true, confirm: true }
      });
      expect(clearRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenNthCalledWith(2, "ae_manage_render_queue", {
        action: "clear",
        confirm: true,
        doneOnly: true
      });

      const stopRes = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "stop", confirm: true }
      });
      expect(stopRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenNthCalledWith(3, "ae_manage_render_queue", {
        action: "stop",
        confirm: true
      });

      await client.close();
    });

    it("ae_manage_render_queue validates setQueued, applyTemplates, pause, queueInAME and Zod constraints", async () => {
      mockCallAE.mockResolvedValue({ ok: true });
      const { client } = await createRenderTestClient();

      // Zod rejects invalid action and invalid postRenderAction
      const badAction = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "invalidAction" }
      });
      expect(badAction.isError).toBe(true);

      const badPra = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "applyTemplates", itemIndex: 1, postRenderAction: "DELETE_EVERYTHING" }
      });
      expect(badPra.isError).toBe(true);

      // setQueued requires queued & itemIndex/itemIndices
      const missingQueued = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "setQueued", itemIndex: 1 }
      });
      expect(missingQueued.isError).toBe(true);

      const validSetQueued = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "setQueued", itemIndex: 2, queued: false }
      });
      expect(validSetQueued.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenLastCalledWith("ae_manage_render_queue", {
        action: "setQueued",
        itemIndex: 2,
        queued: false
      });

      // applyTemplates enforces AE_BRIDGE_ALLOWED_DIRS on outputPath
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;
      const blockedOut = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: {
          action: "applyTemplates",
          itemIndex: 1,
          outputPath: path.join(outsideDir, "escape.mp4")
        }
      });
      expect(blockedOut.isError).toBe(true);
      expect((blockedOut.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      const allowedOutPath = path.join(allowedDir, "final.mp4");
      const allowedApply = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: {
          action: "applyTemplates",
          itemIndex: 1,
          outputModuleIndex: 2,
          renderSettingsTemplate: "Best Settings",
          outputModuleTemplate: "Lossless",
          outputPath: allowedOutPath,
          postRenderAction: "IMPORT"
        }
      });
      expect(allowedApply.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenLastCalledWith("ae_manage_render_queue", {
        action: "applyTemplates",
        itemIndex: 1,
        outputModuleIndex: 2,
        renderSettingsTemplate: "Best Settings",
        outputModuleTemplate: "Lossless",
        outputPath: path.join(fs.realpathSync(allowedDir), "final.mp4").replace(/\\/g, "/"),
        postRenderAction: "IMPORT"
      });

      // pause and queueInAME work without confirm
      const pauseRes = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "pause", paused: false }
      });
      expect(pauseRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenLastCalledWith("ae_manage_render_queue", {
        action: "pause",
        paused: false
      });

      const ameRes = await client.callTool({
        name: "ae_manage_render_queue",
        arguments: { action: "queueInAME", renderImmediately: true }
      });
      expect(ameRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenLastCalledWith("ae_manage_render_queue", {
        action: "queueInAME",
        renderImmediately: true
      });

      await client.close();
    });

    it("ae_save_output_template validates inputs via Zod and dispatches cleanly", async () => {
      mockCallAE.mockResolvedValueOnce({
        saved: true,
        templateName: "Custom H264",
        itemIndex: 1,
        outputModuleIndex: 1
      });
      const { client } = await createRenderTestClient();

      // Rejects blank templateName and invalid itemIndex
      const blankRes = await client.callTool({
        name: "ae_save_output_template",
        arguments: { itemIndex: 1, templateName: "   " }
      });
      expect(blankRes.isError).toBe(true);

      const zeroIdx = await client.callTool({
        name: "ae_save_output_template",
        arguments: { itemIndex: 0, templateName: "Valid" }
      });
      expect(zeroIdx.isError).toBe(true);
      expect(mockCallAE).not.toHaveBeenCalled();

      // Valid call
      const okRes = await client.callTool({
        name: "ae_save_output_template",
        arguments: { itemIndex: 1, templateName: "  Custom H264  " }
      });
      expect(okRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_save_output_template", {
        itemIndex: 1,
        outputModuleIndex: 1,
        templateName: "Custom H264"
      });

      await client.close();
    });
  });

  describe("3. Backwards-Compatible AE_BRIDGE_ALLOWED_DIRS Hardening on Existing Render Tools", () => {
    it("blocks disallowed output paths BEFORE invoking AE or aerender across all 5 render tools", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;
      const { client } = await createRenderTestClient();

      const blockedOutput = path.join(outsideDir, "blocked.mp4");
      const traversalOutput = path.join(allowedDir, "..", "outside", "escape.mp4");

      // 1. ae_render (ame & aerender)
      const r1 = await client.callTool({
        name: "ae_render",
        arguments: { preset: "mp4High", outputPath: blockedOutput, mode: "ame" }
      });
      expect(r1.isError).toBe(true);
      expect((r1.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      const r1b = await client.callTool({
        name: "ae_render",
        arguments: { preset: "mp4High", outputPath: traversalOutput, mode: "aerender" }
      });
      expect(r1b.isError).toBe(true);
      expect((r1b.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // 2. ae_render_job_start (outputPath & projectPath)
      const r2 = await client.callTool({
        name: "ae_render_job_start",
        arguments: { compName: "Main", outputPath: blockedOutput }
      });
      expect(r2.isError).toBe(true);
      expect((r2.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      const r2b = await client.callTool({
        name: "ae_render_job_start",
        arguments: {
          compName: "Main",
          outputPath: path.join(allowedDir, "ok.mp4"),
          projectPath: path.join(outsideDir, "secret.aep")
        }
      });
      expect(r2b.isError).toBe(true);
      expect((r2b.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // 3. ae_export_frame
      const r3 = await client.callTool({
        name: "ae_export_frame",
        arguments: { outputPath: path.join(outsideDir, "frame.png") }
      });
      expect(r3.isError).toBe(true);
      expect((r3.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // 4. ae_export_gif
      const r4 = await client.callTool({
        name: "ae_export_gif",
        arguments: { outputPath: path.join(outsideDir, "anim.gif") }
      });
      expect(r4.isError).toBe(true);
      expect((r4.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // 5. ae_batch_render (default output dir outside AE_BRIDGE_ALLOWED_DIRS)
      const r5 = await client.callTool({
        name: "ae_batch_render",
        arguments: { items: [{ preset: "mp4High", fileName: "clip.mp4" }] }
      });
      expect(r5.isError).toBe(true);
      expect((r5.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // 5b. ae_batch_render (fileName traversal even if default render dir is allowed)
      const defaultDir = path.join(os.homedir(), "Videos", "ae-bridge-renders");
      process.env.AE_BRIDGE_ALLOWED_DIRS = [allowedDir, defaultDir].join(path.delimiter);
      const r5b = await client.callTool({
        name: "ae_batch_render",
        arguments: { items: [{ preset: "mp4High", fileName: "../../escape.mp4" }] }
      });
      expect(r5b.isError).toBe(true);
      expect((r5b.content as any)[0].text).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Confirm zero calls reached AE or aerender
      expect(mockCallAE).not.toHaveBeenCalled();
      expect(mockStartRenderJob).not.toHaveBeenCalled();
      await client.close();
    });

    it("allows valid paths inside AE_BRIDGE_ALLOWED_DIRS and preserves unrestricted behavior when unset", async () => {
      const { client } = await createRenderTestClient();

      // With AE_BRIDGE_ALLOWED_DIRS set, path inside allowedDir succeeds
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;
      const allowedOut = path.join(allowedDir, "sub", "clip.mp4");
      mockCallAE.mockResolvedValueOnce({ status: "queued_in_ame", outputPath: allowedOut });

      const allowedRes = await client.callTool({
        name: "ae_render",
        arguments: { preset: "mp4High", outputPath: allowedOut, mode: "ame" }
      });
      expect(allowedRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith(
        "ae_render",
        expect.objectContaining({
          outputPath: path.join(fs.realpathSync(allowedDir), "sub", "clip.mp4").replace(/\\/g, "/")
        }),
        expect.any(Object)
      );

      mockStartRenderJob.mockReturnValueOnce({ id: "job_1", status: "running", outputPath: allowedOut });
      const jobRes = await client.callTool({
        name: "ae_render_job_start",
        arguments: { compName: "Main", outputPath: allowedOut }
      });
      expect(jobRes.isError).toBeFalsy();
      expect(mockStartRenderJob).toHaveBeenCalledTimes(1);

      // With AE_BRIDGE_ALLOWED_DIRS unset, outsideDir is allowed (100% backwards-compatible)
      delete process.env.AE_BRIDGE_ALLOWED_DIRS;
      const outsideOut = path.join(outsideDir, "unrestricted.mp4");
      mockCallAE.mockResolvedValueOnce({ status: "queued_in_ame", outputPath: outsideOut });

      const unrestrictedRes = await client.callTool({
        name: "ae_render",
        arguments: { preset: "mp4High", outputPath: outsideOut, mode: "ame" }
      });
      expect(unrestrictedRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenLastCalledWith(
        "ae_render",
        expect.objectContaining({
          outputPath: path.resolve(outsideOut).replace(/\\/g, "/")
        }),
        expect.any(Object)
      );

      await client.close();
    });
  });

  describe("4. ExtendScript (render.jsx) Node vm Handler Tests", () => {
    it("ae_list_render_queue maps all 8 RQItemStatus enums, LogType, PostRenderAction, and opens no undo group", () => {
      const env = createMockAEVm({
        rendering: true,
        canQueueInAME: true,
        items: [
          {
            compId: 1,
            compName: "Comp_QUEUED",
            status: RQ_STATUS.QUEUED,
            render: true,
            timeSpanStart: 1.5,
            timeSpanDuration: 8.5,
            logType: LOG_TYPE.ERRORS_AND_SETTINGS,
            templates: ["Best Settings", "Draft Settings"],
            outputModules: [
              {
                name: "H264 High",
                file: "C:\\renders\\comp1.mp4",
                postRenderAction: POST_RENDER_ACTION.IMPORT,
                templates: ["Lossless", "H264 High"]
              }
            ]
          },
          { compId: 2, compName: "Comp_UNQUEUED", status: RQ_STATUS.UNQUEUED, render: false, logType: LOG_TYPE.ERRORS_ONLY },
          {
            compId: 3,
            compName: "Comp_NEEDS_OUTPUT",
            status: RQ_STATUS.NEEDS_OUTPUT,
            outputModules: [{ name: "Lossless", file: null, postRenderAction: POST_RENDER_ACTION.NONE }]
          },
          { compId: 4, compName: "Comp_WILL_CONTINUE", status: RQ_STATUS.WILL_CONTINUE },
          { compId: 5, compName: "Comp_RENDERING", status: RQ_STATUS.RENDERING, logType: LOG_TYPE.ERRORS_AND_PER_FRAME_INFO },
          { compId: 6, compName: "Comp_USER_STOPPED", status: RQ_STATUS.USER_STOPPED },
          { compId: 7, compName: "Comp_ERR_STOPPED", status: RQ_STATUS.ERR_STOPPED },
          {
            compId: 8,
            compName: "Comp_DONE",
            status: RQ_STATUS.DONE,
            outputModules: [
              { name: "ProRes", file: "/out/done.mov", postRenderAction: POST_RENDER_ACTION.SET_PROXY },
              { name: "WAV", file: "/out/done.wav", postRenderAction: POST_RENDER_ACTION.IMPORT_AND_REPLACE_USAGE }
            ]
          }
        ]
      });

      const res = env.handlers.ae_list_render_queue({});
      expect(res.rendering).toBe(true);
      expect(res.canQueueInAME).toBe(true);
      expect(res.numItems).toBe(8);
      expect(res.items.map((i: any) => i.status)).toEqual([
        "QUEUED",
        "UNQUEUED",
        "NEEDS_OUTPUT",
        "WILL_CONTINUE",
        "RENDERING",
        "USER_STOPPED",
        "ERR_STOPPED",
        "DONE"
      ]);

      expect(res.items[0]).toEqual({
        index: 1,
        compName: "Comp_QUEUED",
        compId: 1,
        status: "QUEUED",
        render: true,
        timeSpanStart: 1.5,
        timeSpanDuration: 8.5,
        logType: "ERRORS_AND_SETTINGS",
        templates: ["Best Settings", "Draft Settings"],
        outputModules: [
          {
            index: 1,
            name: "H264 High",
            file: "C:/renders/comp1.mp4",
            postRenderAction: "IMPORT",
            templates: ["Lossless", "H264 High"]
          }
        ]
      });

      expect(res.items[2].outputModules[0].file).toBeNull();
      expect(res.items[4].logType).toBe("ERRORS_AND_PER_FRAME_INFO");
      expect(res.items[7].outputModules).toHaveLength(2);
      expect(res.items[7].outputModules[0].postRenderAction).toBe("SET_PROXY");
      expect(res.items[7].outputModules[1].postRenderAction).toBe("IMPORT_AND_REPLACE_USAGE");

      // Strictly read-only: zero undo groups opened
      expect(env.undoLog).toEqual([]);
    });

    it("ae_manage_render_queue setQueued and applyTemplates mutate cleanly within undo groups", () => {
      const env = createMockAEVm({
        items: [
          { compId: 10, compName: "Shot A", status: RQ_STATUS.QUEUED, render: true },
          { compId: 20, compName: "Shot B", status: RQ_STATUS.UNQUEUED, render: false }
        ]
      });

      const sq = env.handlers.ae_manage_render_queue({
        action: "setQueued",
        itemIndices: [1, 2],
        queued: true
      });
      expect(sq.updatedCount).toBe(2);
      expect(env.rqItems[0].render).toBe(true);
      expect(env.rqItems[1].render).toBe(true);
      expect(env.undoLog).toEqual([
        { op: "begin", name: "AE Bridge: ae_manage_render_queue" },
        { op: "end" }
      ]);

      const at = env.handlers.ae_manage_render_queue({
        action: "applyTemplates",
        itemIndex: 2,
        outputModuleIndex: 1,
        renderSettingsTemplate: "Best Settings",
        outputModuleTemplate: "AE Bridge H264 High",
        outputPath: "C:\\renders\\shot_b\\final.mp4",
        postRenderAction: "IMPORT_AND_REPLACE_USAGE"
      });

      expect(at.renderSettingsTemplateApplied).toBe("Best Settings");
      expect(at.outputModuleTemplateApplied).toBe("AE Bridge H264 High");
      expect(at.outputPath).toBe("C:/renders/shot_b/final.mp4");
      expect(at.postRenderAction).toBe("IMPORT_AND_REPLACE_USAGE");
      expect(env.rqItems[1].appliedTemplates).toEqual(["Best Settings"]);
      expect(env.rqItems[1].outputModules[0].appliedTemplates).toEqual(["AE Bridge H264 High"]);
      expect(env.rqItems[1].outputModules[0].postRenderAction).toBe(POST_RENDER_ACTION.IMPORT_AND_REPLACE_USAGE);
      expect(env.createdDirs).toContain("C:/renders/shot_b");
      expect(env.undoLog).toEqual([
        { op: "begin", name: "AE Bridge: ae_manage_render_queue" },
        { op: "end" },
        { op: "begin", name: "AE Bridge: ae_manage_render_queue" },
        { op: "end" }
      ]);
    });

    it("ae_manage_render_queue remove enforces JSX confirm guard and removes indices in descending order", () => {
      const env = createMockAEVm({
        items: [
          { compId: 1, compName: "First", status: RQ_STATUS.QUEUED },
          { compId: 2, compName: "Second", status: RQ_STATUS.QUEUED },
          { compId: 3, compName: "Third", status: RQ_STATUS.DONE }
        ]
      });

      // JSX guard blocks direct call without confirm: true
      expect(() =>
        env.handlers.ae_manage_render_queue({ action: "remove", itemIndices: [1, 3] })
      ).toThrow(/confirm=true/i);
      expect(env.rqItems).toHaveLength(3);

      // Out-of-range index fails atomically before removing anything
      expect(() =>
        env.handlers.ae_manage_render_queue({ action: "remove", itemIndices: [1, 99], confirm: true })
      ).toThrow(/out of range/i);
      expect(env.rqItems).toHaveLength(3);

      // Passing ascending [1, 3, 1] deduplicates and removes 3 first, then 1
      const res = env.handlers.ae_manage_render_queue({
        action: "remove",
        itemIndices: [1, 3, 1],
        confirm: true
      });
      expect(res.removedCount).toBe(2);
      expect(res.remainingItems).toBe(1);
      expect(env.removalOrder).toEqual([
        { compId: 3, compName: "Third" },
        { compId: 1, compName: "First" }
      ]);
      expect(env.rqItems.map((i) => i.comp.name)).toEqual(["Second"]);
      expect(env.undoLog).toEqual([
        { op: "begin", name: "AE Bridge: ae_manage_render_queue" },
        { op: "end" }
      ]);
    });

    it("ae_manage_render_queue clear enforces JSX confirm guard and supports doneOnly vs full clear", () => {
      const env = createMockAEVm({
        items: [
          { compId: 1, compName: "QueuedComp", status: RQ_STATUS.QUEUED },
          { compId: 2, compName: "DoneComp", status: RQ_STATUS.DONE },
          { compId: 3, compName: "UserStoppedComp", status: RQ_STATUS.USER_STOPPED },
          { compId: 4, compName: "UnqueuedComp", status: RQ_STATUS.UNQUEUED },
          { compId: 5, compName: "ErrStoppedComp", status: RQ_STATUS.ERR_STOPPED }
        ]
      });

      expect(() => env.handlers.ae_manage_render_queue({ action: "clear" })).toThrow(/confirm=true/i);

      const doneRes = env.handlers.ae_manage_render_queue({
        action: "clear",
        doneOnly: true,
        confirm: true
      });
      expect(doneRes.doneOnly).toBe(true);
      expect(doneRes.removedCount).toBe(3);
      expect(doneRes.remainingItems).toBe(2);
      expect(env.rqItems.map((i) => i.comp.name)).toEqual(["QueuedComp", "UnqueuedComp"]);

      const allRes = env.handlers.ae_manage_render_queue({
        action: "clear",
        doneOnly: false,
        confirm: true
      });
      expect(allRes.doneOnly).toBe(false);
      expect(allRes.removedCount).toBe(2);
      expect(allRes.remainingItems).toBe(0);
    });

    it("ae_manage_render_queue stop, pause, and queueInAME work without undo groups and check canQueueInAME", () => {
      const env = createMockAEVm({
        rendering: true,
        canQueueInAME: false,
        items: [{ compId: 1, compName: "Main", status: RQ_STATUS.RENDERING }]
      });

      // stop requires confirm in JSX too
      expect(() => env.handlers.ae_manage_render_queue({ action: "stop" })).toThrow(/confirm=true/i);

      const pauseRes = env.handlers.ae_manage_render_queue({ action: "pause", paused: true });
      expect(pauseRes).toEqual({ action: "pause", paused: true, rendering: true });

      const stopRes = env.handlers.ae_manage_render_queue({ action: "stop", confirm: true });
      expect(stopRes).toEqual({ action: "stop", wasRendering: true, rendering: false });

      // queueInAME throws clear error when canQueueInAME is false
      expect(() =>
        env.handlers.ae_manage_render_queue({ action: "queueInAME", renderImmediately: true })
      ).toThrow(/canQueueInAME is false/i);

      // Now enable canQueueInAME
      env.renderQueue.canQueueInAME = true;
      const ameRes = env.handlers.ae_manage_render_queue({ action: "queueInAME", renderImmediately: true });
      expect(ameRes).toEqual({
        action: "queueInAME",
        queued: true,
        renderImmediately: true,
        numItems: 1
      });

      expect(env.controlCalls).toEqual([
        { fn: "pauseRendering", arg: true },
        { fn: "stopRendering" },
        { fn: "queueInAME", arg: true }
      ]);
      // None of stop/pause/queueInAME should open undo groups
      expect(env.undoLog).toEqual([]);
    });

    it("ae_save_output_template saves template within undo group and balances endUndoGroup on error", () => {
      const env = createMockAEVm({
        items: [
          {
            compId: 42,
            compName: "Brand Reveal",
            status: RQ_STATUS.QUEUED,
            outputModules: [
              { name: "OM 1", templates: ["Lossless"] },
              { name: "OM 2", templates: ["Lossless"], throwOnSave: true }
            ]
          }
        ]
      });

      const res = env.handlers.ae_save_output_template({
        itemIndex: 1,
        outputModuleIndex: 1,
        templateName: "AE Bridge H264 Broadcast"
      });

      expect(res.saved).toBe(true);
      expect(res.templateName).toBe("AE Bridge H264 Broadcast");
      expect(res.compId).toBe(42);
      expect(res.compName).toBe("Brand Reveal");
      expect(res.templates).toContain("AE Bridge H264 Broadcast");
      expect(env.rqItems[0].outputModules[0].savedTemplates).toEqual(["AE Bridge H264 Broadcast"]);

      // Error on OM 2 still closes undo group cleanly
      expect(() =>
        env.handlers.ae_save_output_template({
          itemIndex: 1,
          outputModuleIndex: 2,
          templateName: "Will Fail"
        })
      ).toThrow(/Simulated saveAsTemplate failure/);

      expect(env.undoLog).toEqual([
        { op: "begin", name: "AE Bridge: ae_save_output_template" },
        { op: "end" },
        { op: "begin", name: "AE Bridge: ae_save_output_template" },
        { op: "end" }
      ]);

      // Out-of-range checks
      expect(() =>
        env.handlers.ae_save_output_template({ itemIndex: 9, templateName: "X" })
      ).toThrow(/out of range/i);
      expect(() =>
        env.handlers.ae_save_output_template({ itemIndex: 1, outputModuleIndex: 5, templateName: "X" })
      ).toThrow(/out of range/i);
    });
  });
});
