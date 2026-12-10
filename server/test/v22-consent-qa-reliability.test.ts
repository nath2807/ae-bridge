import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import http from "http";
import zlib from "zlib";
import { fileURLToPath } from "url";
import sharp from "sharp";
import { WebSocket } from "ws";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import {
  resolveRenderConsentMode,
  detectHiddenRenderInScript,
  classifyRenderCall,
  checkRenderConsent,
  decidePendingApproval,
  getPendingApproval,
  clearPendingApprovalsForTests,
  getRenderConsentLogPath,
  TIER_A_RENDER_TOOLS,
  TIER_B_PREVIEW_TOOLS
} from "../src/safety/renderConsent.js";
import {
  linearToSrgbChannel,
  normalizeCapturedFrameToDisplaySrgb
} from "../src/utils/colorDisplay.js";
import { analyzeFrameBuffer } from "../src/tools/vision.js";
import { evaluateCompAuditSnapshot, type CompAuditSnapshot } from "../src/qa/auditComp.js";
import { startBridge, stopBridge, callAE, getOrCreateAuthToken, getBridgeStatus } from "../src/bridge.js";
import { startHttpBridge } from "../src/hub/http.js";
import { createToolSurfaceFilter, resolveToolSurface } from "../src/tools/toolsets.js";
import { registerRenderTools } from "../src/tools/render.js";
import { registerCoreTools } from "../src/tools/core.js";
import { registerPreviewTools } from "../src/tools/preview.js";
import { registerQaTools } from "../src/tools/qa.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

async function createSolidPng(
  r: number,
  g: number,
  b: number,
  options: { bitDepth: 8 | 16; stripProfile?: boolean }
): Promise<Buffer> {
  const width = 16;
  const height = 16;
  if (options.bitDepth === 16) {
    // Build a bit-exact 16-bit big-endian RGBA PNG matching After Effects saveFrameToPng output
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 16; // bit depth = 16
    ihdr[9] = 6;  // color type = RGBA
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    const stride = width * 8;
    const raw = Buffer.alloc(height * (stride + 1));
    for (let y = 0; y < height; y++) {
      const rowOff = y * (stride + 1);
      raw[rowOff] = 0; // filter = None
      for (let x = 0; x < width; x++) {
        const px = rowOff + 1 + x * 8;
        raw.writeUInt16BE(r, px);
        raw.writeUInt16BE(g, px + 2);
        raw.writeUInt16BE(b, px + 4);
        raw.writeUInt16BE(65535, px + 6);
      }
    }
    const idat = zlib.deflateSync(raw);
    const chunks = [sig, makePngChunk("IHDR", ihdr)];
    if (!options.stripProfile) {
      chunks.push(makePngChunk("sRGB", Buffer.from([0])));
    }
    chunks.push(makePngChunk("IDAT", idat), makePngChunk("IEND", Buffer.alloc(0)));
    return Buffer.concat(chunks);
  }

  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r, g, b, alpha: 1 }
    }
  })
    .png()
    .toBuffer();
}

describe("AE Bridge v2.2: Consent-Gated Rendering, Accurate Capture, Verify-After-Write & Non-Blocking Bridge", () => {
  let tmpHome: string;
  const origHome = process.env.AE_BRIDGE_HOME;
  const origConsent = process.env.AE_BRIDGE_RENDER_CONSENT;
  const origPanelApproval = process.env.AE_BRIDGE_PANEL_RENDER_APPROVAL;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-v22-"));
    process.env.AE_BRIDGE_HOME = tmpHome;
    delete process.env.AE_BRIDGE_RENDER_CONSENT;
    delete process.env.AE_BRIDGE_PANEL_RENDER_APPROVAL;
    clearPendingApprovalsForTests();
  });

  afterEach(async () => {
    await stopBridge();
    if (origHome !== undefined) process.env.AE_BRIDGE_HOME = origHome;
    else delete process.env.AE_BRIDGE_HOME;
    if (origConsent !== undefined) process.env.AE_BRIDGE_RENDER_CONSENT = origConsent;
    else delete process.env.AE_BRIDGE_RENDER_CONSENT;
    if (origPanelApproval !== undefined) process.env.AE_BRIDGE_PANEL_RENDER_APPROVAL = origPanelApproval;
    else delete process.env.AE_BRIDGE_PANEL_RENDER_APPROVAL;
    clearPendingApprovalsForTests();
    try {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    } catch {}
  });

  // =========================================================================
  // PHASE 0: RENDER CONSENT GATE & PANEL APPROVAL
  // =========================================================================
  describe("Phase 0: Render Consent Gate & Panel Approval", () => {
    it("defaults strictly to 'required' when AE_BRIDGE_RENDER_CONSENT is unset", () => {
      expect(resolveRenderConsentMode({})).toBe("required");
      expect(resolveRenderConsentMode({ AE_BRIDGE_RENDER_CONSENT: "previews-allowed" })).toBe("previews-allowed");
      expect(resolveRenderConsentMode({ AE_BRIDGE_RENDER_CONSENT: "off" })).toBe("off");
    });

    it("refuses EVERY Tier A output render tool without confirm:true and allows with confirm:true", () => {
      const tierATools = Array.from(TIER_A_RENDER_TOOLS);
      for (const tool of tierATools) {
        const denied = checkRenderConsent(tool, { preset: "mp4High" }, { panelApprovalConnected: false });
        expect(denied.allowed, `Tier A tool '${tool}' must be blocked without confirm:true`).toBe(false);
        if (!denied.allowed && denied.kind === "consent_required") {
          expect(denied.error).toContain("RENDER_CONSENT_REQUIRED");
        }

        const allowed = checkRenderConsent(tool, { preset: "mp4High", confirm: true }, { panelApprovalConnected: false });
        expect(allowed.allowed, `Tier A tool '${tool}' should run with confirm:true`).toBe(true);
      }

      // Conditional Tier A tools
      expect(
        checkRenderConsent("ae_manage_render_queue", { action: "queueInAME", renderImmediately: true }).allowed
      ).toBe(false);
      expect(
        checkRenderConsent("ae_manage_render_queue", { action: "queueInAME", renderImmediately: false }).allowed
      ).toBe(true);
      expect(
        checkRenderConsent("ae_generate_versions", { render: { preset: "mp4High" } }).allowed
      ).toBe(false);
      expect(
        checkRenderConsent("ae_generate_versions", { rows: [] }).allowed
      ).toBe(true);
    });

    it("gates Tier B preview tools in 'required' mode, allows them in 'previews-allowed', and never blocks read-only audit", () => {
      for (const tool of TIER_B_PREVIEW_TOOLS) {
        expect(checkRenderConsent(tool, {}, { env: {} }).allowed).toBe(false);
        expect(checkRenderConsent(tool, { confirm: true }, { env: {} }).allowed).toBe(true);
        expect(
          checkRenderConsent(tool, {}, { env: { AE_BRIDGE_RENDER_CONSENT: "previews-allowed" } }).allowed
        ).toBe(true);
      }

      // ae_measure_frame with existing imagePath on disk does NOT capture from AE
      expect(checkRenderConsent("ae_measure_frame", { imagePath: "/tmp/existing.png" }).allowed).toBe(true);
      expect(checkRenderConsent("ae_measure_frame", { time: 2.0 }).allowed).toBe(false);

      // ae_qa_check only gated when includePreview=true
      expect(checkRenderConsent("ae_qa_check", { includePreview: false }).allowed).toBe(true);
      expect(checkRenderConsent("ae_qa_check", { includePreview: true }).allowed).toBe(false);

      // ae_audit_comp is strictly DOM-only read-only and never blocked
      expect(checkRenderConsent("ae_audit_comp", {}).allowed).toBe(true);
    });

    it("blocks hidden render calls in raw ExtendScript and ae_batch", () => {
      expect(detectHiddenRenderInScript("app.project.renderQueue.render();").tier).toBe("output");
      expect(detectHiddenRenderInScript('app.project.renderQueue["render"]();').tier).toBe("output");
      expect(detectHiddenRenderInScript("app.project.renderQueue.queueInAME(true);").tier).toBe("output");
      expect(detectHiddenRenderInScript("comp.saveFrameToPng(1.0, f);").tier).toBe("preview");
      expect(detectHiddenRenderInScript("// comment about renderQueue.render()\nvar x = 1;").tier).toBe("none");

      const hiddenBatch = classifyRenderCall("ae_batch", {
        calls: [
          { tool: "ae_create_comp", args: { name: "Test" } },
          { tool: "ae_execute_extendscript", args: { code: "app.project.renderQueue.render();" } }
        ]
      });
      expect(hiddenBatch.tier).toBe("output");
      expect(
        checkRenderConsent("ae_batch", {
          calls: [{ tool: "ae_execute_extendscript", args: { code: "app.project.renderQueue.render();" } }]
        }).allowed
      ).toBe(false);
    });

    it("enforces human-in-the-loop panel approval (Approve/Deny/Single-Use) and writes audit log", () => {
      process.env.AE_BRIDGE_PANEL_RENDER_APPROVAL = "true";

      // Step 1: confirm:true creates a pending approval instead of executing
      const step1 = checkRenderConsent("ae_render_job_start", {
        compName: "HeroComp",
        preset: "mp4High",
        outputPath: "/renders/hero.mp4",
        confirm: true
      });
      expect(step1.allowed).toBe(false);
      expect(!step1.allowed && step1.kind).toBe("awaiting_user_approval");
      if (step1.allowed || step1.kind !== "awaiting_user_approval") return;

      const approvalId = step1.approval.approvalId;
      expect(approvalId.startsWith("apr_")).toBe(true);
      expect(getPendingApproval(approvalId)?.status).toBe("pending");

      // Retrying before human clicks Approve still fails
      const premature = checkRenderConsent("ae_render_job_start", {
        compName: "HeroComp",
        confirm: true,
        approvalId
      });
      expect(premature.allowed).toBe(false);

      // Human clicks Approve in the AE Bridge panel
      const approved = decidePendingApproval(approvalId, "approved", "panel_user");
      expect(approved.status).toBe("approved");

      // Now execution succeeds once
      const executed = checkRenderConsent("ae_render_job_start", {
        compName: "HeroComp",
        confirm: true,
        approvalId
      });
      expect(executed.allowed).toBe(true);
      if (executed.allowed) {
        expect(executed.approvedBy).toBe("panel_user");
      }

      // Single-use token cannot be replayed
      const replay = checkRenderConsent("ae_render_job_start", {
        compName: "HeroComp",
        confirm: true,
        approvalId
      });
      expect(replay.allowed).toBe(false);

      // Audit log recorded requested, approved, executed entries
      const logContent = fs.readFileSync(getRenderConsentLogPath(), "utf-8").trim().split("\n");
      expect(logContent.length).toBeGreaterThanOrEqual(3);
      const parsed = logContent.map((line) => JSON.parse(line));
      expect(parsed.some((e) => e.decision === "approved" && e.approvedBy === "panel_user")).toBe(true);
      expect(parsed.some((e) => e.decision === "executed" && e.approvalId === approvalId)).toBe(true);
    });

    it("enforces consent centrally via createToolSurfaceFilter and supports polling apr_* in ae_render_job_status", async () => {
      process.env.AE_BRIDGE_PANEL_RENDER_APPROVAL = "true";

      const server = new McpServer({ name: "v22-consent-mcp", version: "2.2.0" });
      const filtered = createToolSurfaceFilter(server, resolveToolSurface({ AE_BRIDGE_TOOLSETS: "core,render,qa" }));
      registerCoreTools(filtered);
      registerRenderTools(filtered);
      registerPreviewTools(filtered);
      registerQaTools(filtered);

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "v22-client", version: "2.2.0" }, { capabilities: {} });
      await server.connect(serverTransport);
      await client.connect(clientTransport);

      // 1. Blocked without confirm:true
      const resBlocked = await client.callTool({
        name: "ae_render_job_start",
        arguments: { compName: "Main" }
      });
      expect(resBlocked.isError).toBe(true);
      expect((resBlocked.content as any)[0].text).toContain("RENDER_CONSENT_REQUIRED");

      // 2. With confirm:true under panel approval -> awaiting_user_approval
      const resPending = await client.callTool({
        name: "ae_render_job_start",
        arguments: { compName: "Main", preset: "mp4High", confirm: true }
      });
      expect(resPending.isError).toBeFalsy();
      const pendingPayload = JSON.parse((resPending.content as any)[0].text);
      expect(pendingPayload.status).toBe("awaiting_user_approval");
      expect(pendingPayload.approvalId).toMatch(/^apr_/);

      // 3. Poll approval status via ae_render_job_status
      const statusRes = await client.callTool({
        name: "ae_render_job_status",
        arguments: { jobId: pendingPayload.approvalId }
      });
      const statusPayload = JSON.parse((statusRes.content as any)[0].text);
      expect(statusPayload.kind).toBe("render_approval");
      expect(statusPayload.status).toBe("pending");

      // 4. Hidden script via ae_execute_extendscript blocked without confirm:true
      const rawBlocked = await client.callTool({
        name: "ae_execute_extendscript",
        arguments: { code: "app.project.renderQueue.render();" }
      });
      expect(rawBlocked.isError).toBe(true);
      expect((rawBlocked.content as any)[0].text).toContain("RENDER_CONSENT_REQUIRED");
    });

    it("blocks unconsented hidden renders over HTTP POST /call and exposes GET /approvals + POST /approvals/decide", async () => {
      const token = getOrCreateAuthToken();
      const httpPort = 18771;
      const httpServer = await startHttpBridge(httpPort, token);

      try {
        const postJson = (p: string, body: object) =>
          new Promise<{ status: number; data: any }>((resolve, reject) => {
            const payload = JSON.stringify(body);
            const req = http.request(
              {
                hostname: "127.0.0.1",
                port: httpPort,
                path: p,
                method: "POST",
                headers: {
                  Authorization: `Bearer ${token}`,
                  "Content-Type": "application/json",
                  "Content-Length": Buffer.byteLength(payload)
                }
              },
              (res) => {
                let raw = "";
                res.on("data", (c) => (raw += c));
                res.on("end", () => resolve({ status: res.statusCode || 0, data: JSON.parse(raw) }));
              }
            );
            req.on("error", reject);
            req.write(payload);
            req.end();
          });

        // Blocked hidden render over HTTP /call
        const blocked = await postJson("/call", {
          method: "executeScript",
          params: { code: "app.project.renderQueue.render();" }
        });
        expect(blocked.status).toBe(403);
        expect(blocked.data.error).toContain("RENDER_CONSENT_REQUIRED");

        // Panel approval flow over HTTP endpoints
        process.env.AE_BRIDGE_PANEL_RENDER_APPROVAL = "true";
        const pending = checkRenderConsent("ae_render", { compName: "C1", confirm: true });
        expect(!pending.allowed && pending.kind === "awaiting_user_approval").toBe(true);
        if (pending.allowed || pending.kind !== "awaiting_user_approval") return;

        const decided = await postJson("/approvals/decide", {
          approvalId: pending.approval.approvalId,
          decision: "approved"
        });
        expect(decided.status).toBe(200);
        expect(decided.data.approval.status).toBe("approved");
      } finally {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    });
  });

  // =========================================================================
  // PHASE 1: ACCURATE COLOR-MANAGED PREVIEW CAPTURE (8 / 16 / 32-BPC)
  // =========================================================================
  describe("Phase 1: Accurate Color-Managed Preview Capture", () => {
    it("maps white, linear mid-grey, and black accurately to ~255 / ~188 / 0 across 8, 16, and 32-bpc", async () => {
      expect(Math.round(linearToSrgbChannel(0.0) * 255)).toBe(0);
      expect(Math.round(linearToSrgbChannel(0.5) * 255)).toBe(188);
      expect(Math.round(linearToSrgbChannel(1.0) * 255)).toBe(255);

      // 1. 8-bpc standard sRGB (passthrough)
      const white8 = await createSolidPng(255, 255, 255, { bitDepth: 8 });
      const black8 = await createSolidPng(0, 0, 0, { bitDepth: 8 });
      const resW8 = await normalizeCapturedFrameToDisplaySrgb(white8, {
        bitsPerChannel: 8,
        linearizeWorkingSpace: false
      });
      const resB8 = await normalizeCapturedFrameToDisplaySrgb(black8, {
        bitsPerChannel: 8,
        linearizeWorkingSpace: false
      });
      expect((await analyzeFrameBuffer(resW8.buffer)).meanBrightness).toBeGreaterThanOrEqual(254);
      expect((await analyzeFrameBuffer(resB8.buffer)).meanBrightness).toBe(0);

      // 2. 16-bpc linearized working space (linear 0.5 mid-grey -> ~188 sRGB)
      const mid16 = await createSolidPng(32768, 32768, 32768, { bitDepth: 16 });
      const resMid16 = await normalizeCapturedFrameToDisplaySrgb(mid16, {
        bitsPerChannel: 16,
        linearizeWorkingSpace: true,
        aeVersion: "27.0x78"
      });
      const mid16Metrics = await analyzeFrameBuffer(resMid16.buffer);
      expect(mid16Metrics.meanBrightness).toBeGreaterThanOrEqual(185);
      expect(mid16Metrics.meanBrightness).toBeLessThanOrEqual(191);

      // 3. 32-bpc AE 27.0 HDR headroom untagged 16-bit PNG (1.0 white = 6553/65535, linear 0.5 = 3277/65535)
      const white32Hdr = await createSolidPng(6553, 6553, 6553, { bitDepth: 16, stripProfile: true });
      const mid32Hdr = await createSolidPng(3277, 3277, 3277, { bitDepth: 16, stripProfile: true });
      const black32Hdr = await createSolidPng(0, 0, 0, { bitDepth: 16, stripProfile: true });

      const color32Lin = {
        bitsPerChannel: 32,
        workingSpace: "Rec.709 Gamma 2.4",
        linearizeWorkingSpace: true,
        aeVersion: "27.0x78"
      };

      const normW32 = await normalizeCapturedFrameToDisplaySrgb(white32Hdr, color32Lin);
      const normM32 = await normalizeCapturedFrameToDisplaySrgb(mid32Hdr, color32Lin);
      const normB32 = await normalizeCapturedFrameToDisplaySrgb(black32Hdr, color32Lin);

      expect(normW32.appliedTransform.hdrScale).toBe(10);
      expect(normW32.appliedTransform.linearToDisplay).toBe(true);

      const mW32 = await analyzeFrameBuffer(normW32.buffer);
      const mM32 = await analyzeFrameBuffer(normM32.buffer);
      const mB32 = await analyzeFrameBuffer(normB32.buffer);

      expect(mW32.meanBrightness).toBeGreaterThanOrEqual(253);
      expect(mM32.meanBrightness).toBeGreaterThanOrEqual(185);
      expect(mM32.meanBrightness).toBeLessThanOrEqual(191);
      expect(mB32.meanBrightness).toBe(0);
    });

    it("guarantees ZERO synchronous renderQueue.render() calls remain in preview.jsx, analysis.jsx, or render.jsx", () => {
      for (const rel of [
        "cep-panel/jsx/tools/preview.jsx",
        "cep-panel/jsx/tools/analysis.jsx",
        "cep-panel/jsx/tools/render.jsx"
      ]) {
        const src = fs
          .readFileSync(path.join(REPO_ROOT, rel), "utf-8")
          .replace(/\/\*[\s\S]*?\*\//g, " ")
          .replace(/(^|[^:\\])\/\/[^\n]*/g, "$1 ");
        expect(src, `${rel} must not invoke synchronous renderQueue.render()`).not.toMatch(
          /app\.project\.renderQueue\.render\s*\(/
        );
      }
    });
  });

  // =========================================================================
  // PHASE 2: VERIFY-AFTER-WRITE & READ-ONLY ae_audit_comp LINTER
  // =========================================================================
  describe("Phase 2: Verify-After-Write & ae_audit_comp", () => {
    it("detects every silent misconfiguration in ae_audit_comp with suggested one-call fixes and 0 rendered frames", () => {
      const brokenSnapshot: CompAuditSnapshot = {
        compId: 73,
        compName: "SHATTERPOINT_MASTER",
        width: 1920,
        height: 1080,
        duration: 10,
        frameRate: 24,
        resolutionFactor: [4, 4],
        draft3d: true,
        expectFinalQuality: true,
        layers: [
          {
            index: 1,
            name: "Blender_Beauty_Master",
            type: "footage",
            enabled: true,
            inPoint: 0,
            outPoint: 10,
            opacitiesAtSampleTimes: [100, 100, 100],
            opaqueFootage: true,
            hasMasks: false,
            effects: [
              {
                index: 1,
                name: "ZDepth_RackFocus_DOF",
                matchName: "ADBE Camera Lens Blur",
                enabled: true,
                blurRadius: 8,
                layerInputProps: [{ name: "Layer", matchName: "ADBE Camera Lens Blur-0010", value: 0 }]
              },
              {
                index: 2,
                name: "Core_Bloom_Tight",
                matchName: "ADBE Glo2",
                enabled: true,
                glowBasedOn: 2
              }
            ]
          },
          {
            index: 2,
            name: "Invisible_Text",
            type: "text",
            enabled: true,
            inPoint: 0,
            outPoint: 10,
            opacitiesAtSampleTimes: [0, 0, 0],
            expressionErrors: [{ path: "Transform > Position", error: "ReferenceError: foo is not defined" }]
          },
          {
            index: 3,
            name: "Offline_Plate",
            type: "footage",
            enabled: false,
            inPoint: 12,
            outPoint: 15,
            footageMissing: true,
            footagePath: "/missing/plate.png",
            trackMatteType: "LUMA",
            trackMatteLayerIndex: 99
          }
        ]
      };

      const report = evaluateCompAuditSnapshot(brokenSnapshot);
      expect(report.renderedFrames).toBe(0);
      expect(report.status).toBe("fail");
      const codes = report.issues.map((i) => i.code);
      expect(codes).toContain("NON_FULL_RESOLUTION");
      expect(codes).toContain("DRAFT_3D_ENABLED");
      expect(codes).toContain("EFFECT_UNLINKED_LAYER_INPUT");
      expect(codes).toContain("GLOW_ALPHA_ON_OPAQUE");
      expect(codes).toContain("LAYER_ZERO_OPACITY");
      expect(codes).toContain("EXPRESSION_ERROR");
      expect(codes).toContain("MISSING_FOOTAGE");
      expect(codes).toContain("BROKEN_TRACK_MATTE");
      expect(codes).toContain("LAYER_TRIMMED_OUTSIDE_COMP");
      expect(codes).toContain("LAYER_DISABLED");

      // Every issue provides a concrete one-call suggestedFix
      for (const issue of report.issues) {
        expect(issue.suggestedFix?.tool).toBeTruthy();
      }

      // Clean comp passes cleanly
      const cleanReport = evaluateCompAuditSnapshot({
        compId: 1,
        compName: "CleanComp",
        width: 1920,
        height: 1080,
        duration: 5,
        frameRate: 24,
        resolutionFactor: [1, 1],
        draft3d: false,
        layers: [
          {
            index: 1,
            name: "Hero",
            type: "text",
            enabled: true,
            inPoint: 0,
            outPoint: 5,
            opacitiesAtSampleTimes: [100, 100]
          }
        ]
      });
      expect(cleanReport.status).toBe("pass");
      expect(cleanReport.summary.totalIssues).toBe(0);
    });

    it("detects clamped or unlinked property values via helpers.jsx buildVerificationBlock", () => {
      const helpersSrc = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/jsx/lib/helpers.jsx"), "utf-8");
      const sandbox: any = {
        $: { global: { aeBridge: { handlers: {} } } },
        app: { project: null, version: "27.0x78" }
      };
      vm.runInNewContext(helpersSrc, sandbox);
      const buildVerificationBlock = sandbox.$.global.buildVerificationBlock;

      const okRes = buildVerificationBlock([
        { field: "Blur Radius", expected: 8, actual: 8.005 },
        { field: "resolutionFactor", expected: [1, 1], actual: [1, 1] }
      ]);
      expect(okRes.ok).toBe(true);
      expect(okRes.mismatches).toHaveLength(0);

      const failRes = buildVerificationBlock([
        {
          field: "Layer",
          expected: 23,
          actual: 0,
          reason: "Layer reference dropdown remained unlinked (0 / None)."
        },
        { field: "Blur Focal Distance", expected: 155, actual: 1 }
      ]);
      expect(failRes.ok).toBe(false);
      expect(failRes.mismatches).toHaveLength(2);
      expect(failRes.mismatches[0].field).toBe("Layer");
      expect(failRes.mismatches[0].actual).toBe(0);
    });
  });

  // =========================================================================
  // PHASE 3: NON-BLOCKING BRIDGE, BUSY HEARTBEAT & ORPHAN RQ CLEANUP
  // =========================================================================
  describe("Phase 3: Non-Blocking Bridge & Busy Heartbeat", () => {
    it("rejects incoming calls with AE_BUSY when After Effects has been busy beyond threshold", async () => {
      const port = 19788;
      await startBridge(port);
      const token = getOrCreateAuthToken();

      const client = new WebSocket(`ws://127.0.0.1:${port}`);
      await new Promise<void>((resolve, reject) => {
        client.on("open", () => {
          client.send(
            JSON.stringify({
              type: "auth",
              token,
              protocolVersion: 2,
              panelVersion: "2.2.0",
              capabilities: ["executeScript", "ping", "renderApproval", "busyHeartbeat"]
            })
          );
        });
        client.on("message", (raw) => {
          const msg = JSON.parse(raw.toString());
          if (msg.type === "auth_ok") resolve();
        });
        client.on("error", reject);
      });

      // Start a slow call that does NOT respond immediately
      const slowPromise = callAE("slowOp", {}, { timeoutMs: 2000 });
      await new Promise((r) => setTimeout(r, 70));

      const status = getBridgeStatus();
      expect(status.aeBusy).toBe(true);
      expect(status.activeMethod).toBe("slowOp");
      expect(status.activeCallElapsedMs).toBeGreaterThanOrEqual(50);

      // A second call with a tight failIfBusyMs threshold fails fast with AE_BUSY instead of hanging
      await expect(callAE("secondOp", {}, { failIfBusyMs: 40 })).rejects.toThrow(/AE_BUSY/);

      client.close();
      await expect(slowPromise).rejects.toThrow();
    });

    it("cleans up orphaned Render Queue items while preserving active QUEUED items via render.jsx", () => {
      const helpersSrc = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/jsx/lib/helpers.jsx"), "utf-8");
      const renderSrc = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/jsx/tools/render.jsx"), "utf-8");

      const RQItemStatus = {
        NEEDS_OUTPUT: 3013,
        UNQUEUED: 3014,
        QUEUED: 3015,
        RENDERING: 3016,
        USER_STOPPED: 3017,
        ERR_STOPPED: 3018,
        DONE: 3019
      };

      const items: any[] = [];
      const mkItem = (id: number, name: string, status: number) => {
        const obj = {
          comp: { id, name },
          status,
          remove() {
            const idx = items.indexOf(obj);
            if (idx >= 0) items.splice(idx, 1);
          }
        };
        return obj;
      };
      items.push(mkItem(1, "ActiveComp", RQItemStatus.QUEUED));
      items.push(mkItem(2, "StaleErr", RQItemStatus.ERR_STOPPED));
      items.push(mkItem(3, "OrphanNoOut", RQItemStatus.NEEDS_OUTPUT));
      items.push(mkItem(4, "OldDone", RQItemStatus.DONE));

      const sandbox: any = {
        $: { global: { aeBridge: { handlers: {} } } },
        RQItemStatus,
        app: {
          beginUndoGroup: () => {},
          endUndoGroup: () => {},
          project: {
            renderQueue: {
              get numItems() {
                return items.length;
              },
              item(i: number) {
                return items[i - 1];
              }
            }
          }
        }
      };

      vm.runInNewContext(helpersSrc, sandbox);
      vm.runInNewContext(renderSrc, sandbox);

      const res = sandbox.$.global.aeBridge.handlers.ae_manage_render_queue({
        action: "cleanupOrphans"
      });
      expect(res.action).toBe("cleanupOrphans");
      expect(res.cleanedCount).toBe(3);
      expect(res.remainingItems).toBe(1);
      expect(items[0].comp.name).toBe("ActiveComp");
    });
  });
});
