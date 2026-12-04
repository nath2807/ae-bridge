import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  buildToolAnnotations,
  createToolSurfaceFilter,
  resolveToolSurface
} from "../src/tools/toolsets.js";
import { registerCoreTools } from "../src/tools/core.js";
import { registerProjectTools } from "../src/tools/project.js";
import { isAllowedHttpOrigin, startHttpBridge } from "../src/hub/http.js";
import { setCallDispatcher } from "../src/bridge.js";
import { handleUninstall } from "../src/cli.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

describe("v2.0 Phase A — Security Hardening, Zero-Eval JSON, MCP Annotations & CLI Uninstall", () => {
  let tmpDir: string;
  const origHome = process.env.AE_BRIDGE_HOME;
  const origAllowRaw = process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-v2-phaseA-"));
    process.env.AE_BRIDGE_HOME = tmpDir;
  });

  afterEach(() => {
    setCallDispatcher(null);
    process.env.AE_BRIDGE_HOME = origHome;
    if (origAllowRaw === undefined) {
      delete process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS;
    } else {
      process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS = origAllowRaw;
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  describe("1. Zero-Eval ExtendScript JSON Parser (cep-panel/jsx/json.jsx)", () => {
    const jsonJsxPath = path.join(REPO_ROOT, "cep-panel/jsx/json.jsx");
    const jsonJsxSrc = fs.readFileSync(jsonJsxPath, "utf-8");

    function createParserSandbox() {
      const ctx: any = { $: { global: {} } };
      vm.createContext(ctx);
      vm.runInContext(jsonJsxSrc, ctx);
      return {
        aeParse: ctx.$.global.aeParse as (s: string) => any,
        aeStringify: ctx.$.global.aeStringify as (v: any) => string
      };
    }

    it("contains zero eval() or Function() invocations", () => {
      expect(jsonJsxSrc).not.toMatch(/\beval\s*\(/);
      expect(jsonJsxSrc).not.toMatch(/\bnew\s+Function\s*\(/);
    });

    it("round-trips nested JSON objects, arrays, numbers, escapes, unicode, booleans, and null", () => {
      const { aeParse, aeStringify } = createParserSandbox();
      const sample = {
        compName: "YASWANTH \"3D\"\nTitle",
        fps: 29.97,
        negative: -42.5e-2,
        scientific: 1.5e3,
        enabled: true,
        disabled: false,
        empty: null,
        unicode: "Hello \u0041\u2605",
        layers: [{ index: 1, pos: [960, 540, -120] }, []]
      };
      const serialized = aeStringify(sample);
      const parsed = aeParse(serialized);
      expect(JSON.parse(JSON.stringify(parsed))).toEqual(sample);
    });

    it("strictly rejects arbitrary JavaScript code injection payloads", () => {
      const { aeParse } = createParserSandbox();
      expect(() => aeParse("(function(){ return 42; })()")).toThrow(/JSON parse error/);
      expect(() => aeParse("alert(1)")).toThrow(/JSON parse error/);
      expect(() => aeParse("{ a: 1 }")).toThrow(/JSON parse error/);
      expect(() => aeParse("1 + 2")).toThrow(/JSON parse error/);
      expect(() => aeParse('{"a": 1} trailing')).toThrow(/JSON parse error/);
    });

    it("guards against prototype pollution keys", () => {
      const { aeParse } = createParserSandbox();
      const parsed = aeParse('{"__proto__": {"polluted": true}, "safe": 1}');
      expect(parsed.safe).toBe(1);
      expect(({} as any).polluted).toBeUndefined();
    });
  });

  describe("2. Safe CEP Panel Dispatch & Full Hot-Reload (cep-panel/main.js)", () => {
    const mainJs = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/main.js"), "utf-8");

    it("validates method names and escapes evalScript arguments with JSON.stringify", () => {
      expect(mainJs).toContain("/^[A-Za-z0-9_]+$/.test(method)");
      expect(mainJs).toContain("JSON.stringify(method)");
      expect(mainJs).toContain("Reloaded dispatcher.jsx");
    });
  });

  describe("3. Raw Script Blocking in ae_batch & HTTP Bridge Origin/Auth Hardening", () => {
    it("blocks executeScript inside ae_batch when AE_BRIDGE_ALLOW_RAW_SCRIPTS=false", async () => {
      process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS = "false";
      const dispatched: string[] = [];
      setCallDispatcher(async (method) => {
        dispatched.push(method);
        return { ok: true };
      });

      const server = new McpServer({ name: "test", version: "2.0.0" });
      registerCoreTools(server);
      const [cT, sT] = InMemoryTransport.createLinkedPair();
      await server.connect(sT);
      const client = new Client({ name: "test-client", version: "1.0.0" });
      await client.connect(cT);

      const res: any = await client.callTool({
        name: "ae_batch",
        arguments: {
          calls: [{ tool: "executeScript", args: { code: "app.version" } }]
        }
      });

      expect(res.isError).toBe(true);
      expect(res.content[0].text).toContain("AE_BRIDGE_ALLOW_RAW_SCRIPTS=false");
      expect(dispatched).toHaveLength(0);

      await client.close();
      await server.close();
    });

    it("enforces loopback-only HTTP Origin checks, blocks raw scripts on /call, and serves /jobs", async () => {
      expect(isAllowedHttpOrigin(undefined)).toBe(true);
      expect(isAllowedHttpOrigin("null")).toBe(true);
      expect(isAllowedHttpOrigin("file://")).toBe(true);
      expect(isAllowedHttpOrigin("http://127.0.0.1:8767")).toBe(true);
      expect(isAllowedHttpOrigin("http://localhost:3000")).toBe(true);
      expect(isAllowedHttpOrigin("https://evil.example.com")).toBe(false);

      process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS = "false";
      const token = "v2-test-token-1234567890abcdef";
      const port = 18891;
      const httpServer = await startHttpBridge(port, token);

      try {
        // 1. Cross-origin request from external site -> 403
        const evilRes = await fetch(`http://127.0.0.1:${port}/health`, {
          headers: {
            Authorization: `Bearer ${token}`,
            Origin: "https://attacker.example.com"
          }
        });
        expect(evilRes.status).toBe(403);

        // 2. Raw script via POST /call blocked -> 403
        const rawRes = await fetch(`http://127.0.0.1:${port}/call`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ method: "executeScript", params: { code: "1+1" } })
        });
        expect(rawRes.status).toBe(403);

        // 3. GET /jobs returns structured render & blender job arrays -> 200
        const jobsRes = await fetch(`http://127.0.0.1:${port}/jobs`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        expect(jobsRes.status).toBe(200);
        const jobsJson: any = await jobsRes.json();
        expect(jobsJson.ok).toBe(true);
        expect(Array.isArray(jobsJson.renderJobs)).toBe(true);
        expect(Array.isArray(jobsJson.blenderJobs)).toBe(true);
      } finally {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    });
  });

  describe("4. Official MCP ToolAnnotations Injection", () => {
    it("derives accurate readOnlyHint and destructiveHint from TOOL_METADATA", () => {
      const pingAnn = buildToolAnnotations("ae_ping");
      expect(pingAnn.readOnlyHint).toBe(true);
      expect(pingAnn.destructiveHint).toBe(false);
      expect(pingAnn.idempotentHint).toBe(true);

      const reduceAnn = buildToolAnnotations("ae_reduce_project");
      expect(reduceAnn.readOnlyHint).toBe(false);
      expect(reduceAnn.destructiveHint).toBe(true);
    });

    it("attaches official MCP ToolAnnotations via createToolSurfaceFilter onto registered tools", async () => {
      const server = new McpServer({ name: "ann-test", version: "2.0.0" });
      const surface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "core,project" });
      const filtered = createToolSurfaceFilter(server, surface);
      registerCoreTools(filtered);
      registerProjectTools(filtered);

      const [cT, sT] = InMemoryTransport.createLinkedPair();
      await server.connect(sT);
      const client = new Client({ name: "ann-client", version: "1.0.0" });
      await client.connect(cT);

      const listed = await client.listTools();
      const pingTool = listed.tools.find((t) => t.name === "ae_ping");
      const reduceTool = listed.tools.find((t) => t.name === "ae_reduce_project");

      expect(pingTool?.annotations?.readOnlyHint).toBe(true);
      expect(pingTool?.annotations?.destructiveHint).toBe(false);
      expect(reduceTool?.annotations?.readOnlyHint).toBe(false);
      expect(reduceTool?.annotations?.destructiveHint).toBe(true);

      await client.close();
      await server.close();
    });
  });

  describe("5. CLI Uninstall Command", () => {
    it("safely removes canonical and legacy extension links without touching target repo files", async () => {
      const fakeExtDir = path.join(tmpDir, "extensions");
      const fakeSource = path.join(tmpDir, "source-panel");
      fs.mkdirSync(fakeExtDir, { recursive: true });
      fs.mkdirSync(fakeSource, { recursive: true });
      fs.writeFileSync(path.join(fakeSource, "sentinel.txt"), "keep-me", "utf-8");

      const canonicalDir = path.join(fakeExtDir, "com.aebridge");
      const legacyDir = path.join(fakeExtDir, "ae-bridge");
      fs.mkdirSync(canonicalDir, { recursive: true });
      fs.mkdirSync(legacyDir, { recursive: true });

      const result = await handleUninstall({ extensionsDir: fakeExtDir, silent: true });
      expect(result.removedPaths).toHaveLength(2);
      expect(fs.existsSync(canonicalDir)).toBe(false);
      expect(fs.existsSync(legacyDir)).toBe(false);
      expect(fs.existsSync(path.join(fakeSource, "sentinel.txt"))).toBe(true);
    });
  });
});
