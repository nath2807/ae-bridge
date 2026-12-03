import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

const { mockCallAE } = vi.hoisted(() => ({
  mockCallAE: vi.fn()
}));

vi.mock("../src/bridge.js", () => ({
  callAE: mockCallAE
}));

import { registerProjectTools } from "../src/tools/project.js";
import { registerFootageTools } from "../src/tools/footage.js";
import { getToolMetadata } from "../src/tools/toolsets.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

async function createTestClient() {
  const server = new McpServer({ name: "phase2-project-test", version: "1.0.0" });
  registerProjectTools(server);
  registerFootageTools(server);

  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);

  const client = new Client({ name: "test-client", version: "1.0.0" }, { capabilities: {} });
  await client.connect(clientTransport);
  return { server, client };
}

function parseToolText(res: any): any {
  const text = (res.content as Array<{ type: string; text: string }>)[0]?.text ?? "";
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

describe("Phase 2 Project Domain Tools (MCP + Zod + Safety)", () => {
  let client: Client;
  let tmpRoot: string;
  let allowedDir: string;
  let outsideDir: string;
  let allowedClip: string;
  let allowedProxy: string;
  let outsideFile: string;
  const originalAllowedDirs = process.env.AE_BRIDGE_ALLOWED_DIRS;

  beforeEach(async () => {
    mockCallAE.mockReset();
    delete process.env.AE_BRIDGE_ALLOWED_DIRS;

    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-p2-project-"));
    allowedDir = path.join(tmpRoot, "allowed");
    outsideDir = path.join(tmpRoot, "outside");
    fs.mkdirSync(allowedDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });

    allowedClip = path.join(allowedDir, "shot_0001.png");
    allowedProxy = path.join(allowedDir, "shot_proxy.mov");
    outsideFile = path.join(outsideDir, "secret.mov");
    fs.writeFileSync(allowedClip, "ok", "utf-8");
    fs.writeFileSync(allowedProxy, "ok", "utf-8");
    fs.writeFileSync(outsideFile, "nope", "utf-8");

    const setup = await createTestClient();
    client = setup.client;
  });

  afterEach(async () => {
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

  describe("Toolset & Safety Metadata", () => {
    it("registers all new Project tools under toolset 'project' with crisp access & destructive flags", () => {
      expect(getToolMetadata("ae_cleanup_project")).toEqual({
        toolset: "project",
        readOnly: false,
        access: "mutating",
        destructive: true
      });
      expect(getToolMetadata("ae_get_project_color_settings")).toEqual({
        toolset: "project",
        readOnly: true,
        access: "readOnly",
        destructive: false
      });
      expect(getToolMetadata("ae_set_project_color_settings")).toEqual({
        toolset: "project",
        readOnly: false,
        access: "mutating",
        destructive: false
      });
      expect(getToolMetadata("ae_audit_missing_assets")).toEqual({
        toolset: "project",
        readOnly: true,
        access: "readOnly",
        destructive: false
      });
      expect(getToolMetadata("ae_manage_project_item")).toEqual({
        toolset: "project",
        readOnly: false,
        access: "mutating",
        destructive: false
      });
      expect(getToolMetadata("ae_set_proxy")).toEqual({
        toolset: "project",
        readOnly: false,
        access: "mutating",
        destructive: false
      });
      expect(getToolMetadata("ae_close_project")).toEqual({
        toolset: "project",
        readOnly: false,
        access: "mutating",
        destructive: true
      });
    });
  });

  describe("1. ae_cleanup_project", () => {
    it("allows non-destructive action='consolidate' without confirm", async () => {
      mockCallAE.mockResolvedValueOnce({
        action: "consolidate",
        removedCount: 0,
        consolidated: true,
        consolidatedCount: 3,
        itemsBefore: 10,
        itemsAfter: 7
      });

      const res = await client.callTool({
        name: "ae_cleanup_project",
        arguments: { action: "consolidate" }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_cleanup_project", { action: "consolidate" });
      expect(parseToolText(res)).toMatchObject({
        action: "consolidate",
        removedCount: 0,
        consolidated: true,
        consolidatedCount: 3
      });
    });

    it("blocks destructive actions 'removeUnused' and 'all' unless confirm=true", async () => {
      for (const action of ["removeUnused", "all"] as const) {
        const res = await client.callTool({
          name: "ae_cleanup_project",
          arguments: { action }
        });
        expect(res.isError).toBe(true);
        expect(String(parseToolText(res))).toMatch(/confirm=true/i);

        const resFalse = await client.callTool({
          name: "ae_cleanup_project",
          arguments: { action, confirm: false }
        });
        expect(resFalse.isError).toBe(true);
        expect(String(parseToolText(resFalse))).toMatch(/confirm=true/i);
      }
      expect(mockCallAE).not.toHaveBeenCalled();
    });

    it("dispatches 'removeUnused' and 'all' when confirm=true", async () => {
      mockCallAE.mockResolvedValueOnce({
        action: "all",
        removedCount: 4,
        consolidated: true,
        consolidatedCount: 2
      });

      const res = await client.callTool({
        name: "ae_cleanup_project",
        arguments: { action: "all", confirm: true }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_cleanup_project", { action: "all" });
      expect(parseToolText(res)).toMatchObject({
        action: "all",
        removedCount: 4,
        consolidated: true
      });
    });

    it("rejects invalid cleanup action via Zod schema", async () => {
      const res = await client.callTool({
        name: "ae_cleanup_project",
        arguments: { action: "nukeEverything" }
      });
      expect(res.isError).toBe(true);
      expect(mockCallAE).not.toHaveBeenCalled();
    });
  });

  describe("2. ae_get_project_color_settings & ae_set_project_color_settings", () => {
    it("reads project color depth, workingSpace, and colorProfiles", async () => {
      mockCallAE.mockResolvedValueOnce({
        bitsPerChannel: 16,
        workingSpace: "Rec.709 Gamma 2.4",
        colorProfiles: ["sRGB IEC61966-2.1", "Rec.709 Gamma 2.4"],
        profileCount: 2,
        totalProfiles: 2,
        listColorProfilesSupported: true,
        aeVersion: "24.5.0"
      });

      const res = await client.callTool({
        name: "ae_get_project_color_settings",
        arguments: { profileFilter: "Rec.709" }
      });

      expect(res.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_get_project_color_settings", {
        includeProfiles: true,
        profileFilter: "Rec.709"
      });
      expect(parseToolText(res).bitsPerChannel).toBe(16);
    });

    it("updates bitsPerChannel and workingSpace with strict Zod validation", async () => {
      mockCallAE.mockResolvedValueOnce({
        updated: true,
        bitsPerChannel: 32,
        workingSpace: "sRGB IEC61966-2.1"
      });

      const okRes = await client.callTool({
        name: "ae_set_project_color_settings",
        arguments: { bitsPerChannel: 32, workingSpace: "sRGB IEC61966-2.1" }
      });
      expect(okRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_set_project_color_settings", {
        bitsPerChannel: 32,
        workingSpace: "sRGB IEC61966-2.1"
      });

      // Invalid bitsPerChannel (e.g. 12) rejected by Zod
      const badBpc = await client.callTool({
        name: "ae_set_project_color_settings",
        arguments: { bitsPerChannel: 12 }
      });
      expect(badBpc.isError).toBe(true);

      // Empty update rejected before dispatch
      const emptyRes = await client.callTool({
        name: "ae_set_project_color_settings",
        arguments: {}
      });
      expect(emptyRes.isError).toBe(true);
      expect(String(parseToolText(emptyRes))).toMatch(/at least one color setting/i);
      expect(mockCallAE).toHaveBeenCalledTimes(1);
    });
  });

  describe("3. ae_audit_missing_assets", () => {
    it("returns structured missing footage and missing fonts on AE 24.0+", async () => {
      mockCallAE.mockResolvedValueOnce({
        aeVersion: "24.5.0",
        missingFootageCount: 1,
        missingFootage: [
          {
            id: 42,
            name: "offline.mov",
            missingFootagePath: "C:/media/offline.mov",
            usedIn: [{ compId: 1, compName: "MainComp" }]
          }
        ],
        fontsCheckSupported: true,
        reason: null,
        missingFontsCount: 1,
        missingFonts: [{ familyName: "BrandSans", styleName: "Bold", isSubstitute: true }],
        hasIssues: true
      });

      const res = await client.callTool({
        name: "ae_audit_missing_assets",
        arguments: {}
      });

      expect(res.isError).toBeFalsy();
      const payload = parseToolText(res);
      expect(payload.missingFootageCount).toBe(1);
      expect(payload.fontsCheckSupported).toBe(true);
      expect(payload.missingFontsCount).toBe(1);
    });

    it("surfaces clear unsupported version reason when fontsCheckSupported is false on AE < 24.0", async () => {
      mockCallAE.mockResolvedValueOnce({
        aeVersion: "23.6.0",
        missingFootageCount: 0,
        missingFootage: [],
        fontsCheckSupported: false,
        reason: null,
        missingFontsCount: 0,
        missingFonts: [],
        hasIssues: false
      });

      const res = await client.callTool({
        name: "ae_audit_missing_assets",
        arguments: {}
      });

      expect(res.isError).toBeFalsy();
      const payload = parseToolText(res);
      expect(payload.fontsCheckSupported).toBe(false);
      expect(payload.reason).toContain("23.6.0");
      expect(payload.reason).toContain("24.0");
    });
  });

  describe("4. ae_manage_project_item", () => {
    it("dispatches createFolder, move, rename, and setLabel cleanly", async () => {
      mockCallAE
        .mockResolvedValueOnce({ action: "createFolder", id: 10, name: "01_Comps", type: "folder", label: 5 })
        .mockResolvedValueOnce({ action: "move", id: 2, name: "Hero", parentFolderName: "01_Comps" })
        .mockResolvedValueOnce({ action: "rename", id: 2, previousName: "Hero", name: "Hero_v2" })
        .mockResolvedValueOnce({ action: "setLabel", id: 2, previousLabel: 1, label: 11 });

      const r1 = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "createFolder", name: "01_Comps", label: 5 }
      });
      expect(r1.isError).toBeFalsy();

      const r2 = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "move", itemId: 2, parentFolderName: "01_Comps" }
      });
      expect(r2.isError).toBeFalsy();

      const r3 = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "rename", itemId: 2, name: "Hero_v2" }
      });
      expect(r3.isError).toBeFalsy();

      const r4 = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "setLabel", itemId: 2, label: 11 }
      });
      expect(r4.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledTimes(4);
    });

    it("rejects out-of-range label and missing required per-action parameters", async () => {
      const badLabelHigh = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "setLabel", itemId: 2, label: 17 }
      });
      expect(badLabelHigh.isError).toBe(true);

      const badLabelNeg = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "setLabel", itemId: 2, label: -1 }
      });
      expect(badLabelNeg.isError).toBe(true);

      const missingName = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "createFolder" }
      });
      expect(missingName.isError).toBe(true);

      const missingDest = await client.callTool({
        name: "ae_manage_project_item",
        arguments: { action: "move", itemId: 2 }
      });
      expect(missingDest.isError).toBe(true);

      expect(mockCallAE).not.toHaveBeenCalled();
    });
  });

  describe("5. ae_set_proxy", () => {
    it("enforces AE_BRIDGE_ALLOWED_DIRS on proxyPath when setting a proxy", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      // Denied outside directory
      const deniedRes = await client.callTool({
        name: "ae_set_proxy",
        arguments: { action: "set", itemId: 5, proxyPath: outsideFile }
      });
      expect(deniedRes.isError).toBe(true);
      expect(String(parseToolText(deniedRes))).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // Denied traversal escape
      const traversalRes = await client.callTool({
        name: "ae_set_proxy",
        arguments: {
          action: "set",
          itemId: 5,
          proxyPath: path.join(allowedDir, "..", "outside", "secret.mov")
        }
      });
      expect(traversalRes.isError).toBe(true);
      expect(String(parseToolText(traversalRes))).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockCallAE).not.toHaveBeenCalled();

      // Permitted inside allowedDir
      mockCallAE.mockResolvedValueOnce({
        action: "set",
        id: 5,
        name: "MainShot",
        hasProxy: true,
        useProxy: true,
        sequence: true,
        forceAlphabetical: true,
        proxyFile: fs.realpathSync(allowedClip).replace(/\\/g, "/")
      });

      const okRes = await client.callTool({
        name: "ae_set_proxy",
        arguments: {
          action: "set",
          itemId: 5,
          proxyPath: allowedClip,
          sequence: true,
          forceAlphabetical: true
        }
      });
      expect(okRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_set_proxy", {
        action: "set",
        itemId: 5,
        proxyPath: fs.realpathSync(allowedClip).replace(/\\/g, "/"),
        sequence: true,
        forceAlphabetical: true
      });
    });

    it("supports toggle and clear actions and validates required parameters", async () => {
      const missingToggleFlag = await client.callTool({
        name: "ae_set_proxy",
        arguments: { action: "toggle", itemId: 5 }
      });
      expect(missingToggleFlag.isError).toBe(true);

      const missingRef = await client.callTool({
        name: "ae_set_proxy",
        arguments: { action: "clear" }
      });
      expect(missingRef.isError).toBe(true);
      expect(mockCallAE).not.toHaveBeenCalled();

      mockCallAE
        .mockResolvedValueOnce({ action: "toggle", id: 5, hasProxy: true, useProxy: false })
        .mockResolvedValueOnce({ action: "clear", id: 5, hasProxy: false, useProxy: false });

      const toggleRes = await client.callTool({
        name: "ae_set_proxy",
        arguments: { action: "toggle", itemId: 5, useProxy: false }
      });
      expect(toggleRes.isError).toBeFalsy();

      const clearRes = await client.callTool({
        name: "ae_set_proxy",
        arguments: { action: "clear", itemName: "MainShot" }
      });
      expect(clearRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledTimes(2);
    });
  });

  describe("6. ae_close_project", () => {
    it("requires confirm=true when saveMode='dontSave'", async () => {
      const blocked = await client.callTool({
        name: "ae_close_project",
        arguments: { saveMode: "dontSave" }
      });
      expect(blocked.isError).toBe(true);
      expect(String(parseToolText(blocked))).toMatch(/confirm=true/i);
      expect(mockCallAE).not.toHaveBeenCalled();

      mockCallAE.mockResolvedValueOnce({
        closed: true,
        saveMode: "dontSave",
        previousProject: { name: "Demo.aep", path: "C:/Demo.aep", wasDirty: true }
      });

      const okRes = await client.callTool({
        name: "ae_close_project",
        arguments: { saveMode: "dontSave", confirm: true }
      });
      expect(okRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_close_project", { saveMode: "dontSave" });
    });

    it("allows saveMode='save' without confirm and validates optional savePath against AE_BRIDGE_ALLOWED_DIRS", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      const blockedPath = await client.callTool({
        name: "ae_close_project",
        arguments: { saveMode: "save", savePath: path.join(outsideDir, "out.aep") }
      });
      expect(blockedPath.isError).toBe(true);
      expect(String(parseToolText(blockedPath))).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockCallAE).not.toHaveBeenCalled();

      mockCallAE.mockResolvedValueOnce({ closed: true, saveMode: "save" });
      const validSavePath = path.join(allowedDir, "final.aep");
      const okRes = await client.callTool({
        name: "ae_close_project",
        arguments: { saveMode: "save", savePath: validSavePath }
      });
      expect(okRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_close_project", {
        saveMode: "save",
        savePath: path.join(fs.realpathSync(allowedDir), "final.aep").replace(/\\/g, "/")
      });
    });
  });

  describe("7. ae_replace_footage (backwards-compatible extension)", () => {
    it("preserves backwards-compatible calls (itemId + newPath) and passes sequence/forceAlphabetical", async () => {
      mockCallAE.mockResolvedValueOnce({
        id: 7,
        name: "ClipA",
        file: fs.realpathSync(allowedClip).replace(/\\/g, "/"),
        sequence: false,
        forceAlphabetical: false
      });

      const compatRes = await client.callTool({
        name: "ae_replace_footage",
        arguments: { itemId: 7, newPath: allowedClip }
      });
      expect(compatRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenCalledWith("ae_replace_footage", {
        itemId: 7,
        newPath: fs.realpathSync(allowedClip).replace(/\\/g, "/"),
        sequence: false,
        forceAlphabetical: false
      });

      mockCallAE.mockResolvedValueOnce({
        id: 7,
        name: "ClipA",
        file: fs.realpathSync(allowedClip).replace(/\\/g, "/"),
        sequence: true,
        forceAlphabetical: true
      });

      const seqRes = await client.callTool({
        name: "ae_replace_footage",
        arguments: { itemId: 7, newPath: allowedClip, sequence: true, forceAlphabetical: true }
      });
      expect(seqRes.isError).toBeFalsy();
      expect(mockCallAE).toHaveBeenLastCalledWith("ae_replace_footage", {
        itemId: 7,
        newPath: fs.realpathSync(allowedClip).replace(/\\/g, "/"),
        sequence: true,
        forceAlphabetical: true
      });
    });

    it("enforces AE_BRIDGE_ALLOWED_DIRS on newPath when configured", async () => {
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowedDir;

      const blocked = await client.callTool({
        name: "ae_replace_footage",
        arguments: { itemId: 7, newPath: outsideFile }
      });
      expect(blocked.isError).toBe(true);
      expect(String(parseToolText(blocked))).toMatch(/outside AE_BRIDGE_ALLOWED_DIRS/i);
      expect(mockCallAE).not.toHaveBeenCalled();
    });
  });
});

describe("Phase 2 Project & Footage ExtendScript Handlers (VM Simulation)", () => {
  function loadJsxHarness(options?: {
    aeVersion?: string;
    hasFontsApi?: boolean;
    missingFonts?: any[];
    existingFiles?: string[];
  }) {
    const undoEvents: string[] = [];
    const existingSet = new Set(
      (options?.existingFiles ?? []).map((p) => p.replace(/\\/g, "/"))
    );

    class MockFile {
      fsName: string;
      name: string;
      exists: boolean;
      parent: { exists: boolean; create: () => void };
      constructor(p: string) {
        const clean = String(p).replace(/\\/g, "/");
        this.fsName = clean;
        this.name = clean.split("/").pop() || clean;
        this.exists = existingSet.has(clean);
        this.parent = { exists: true, create: () => {} };
      }
    }

    class MockFileSource {
      file: MockFile | null;
      missingFootagePath: string | null;
      constructor(filePath: string | null, missingPath: string | null = null) {
        this.file = filePath ? new MockFile(filePath) : null;
        this.missingFootagePath = missingPath;
      }
    }

    class MockSolidSource {}

    class MockItem {
      id: number;
      name: string;
      label = 0;
      parentFolder: any = null;
      typeName = "Item";
      constructor(id: number, name: string) {
        this.id = id;
        this.name = name;
      }
    }

    class MockFolderItem extends MockItem {
      typeName = "Folder";
    }

    class MockAVItem extends MockItem {
      width = 1920;
      height = 1080;
      duration = 10;
      frameRate = 30;
      footageMissing = false;
      usedIn: any[] = [];
      proxySource: any = null;
      useProxy = false;
      setProxyCalls: Array<{ file: string; sequence: boolean; forceAlphabetical?: boolean }> = [];
      clearedProxy = false;

      setProxy(file: MockFile) {
        this.setProxyCalls.push({ file: file.fsName, sequence: false });
        this.proxySource = { file };
        this.useProxy = true;
      }

      setProxyWithSequence(file: MockFile, forceAlphabetical: boolean) {
        this.setProxyCalls.push({ file: file.fsName, sequence: true, forceAlphabetical });
        this.proxySource = { file };
        this.useProxy = true;
      }

      setProxyToNone() {
        this.clearedProxy = true;
        this.proxySource = null;
        this.useProxy = false;
      }
    }

    class MockCompItem extends MockAVItem {
      typeName = "Composition";
      numLayers = 0;
    }

    class MockFootageItem extends MockAVItem {
      typeName = "Footage";
      mainSource: any;
      file: MockFile | null;
      replaceCalls: Array<{ file: string; sequence: boolean; forceAlphabetical?: boolean }> = [];

      constructor(id: number, name: string, filePath: string | null, missing = false) {
        super(id, name);
        this.footageMissing = missing;
        this.file = filePath ? new MockFile(filePath) : null;
        this.mainSource = new MockFileSource(filePath, missing ? filePath : null);
      }

      replace(file: MockFile) {
        this.replaceCalls.push({ file: file.fsName, sequence: false });
        this.file = file;
        this.mainSource = new MockFileSource(file.fsName, null);
      }

      replaceWithSequence(file: MockFile, forceAlphabetical: boolean) {
        this.replaceCalls.push({ file: file.fsName, sequence: true, forceAlphabetical });
        this.file = file;
        this.mainSource = new MockFileSource(file.fsName, null);
      }
    }

    const rootFolder = new MockFolderItem(0, "Root");
    const itemsArr: any[] = [];
    let nextId = 100;

    const projectItems: any = {
      addFolder(name: string) {
        const f = new MockFolderItem(nextId++, name);
        f.parentFolder = rootFolder;
        addProjectItem(f);
        return f;
      }
    };

    function addProjectItem(item: any) {
      itemsArr.push(item);
      projectItems[itemsArr.length] = item;
      project.numItems = itemsArr.length;
    }

    const closeCalls: number[] = [];
    const saveCalls: string[] = [];

    const project: any = {
      file: new MockFile("C:/Projects/Test.aep"),
      dirty: true,
      numItems: 0,
      rootFolder,
      items: projectItems,
      bitsPerChannel: 8,
      workingSpace: "sRGB IEC61966-2.1",
      workingGamma: 2.2,
      linearizeWorkingSpace: false,
      linearBlending: false,
      compensateForSceneReferredProfiles: true,
      listColorProfiles() {
        return ["sRGB IEC61966-2.1", "Rec.709 Gamma 2.4", "Adobe RGB (1998)"];
      },
      removeUnusedFootage() {
        return 3;
      },
      consolidateFootage() {
        return 2;
      },
      save(f?: MockFile) {
        if (f) {
          this.file = f;
          saveCalls.push(f.fsName);
        } else {
          saveCalls.push(this.file?.fsName ?? "");
        }
        this.dirty = false;
      },
      close(opt: number) {
        closeCalls.push(opt);
        return true;
      }
    };

    const comp1 = new MockCompItem(1, "MainComp");
    comp1.parentFolder = rootFolder;
    addProjectItem(comp1);

    const okFootage = new MockFootageItem(2, "Hero.mp4", "C:/Media/Hero.mp4", false);
    okFootage.parentFolder = rootFolder;
    addProjectItem(okFootage);

    const missingFootage = new MockFootageItem(3, "Offline.mov", "C:/Media/Offline.mov", true);
    missingFootage.parentFolder = rootFolder;
    missingFootage.usedIn = [comp1];
    addProjectItem(missingFootage);

    const appObj: any = {
      version: options?.aeVersion ?? "24.5.0x52",
      project,
      beginUndoGroup(label: string) {
        undoEvents.push(`begin:${label}`);
      },
      endUndoGroup() {
        undoEvents.push("end");
      }
    };

    if (options?.hasFontsApi !== false) {
      appObj.fonts = {
        missingOrSubstitutedFonts: options?.missingFonts ?? [
          {
            familyName: "Inter",
            styleName: "Bold",
            postScriptName: "Inter-Bold",
            fullName: "Inter Bold",
            isSubstitute: true,
            location: "",
            technology: "OPENTYPE"
          }
        ]
      };
    }

    const sandbox: any = {
      app: appObj,
      $: { global: { aeBridge: { handlers: {} } } },
      File: MockFile,
      FileSource: MockFileSource,
      SolidSource: MockSolidSource,
      Item: MockItem,
      FolderItem: MockFolderItem,
      AVItem: MockAVItem,
      CompItem: MockCompItem,
      FootageItem: MockFootageItem,
      CloseOptions: {
        DO_NOT_SAVE_CHANGES: 1,
        PROMPT_TO_SAVE_CHANGES: 2,
        SAVE_CHANGES: 3
      }
    };

    const ctx = vm.createContext(sandbox);
    const helpersSrc = fs.readFileSync(
      path.join(REPO_ROOT, "cep-panel", "jsx", "lib", "helpers.jsx"),
      "utf-8"
    );
    const projectSrc = fs.readFileSync(
      path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "project.jsx"),
      "utf-8"
    );
    const footageSrc = fs.readFileSync(
      path.join(REPO_ROOT, "cep-panel", "jsx", "tools", "footage.jsx"),
      "utf-8"
    );

    vm.runInContext(helpersSrc, ctx);
    vm.runInContext(projectSrc, ctx);
    vm.runInContext(footageSrc, ctx);

    // Expose globals written to $.global directly on context (matching ExtendScript)
    for (const key of Object.keys(sandbox.$.global)) {
      if (!(key in sandbox)) {
        sandbox[key] = sandbox.$.global[key];
      }
    }

    return {
      handlers: sandbox.$.global.aeBridge.handlers,
      project,
      undoEvents,
      closeCalls,
      saveCalls,
      okFootage,
      missingFootage,
      comp1
    };
  }

  it("executes ae_cleanup_project with undo groups and returns { removedCount, consolidated, action }", () => {
    const { handlers, undoEvents } = loadJsxHarness();
    const res = handlers.ae_cleanup_project({ action: "all" });

    expect(res.action).toBe("all");
    expect(res.removedCount).toBe(3);
    expect(res.consolidated).toBe(true);
    expect(res.consolidatedCount).toBe(2);
    expect(undoEvents).toEqual(["begin:AE Bridge: ae_cleanup_project", "end"]);
  });

  it("reads and updates project color settings with profile validation and undo groups", () => {
    const { handlers, project, undoEvents } = loadJsxHarness();

    const initial = handlers.ae_get_project_color_settings({ profileFilter: "Rec.709" });
    expect(initial.bitsPerChannel).toBe(8);
    expect(initial.colorProfiles).toEqual(["Rec.709 Gamma 2.4"]);
    expect(initial.totalProfiles).toBe(3);
    expect(undoEvents).toEqual([]); // read-only: no undo group

    const updated = handlers.ae_set_project_color_settings({
      bitsPerChannel: 16,
      workingSpace: "Rec.709 Gamma 2.4",
      linearizeWorkingSpace: true
    });
    expect(updated.bitsPerChannel).toBe(16);
    expect(updated.workingSpace).toBe("Rec.709 Gamma 2.4");
    expect(project.linearizeWorkingSpace).toBe(true);
    expect(undoEvents).toEqual(["begin:AE Bridge: ae_set_project_color_settings", "end"]);

    // Invalid profile rejects cleanly and still closes undo group via finally
    expect(() =>
      handlers.ae_set_project_color_settings({ workingSpace: "NonExistent Profile" })
    ).toThrow(/Unknown workingSpace color profile/i);
    expect(undoEvents[undoEvents.length - 1]).toBe("end");
  });

  it("audits missing footage & fonts on AE 24.5+ and degrades cleanly on AE < 24.0", () => {
    const ae24 = loadJsxHarness({ aeVersion: "24.5.0x52", hasFontsApi: true });
    const res24 = ae24.handlers.ae_audit_missing_assets({});
    expect(res24.missingFootageCount).toBe(1);
    expect(res24.missingFootage[0].missingFootagePath).toBe("C:/Media/Offline.mov");
    expect(res24.missingFootage[0].usedIn).toEqual([{ compId: 1, compName: "MainComp" }]);
    expect(res24.fontsCheckSupported).toBe(true);
    expect(res24.reason).toBeNull();
    expect(res24.missingFontsCount).toBe(1);
    expect(res24.missingFonts[0].postScriptName).toBe("Inter-Bold");

    const ae23 = loadJsxHarness({ aeVersion: "23.6.0x62", hasFontsApi: false });
    const res23 = ae23.handlers.ae_audit_missing_assets({});
    expect(res23.missingFootageCount).toBe(1);
    expect(res23.fontsCheckSupported).toBe(false);
    expect(res23.reason).toContain("unsupported in AE 23.6.0x62");
    expect(res23.missingFonts).toEqual([]);
  });

  it("manages folders, moves, renames, labels, and prevents circular folder moves", () => {
    const { handlers, project, okFootage, undoEvents } = loadJsxHarness();

    const itemsBeforeInvalid = project.numItems;
    // Invalid parent folder or invalid label must fail BEFORE creating any folder
    expect(() =>
      handlers.ae_manage_project_item({
        action: "createFolder",
        name: "OrphanCandidate",
        parentFolderName: "DoesNotExist",
        createParentIfMissing: false
      })
    ).toThrow(/not found/i);
    expect(project.numItems).toBe(itemsBeforeInvalid);

    expect(() =>
      handlers.ae_manage_project_item({
        action: "createFolder",
        name: "SameNameParent",
        parentFolderName: "SameNameParent",
        createParentIfMissing: false
      })
    ).toThrow(/not found/i);
    expect(project.numItems).toBe(itemsBeforeInvalid);

    expect(() =>
      handlers.ae_manage_project_item({
        action: "createFolder",
        name: "BadLabelFolder",
        label: 99
      })
    ).toThrow(/between 0 and 16/i);
    expect(project.numItems).toBe(itemsBeforeInvalid);

    const folderRes = handlers.ae_manage_project_item({
      action: "createFolder",
      name: "FootageBin",
      label: 9
    });
    expect(folderRes.type).toBe("folder");
    expect(folderRes.label).toBe(9);

    const subFolder = handlers.ae_manage_project_item({
      action: "createFolder",
      name: "SubBin",
      parentFolderId: folderRes.id
    });
    expect(subFolder.parentFolderId).toBe(folderRes.id);

    // Circular move blocked
    expect(() =>
      handlers.ae_manage_project_item({
        action: "move",
        itemId: folderRes.id,
        parentFolderId: subFolder.id
      })
    ).toThrow(/into itself or one of its own subfolders/i);

    const moveRes = handlers.ae_manage_project_item({
      action: "move",
      itemId: okFootage.id,
      parentFolderId: folderRes.id
    });
    expect(moveRes.parentFolderName).toBe("FootageBin");

    const renameRes = handlers.ae_manage_project_item({
      action: "rename",
      itemId: okFootage.id,
      name: "Hero_Master.mp4"
    });
    expect(renameRes.previousName).toBe("Hero.mp4");
    expect(renameRes.name).toBe("Hero_Master.mp4");

    const labelRes = handlers.ae_manage_project_item({
      action: "setLabel",
      itemId: okFootage.id,
      label: 14
    });
    expect(labelRes.label).toBe(14);
    expect(undoEvents.filter((e) => e.startsWith("begin:AE Bridge: ae_manage_project_item")).length).toBe(9);
    expect(undoEvents.filter((e) => e === "end").length).toBe(9);
  });

  it("attaches, toggles, and clears proxies + replaces footage with single file or sequence", () => {
    const { handlers, okFootage, undoEvents } = loadJsxHarness({
      existingFiles: ["C:/Media/proxy_0001.png", "C:/Media/new_0001.exr"]
    });

    const setSeqProxy = handlers.ae_set_proxy({
      action: "set",
      itemId: okFootage.id,
      proxyPath: "C:/Media/proxy_0001.png",
      sequence: true,
      forceAlphabetical: true
    });
    expect(setSeqProxy.hasProxy).toBe(true);
    expect(setSeqProxy.useProxy).toBe(true);
    expect(okFootage.setProxyCalls).toEqual([
      { file: "C:/Media/proxy_0001.png", sequence: true, forceAlphabetical: true }
    ]);

    const toggled = handlers.ae_set_proxy({
      action: "toggle",
      itemId: okFootage.id,
      useProxy: false
    });
    expect(toggled.useProxy).toBe(false);

    const cleared = handlers.ae_set_proxy({
      action: "clear",
      itemId: okFootage.id
    });
    expect(cleared.hasProxy).toBe(false);
    expect(okFootage.clearedProxy).toBe(true);

    // Replace with image sequence
    const replaced = handlers.ae_replace_footage({
      itemId: okFootage.id,
      newPath: "C:/Media/new_0001.exr",
      sequence: true,
      forceAlphabetical: true
    });
    expect(replaced.sequence).toBe(true);
    expect(replaced.forceAlphabetical).toBe(true);
    expect(okFootage.replaceCalls).toEqual([
      { file: "C:/Media/new_0001.exr", sequence: true, forceAlphabetical: true }
    ]);
    expect(undoEvents).toContain("begin:AE Bridge: ae_set_proxy");
    expect(undoEvents).toContain("begin:AE Bridge: ae_replace_footage");
  });

  it("closes project with CloseOptions without failing undo groups", () => {
    const { handlers, closeCalls, undoEvents } = loadJsxHarness();

    const closed = handlers.ae_close_project({ saveMode: "dontSave" });
    expect(closed.closed).toBe(true);
    expect(closed.saveMode).toBe("dontSave");
    expect(closeCalls).toEqual([1]); // CloseOptions.DO_NOT_SAVE_CHANGES
    expect(undoEvents).toEqual([]); // close() intentionally skips undo group
  });
});
