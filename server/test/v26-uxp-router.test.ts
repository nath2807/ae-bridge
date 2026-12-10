/**
 * Track C (v2.6.0) — UXP Dual-Host, Shared Protocol v2 Client, 6-Digit Pairing & Multi-Client Host Router Tests.
 * 100% offline / hermetic (uses loopback WebSocket & HTTP test servers on ephemeral ports, zero live AE calls).
 */

import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  callAE,
  getBridgeStatus,
  getOrCreateAuthToken,
  listConnectedHosts,
  setCallDispatcher,
  startBridge,
  stopBridge
} from "../src/bridge.js";
import { startHttpBridge } from "../src/hub/http.js";
import {
  createPairingChallenge,
  exchangePairingCode,
  listPairedHosts,
  resetPairingStateForTests,
  revokePairedHost,
  verifyAnyBridgeToken
} from "../src/safety/pairing.js";
import {
  checkRenderConsent,
  clearPendingApprovalsForTests,
  getPendingApproval
} from "../src/safety/renderConsent.js";
import { installUxpHost } from "../src/cli.js";
import { VERSION } from "../src/utils/paths.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { registerCoreTools } from "../src/tools/core.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

const TEST_WS_PORT = 19885;
const TEST_HTTP_PORT = 19887;

function waitForMessage(ws: WebSocket, predicate: (msg: any) => boolean, timeoutMs = 4000): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off("message", handler);
      reject(new Error("Timed out waiting for WebSocket message"));
    }, timeoutMs);
    function handler(raw: WebSocket.RawData) {
      try {
        const parsed = JSON.parse(raw.toString());
        if (predicate(parsed)) {
          clearTimeout(timer);
          ws.off("message", handler);
          resolve(parsed);
        }
      } catch {}
    }
    ws.on("message", handler);
  });
}

function httpRequest(
  port: number,
  method: string,
  urlPath: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : "";
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        path: urlPath,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(data ? { "Content-Length": Buffer.byteLength(data) } : {}),
          ...headers
        }
      },
      (res) => {
        let out = "";
        res.on("data", (c) => (out += c.toString()));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode || 0, body: JSON.parse(out || "{}") });
          } catch {
            resolve({ status: res.statusCode || 0, body: out });
          }
        });
      }
    );
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

describe("Track C (v2.6.0) — UXP Dual-Host, Shared Protocol v2, Pairing & Multi-Client Router", () => {
  let tmpHome: string;
  const origHome = process.env.AE_BRIDGE_HOME;
  const origPref = process.env.AE_BRIDGE_HOST_PREFERENCE;
  const origConsent = process.env.AE_BRIDGE_RENDER_CONSENT;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ae-v26-test-"));
    process.env.AE_BRIDGE_HOME = tmpHome;
    delete process.env.AE_BRIDGE_HOST_PREFERENCE;
    process.env.AE_BRIDGE_RENDER_CONSENT = "required";
    setCallDispatcher(null);
    resetPairingStateForTests();
    clearPendingApprovalsForTests();
  });

  afterEach(async () => {
    await stopBridge();
    setCallDispatcher(null);
    resetPairingStateForTests();
    clearPendingApprovalsForTests();
    if (origHome !== undefined) process.env.AE_BRIDGE_HOME = origHome;
    else delete process.env.AE_BRIDGE_HOME;
    if (origPref !== undefined) process.env.AE_BRIDGE_HOST_PREFERENCE = origPref;
    else delete process.env.AE_BRIDGE_HOST_PREFERENCE;
    if (origConsent !== undefined) process.env.AE_BRIDGE_RENDER_CONSENT = origConsent;
    else delete process.env.AE_BRIDGE_RENDER_CONSENT;
    try {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    } catch {}
  });

  it("keeps shared/protocolClient.js byte-identical across CEP and UXP panels and validates methods", () => {
    const sharedBuf = fs.readFileSync(path.join(REPO_ROOT, "shared/protocolClient.js"));
    const cepBuf = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/lib/protocolClient.js"));
    const uxpBuf = fs.readFileSync(path.join(REPO_ROOT, "uxp-plugin/src/protocolClient.js"));

    expect(cepBuf.equals(sharedBuf)).toBe(true);
    expect(uxpBuf.equals(sharedBuf)).toBe(true);

    // Load inside VM sandbox as UMD browser script
    const sandbox: any = { window: {}, globalThis: {} };
    vm.runInNewContext(sharedBuf.toString("utf-8"), sandbox);
    const proto = sandbox.globalThis.AeBridgeProtocol;
    expect(proto.PROTOCOL_VERSION).toBe(2);
    expect(proto.isValidMethodName("ae_design_title")).toBe(true);
    expect(proto.isValidMethodName("bad;rm -rf")).toBe(false);

    const authMsg = proto.buildAuthMessage({
      token: "abc",
      engine: "UXP",
      panelVersion: "2.6.0",
      capabilities: ["renderApproval"],
      supportedMethods: ["ping"]
    });
    expect(authMsg).toMatchObject({
      type: "auth",
      protocolVersion: 2,
      engine: "UXP",
      supportedMethods: ["ping"]
    });
  });

  it("enforces 6-digit pairing expiry (2-min TTL), 3-attempt lockout, replay prevention, and token verification", () => {
    const master = getOrCreateAuthToken();

    // 1. Valid exchange + replay prevention
    const c1 = createPairingChallenge({ engine: "UXP", ttlMs: 120_000, now: 10_000 });
    expect(c1.code).toMatch(/^\d{6}$/);
    const okRes = exchangePairingCode(c1.code, { engine: "UXP", hostLabel: "Beta UXP", now: 20_000 });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.sessionToken.startsWith("uxp_tok_")).toBe(true);
      expect(verifyAnyBridgeToken(okRes.sessionToken, master).valid).toBe(true);
      expect(verifyAnyBridgeToken(okRes.sessionToken, master).kind).toBe("paired");
      expect(listPairedHosts().length).toBe(1);

      // Replay must be rejected
      const replay = exchangePairingCode(c1.code, { now: 25_000 });
      expect(replay.ok).toBe(false);
      if (!replay.ok) expect(replay.errorCode).toBe("PAIRING_USED");

      // Revocation works
      expect(revokePairedHost(okRes.tokenId)).toBe(true);
      expect(verifyAnyBridgeToken(okRes.sessionToken, master).valid).toBe(false);
    }

    // 2. Expiry after 2 minutes
    const c2 = createPairingChallenge({ engine: "UXP", ttlMs: 120_000, now: 100_000 });
    const expired = exchangePairingCode(c2.code, { now: 221_000 });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.errorCode).toBe("PAIRING_EXPIRED");

    // 3. 3-attempt lockout
    const c3 = createPairingChallenge({ engine: "UXP", ttlMs: 120_000, maxAttempts: 3, now: 300_000 });
    const wrong = c3.code === "000000" ? "999999" : "000000";
    const a1 = exchangePairingCode(wrong, { now: 301_000 });
    const a2 = exchangePairingCode(wrong, { now: 302_000 });
    const a3 = exchangePairingCode(wrong, { now: 303_000 });
    expect(a1.ok).toBe(false);
    expect(a2.ok).toBe(false);
    expect(a3.ok).toBe(false);
    if (!a3.ok) expect(a3.errorCode).toBe("PAIRING_LOCKED");

    // Even the correct code is now rejected because challenge is locked
    const afterLock = exchangePairingCode(c3.code, { now: 304_000 });
    expect(afterLock.ok).toBe(false);
    if (!afterLock.ok) expect(afterLock.errorCode).toBe("PAIRING_LOCKED");
  });

  it("supports HTTP POST /pair and authenticates paired session tokens on HTTP /status", async () => {
    const master = getOrCreateAuthToken();
    const server = await startHttpBridge(TEST_HTTP_PORT, master);
    try {
      const challenge = createPairingChallenge({ engine: "UXP" });
      const pairRes = await httpRequest(TEST_HTTP_PORT, "POST", "/pair", {
        code: challenge.code,
        engine: "UXP",
        hostLabel: "HTTP UXP Test"
      });
      expect(pairRes.status).toBe(200);
      expect(pairRes.body.ok).toBe(true);
      const token = pairRes.body.sessionToken;
      expect(typeof token).toBe("string");

      const statusRes = await httpRequest(TEST_HTTP_PORT, "GET", "/status", undefined, {
        Authorization: `Bearer ${token}`
      });
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.serverVersion).toBe(VERSION);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("connects CEP and UXP concurrently, routes by AE_BRIDGE_HOST_PREFERENCE, shares render approvals, and runs ae_host_selftest", async () => {
    const master = getOrCreateAuthToken();
    await startBridge(TEST_WS_PORT);

    const cepCalls: string[] = [];
    const uxpCalls: string[] = [];
    const cepEvents: any[] = [];
    const uxpEvents: any[] = [];

    // 1. Connect CEP panel with master token & full '*' method support
    const cepWs = new WebSocket(`ws://127.0.0.1:${TEST_WS_PORT}`);
    await new Promise<void>((resolve) => cepWs.once("open", () => resolve()));
    cepWs.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type) cepEvents.push(msg);
      if (msg.id && msg.method) {
        cepCalls.push(msg.method);
        cepWs.send(
          JSON.stringify({
            id: msg.id,
            ok: true,
            result: { handledBy: "CEP", method: msg.method, aeVersion: "27.0.0" }
          })
        );
      }
    });
    cepWs.send(
      JSON.stringify({
        type: "auth",
        token: master,
        protocolVersion: 2,
        panelVersion: "2.6.0",
        engine: "CEP",
        capabilities: ["renderApproval", "controlRoom"],
        supportedMethods: ["*"]
      })
    );
    await waitForMessage(cepWs, (m) => m.type === "auth_ok");

    // 2. Generate 6-digit pairing code and confirm CEP panel received pairing_code_event
    const challenge = createPairingChallenge({ engine: "UXP" });
    await new Promise((r) => setTimeout(r, 30));
    expect(cepEvents.some((e) => e.type === "pairing_code_event" && e.code === challenge.code)).toBe(true);

    // 3. Connect UXP panel concurrently via WebSocket `pair_request` with L0-L1 subset
    const uxpWs = new WebSocket(`ws://127.0.0.1:${TEST_WS_PORT}`);
    await new Promise<void>((resolve) => uxpWs.once("open", () => resolve()));
    uxpWs.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type) uxpEvents.push(msg);
      if (msg.id && msg.method) {
        uxpCalls.push(msg.method);
        uxpWs.send(
          JSON.stringify({
            id: msg.id,
            ok: true,
            result: { handledBy: "UXP", method: msg.method, aeVersion: "27.1.0-beta" }
          })
        );
      }
    });
    uxpWs.send(
      JSON.stringify({
        type: "pair_request",
        code: challenge.code,
        protocolVersion: 2,
        panelVersion: "2.6.0",
        engine: "UXP",
        hostLabel: "AE Beta UXP",
        capabilities: ["renderApproval", "uxpV8"],
        supportedMethods: ["ping", "getProjectInfo", "ae_list_comps", "ae_list_fonts"]
      })
    );
    const pairOk = await waitForMessage(uxpWs, (m) => m.type === "pair_ok");
    expect(pairOk.engine).toBe("UXP");
    expect(pairOk.sessionToken.startsWith("uxp_tok_")).toBe(true);

    // Confirm BOTH CEP and UXP are connected concurrently!
    const hosts = listConnectedHosts();
    expect(hosts.map((h) => h.engine).sort()).toEqual(["CEP", "UXP"]);
    const status = getBridgeStatus();
    expect(status.hosts.length).toBe(2);

    // 4. Routing tests:
    // auto -> prefers UXP for supported method ('ping'), falls back to CEP for 'ae_design_title'
    process.env.AE_BRIDGE_HOST_PREFERENCE = "auto";
    const rPingAuto: any = await callAE("ping", {});
    expect(rPingAuto.handledBy).toBe("UXP");
    const rDesignAuto: any = await callAE("ae_design_title", {});
    expect(rDesignAuto.handledBy).toBe("CEP");

    // uxp -> strict UXP; rejects unsupported method immediately with UNSUPPORTED_ON_HOST
    process.env.AE_BRIDGE_HOST_PREFERENCE = "uxp";
    await expect(callAE("ae_design_title", {})).rejects.toThrow(/UNSUPPORTED_ON_HOST/);

    // cep -> strict CEP; routes 'ping' to CEP
    process.env.AE_BRIDGE_HOST_PREFERENCE = "cep";
    const rPingCep: any = await callAE("ping", {});
    expect(rPingCep.handledBy).toBe("CEP");
    process.env.AE_BRIDGE_HOST_PREFERENCE = "auto";

    // 5. Shared consent across panels: trigger approval -> both panels get it -> UXP clicks Approve -> CEP sees resolution
    const consent = checkRenderConsent(
      "ae_render_job_start",
      { compName: "DualHostComp", outputPath: "/tmp/out.mp4", confirm: true },
      { panelApprovalConnected: true }
    );
    expect(consent.allowed).toBe(false);
    if (!consent.allowed && consent.kind === "awaiting_user_approval") {
      const approvalId = consent.approval.approvalId;
      await new Promise((r) => setTimeout(r, 40));
      expect(cepEvents.some((e) => e.type === "render_approval_event" && e.approval?.approvalId === approvalId)).toBe(true);
      expect(uxpEvents.some((e) => e.type === "render_approval_event" && e.approval?.approvalId === approvalId)).toBe(true);

      // UXP panel approves
      uxpWs.send(JSON.stringify({ type: "render_approval_decision", approvalId, decision: "approved" }));
      await waitForMessage(uxpWs, (m) => m.type === "render_approval_ack" && m.ok === true);
      expect(getPendingApproval(approvalId)?.status).toBe("approved");
      // CEP panel receives resolved event clearing its banner
      await new Promise((r) => setTimeout(r, 40));
      expect(
        cepEvents.some(
          (e) =>
            e.type === "render_approval_event" &&
            e.approval?.approvalId === approvalId &&
            e.approval?.status === "approved"
        )
      ).toBe(true);
    }

    // 6. Run MCP tools ae_list_hosts & ae_host_selftest({ targetHost: "both" })
    const mcpServer = new McpServer({ name: "v26-test", version: "2.6.0" });
    registerCoreTools(mcpServer);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await mcpServer.connect(serverTransport);
    const mcpClient = new Client({ name: "v26-client", version: "2.6.0" });
    await mcpClient.connect(clientTransport);

    const listRes: any = await mcpClient.callTool({ name: "ae_list_hosts", arguments: {} });
    const listData = JSON.parse(listRes.content[0].text);
    expect(listData.connectedHosts.length).toBe(2);

    const selfTestRes: any = await mcpClient.callTool({
      name: "ae_host_selftest",
      arguments: { targetHost: "both", mutateScratchComp: false }
    });
    const selfTestData = JSON.parse(selfTestRes.content[0].text);
    expect(selfTestData.ok).toBe(true);
    expect(selfTestData.zeroRendersExecuted).toBe(true);
    expect(selfTestData.reports.cep.highestParityLevel).toBe("L1");
    expect(selfTestData.reports.uxp.highestParityLevel).toBe("L1");
    expect(selfTestData.parityDiffs.length).toBe(0);

    await mcpClient.close();
    cepWs.close();
    uxpWs.close();
  });

  it("validates and stages the UXP plugin bundle via installUxpHost()", async () => {
    const outDir = path.join(tmpHome, "staged-uxp");
    const res = await installUxpHost({ outputDir: outDir, silent: true });
    expect(res.ok).toBe(true);
    expect(res.version).toBe(VERSION);
    expect(res.protocolMirrorSynced).toBe(true);
    expect(fs.existsSync(path.join(outDir, "manifest.json"))).toBe(true);
    expect(fs.existsSync(path.join(outDir, "index.html"))).toBe(true);
    expect(fs.existsSync(path.join(outDir, "src/protocolClient.js"))).toBe(true);
    expect(fs.existsSync(path.join(outDir, "src/main.js"))).toBe(true);
  });
});
