/**
 * Milestone 4 (v3.0.0) — Director Mode, Persistent Project Memory, v3.0 Defaults,
 * Toolchain Doctor & Zero-Unconsented-Render Audit Tests.
 * 100% offline / hermetic (zero live AE calls, zero renders).
 */

import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { DEFAULT_TOOLSETS, TOOLSET_DEFINITIONS } from "../src/tools/toolsets.js";
import { setCallDispatcher } from "../src/bridge.js";
import { analyzeMusicPcm } from "../src/media/music.js";
import type { ShotRecord } from "../src/media/visual.js";
import { runDirectMode, registerDirectModeTools } from "../src/director/directMode.js";
import { listProjectMemories, loadProjectMemory } from "../src/director/projectMemory.js";
import {
  clearPendingApprovalsForTests,
  getRenderConsentLogPath
} from "../src/safety/renderConsent.js";
import { runDiagnostics } from "../src/cli.js";

function synthesizeClickTrackPcm(durationSec: number, bpm = 120, dropAtSec = 12) {
  const sampleRate = 22050;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);
  const beatPeriod = 60 / bpm;
  let beatIdx = 0;
  for (let t = 0; t < durationSec; t += beatPeriod) {
    const startIdx = Math.floor(t * sampleRate);
    const isDrop = t >= dropAtSec;
    const isDownbeat = beatIdx % 4 === 0;
    const amp = isDrop ? (isDownbeat ? 0.92 : 0.72) : isDownbeat ? 0.32 : 0.22;
    const freq = isDownbeat ? 110 : 880;
    const clickLen = Math.floor(sampleRate * 0.05);
    for (let k = 0; k < clickLen && startIdx + k < totalSamples; k++) {
      const env = Math.exp(-k / (sampleRate * 0.015));
      samples[startIdx + k] += amp * env * Math.sin((2 * Math.PI * freq * k) / sampleRate);
    }
    beatIdx++;
  }
  return { sampleRate, samples, duration: durationSec, source: "native-wav" as const };
}

function makeFixtureShots(count = 18): ShotRecord[] {
  return Array.from({ length: count }, (_, idx) => ({
    shotId: `fx_shot_${idx + 1}`,
    filePath: `/fixtures/clip_${String(idx + 1).padStart(2, "0")}.mp4`,
    cacheKey: `fx_key_${idx + 1}`,
    index: idx,
    start: 0,
    end: 8,
    duration: 8,
    isDissolve: false,
    isBlack: false,
    isFrozen: false,
    sharpness: 86,
    exposureScore: 88,
    clippedPct: 1,
    crushedPct: 2,
    noiseEstimate: 3,
    motionEnergy: 55,
    cameraShake: 6,
    dominantDirection: "static",
    dHash: ((0x0123456789abcdefn ^ (BigInt(idx + 1) * 0x9e3779b97f4a7c15n)) & 0xffffffffffffffffn)
      .toString(16)
      .padStart(16, "0"),
    colorSignature: { meanLab: [52, 2, -3], whiteBalanceGain: [1, 1, 1], contrast: 60 },
    saliencyTrack: [{ time: 4, cx: 0.5, cy: 0.45, thirdsScore: 0.85, centerScore: 0.9 }],
    thumbnails: [],
    shotScore: 88 + (idx % 10)
  }));
}

describe("Milestone 4 (v3.0.0) — Director Mode, Project Memory, Defaults & Toolchain Doctor", () => {
  let tmpHome: string;
  const origHome = process.env.AE_BRIDGE_HOME;
  const origConsent = process.env.AE_BRIDGE_RENDER_CONSENT;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ae-v30-test-"));
    process.env.AE_BRIDGE_HOME = tmpHome;
    process.env.AE_BRIDGE_RENDER_CONSENT = "required";
    setCallDispatcher(null);
    clearPendingApprovalsForTests();
  });

  afterEach(() => {
    setCallDispatcher(null);
    clearPendingApprovalsForTests();
    if (origHome !== undefined) process.env.AE_BRIDGE_HOME = origHome;
    else delete process.env.AE_BRIDGE_HOME;
    if (origConsent !== undefined) process.env.AE_BRIDGE_RENDER_CONSENT = origConsent;
    else delete process.env.AE_BRIDGE_RENDER_CONSENT;
    try {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    } catch {}
  });

  it("enables design and edit toolsets by default in v3.0.0 while keeping blender/3D/audio/gui opt-in", () => {
    expect(DEFAULT_TOOLSETS).toContain("design");
    expect(DEFAULT_TOOLSETS).toContain("edit");
    expect(TOOLSET_DEFINITIONS.design.defaultEnabled).toBe(true);
    expect(TOOLSET_DEFINITIONS.edit.defaultEnabled).toBe(true);

    expect(DEFAULT_TOOLSETS).not.toContain("blender");
    expect(DEFAULT_TOOLSETS).not.toContain("3D");
    expect(DEFAULT_TOOLSETS).not.toContain("audio");
    expect(DEFAULT_TOOLSETS).not.toContain("gui");
  });

  it("directs a 30s 16:9 + 15s 9:16 package with editScore >= 85 and designScore >= 85, persists memory, and supports conversational resume ('15s shorter + indieMinimal')", async () => {
    const shots = makeFixtureShots(18);
    const music = analyzeMusicPcm(synthesizeClickTrackPcm(30, 120, 12), "/music/score_120bpm.wav");
    const assembledChunks: any[] = [];

    setCallDispatcher(async (method, params) => {
      if (method === "ae_assemble_edit_chunk") {
        assembledChunks.push(params);
        return { ok: true, assembledCount: (params as any).clips?.length ?? 0 };
      }
      return { ok: true };
    });

    // 1. Initial Director Mode run across 16:9 (30s) + 9:16 (15s) deliverables
    const initRes = await runDirectMode({
      name: "NATH Launch Film",
      brief: "Create an energetic beat-locked music montage launch film with bold cinema opener",
      style: "musicMontage",
      openerTemplate: "neonNoir",
      titleText: "NATH",
      subtitleText: "STUDIO LAUNCH",
      assets: { shots, music },
      deliverables: [
        { aspect: "16:9", duration: 30, platform: "youtube" },
        { aspect: "9:16", duration: 15, platform: "reels" }
      ],
      assembleInAe: true
    });

    expect(initRes.ok).toBe(true);
    expect(initRes.resumed).toBe(false);
    expect(initRes.revisionNumber).toBe(1);
    expect(initRes.zeroUnconsentedRenders).toBe(true);
    expect(initRes.renderGateStatus).toBe("skipped_review_only");
    expect(initRes.reviewPackage.deliverables.length).toBe(2);
    expect(assembledChunks.length).toBe(2);

    const master16x9 = initRes.reviewPackage.deliverables.find((d) => d.aspect === "16:9")!;
    const vertical9x16 = initRes.reviewPackage.deliverables.find((d) => d.aspect === "9:16")!;

    expect(master16x9.editScore).toBeGreaterThanOrEqual(85);
    expect(master16x9.designScore).toBeGreaterThanOrEqual(85);
    expect(master16x9.designHardFails).toBe(0);
    expect(master16x9.assembledInAe).toBe(true);

    expect(vertical9x16.editScore).toBeGreaterThanOrEqual(85);
    expect(vertical9x16.designScore).toBeGreaterThanOrEqual(85);
    expect(vertical9x16.designHardFails).toBe(0);

    // Confirm persistent project.json was written under ~/.ae-bridge/projects/<projectId>/project.json
    expect(fs.existsSync(initRes.projectMemoryPath)).toBe(true);
    const saved = loadProjectMemory(initRes.projectId);
    expect(saved).not.toBeNull();
    expect(saved!.openerTemplate).toBe("neonNoir");
    expect(saved!.deliverables.length).toBe(2);

    // 2. Conversational resume: "make it 15s shorter and swap opener to indieMinimal"
    const revRes = await runDirectMode({
      projectId: initRes.projectId,
      brief: "Make the 16:9 cut 15s shorter and swap the opener to indieMinimal",
      assets: { shots, music },
      deliverables: [{ aspect: "16:9", duration: 30, platform: "youtube" }],
      revision: {
        deltaDurationSec: -15,
        openerTemplate: "indieMinimal",
        notes: "Shortened by 15s and swapped opener to indieMinimal"
      },
      assembleInAe: false
    });

    expect(revRes.ok).toBe(true);
    expect(revRes.resumed).toBe(true);
    expect(revRes.revisionNumber).toBe(2);
    expect(revRes.openerTemplate).toBe("indieMinimal");

    const updated16x9 = revRes.reviewPackage.deliverables[0];
    expect(updated16x9.duration).toBeGreaterThanOrEqual(13.5);
    expect(updated16x9.duration).toBeLessThanOrEqual(16.5);
    expect(updated16x9.openerTemplate).toBe("indieMinimal");
    expect(updated16x9.designScore).toBeGreaterThanOrEqual(85);
    expect(updated16x9.editScore).toBeGreaterThanOrEqual(85);

    const updatedMem = loadProjectMemory(initRes.projectId)!;
    expect(updatedMem.revisionHistory.length).toBe(2);
    expect(updatedMem.openerTemplate).toBe("indieMinimal");
    expect(listProjectMemories().some((p) => p.projectId === initRes.projectId)).toBe(true);
  });

  it("blocks unconsented output renders in executeRender mode and logs zero executed output renders", async () => {
    const shots = makeFixtureShots(6);
    const res = await runDirectMode({
      name: "Consent Gate Check",
      brief: "Create a 12s highlight reel",
      assets: { shots },
      deliverables: [{ aspect: "16:9", duration: 12 }],
      executeRender: true,
      confirm: false
    });

    expect(res.zeroUnconsentedRenders).toBe(true);
    expect(res.renderGateStatus).toBe("blocked_consent_required");

    const logPath = getRenderConsentLogPath();
    if (fs.existsSync(logPath)) {
      const lines = fs
        .readFileSync(logPath, "utf-8")
        .split(/\r?\n/)
        .filter(Boolean)
        .map((l) => JSON.parse(l));
      const executedOutputs = lines.filter((e) => e.tier === "output" && e.decision === "executed");
      expect(executedOutputs.length).toBe(0);
    }
  });

  it("exposes ae_direct & ae_get_project_memory over MCP and includes v3.0 toolchain checks in doctor", async () => {
    const server = new McpServer({ name: "v30-test", version: "3.0.0" });
    registerDirectModeTools(server);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "v30-client", version: "3.0.0" });
    await client.connect(clientTransport);

    const directCall: any = await client.callTool({
      name: "ae_direct",
      arguments: {
        name: "MCP Brief Demo",
        brief: "Build a crisp 15s cinematic trailer opener",
        deliverables: [{ aspect: "16:9", duration: 15 }]
      }
    });
    expect(directCall.isError).toBeFalsy();
    const directJson = JSON.parse(directCall.content[0].text);
    expect(directJson.ok).toBe(true);
    expect(directJson.style).toBe("trailer");
    expect(directJson.reviewPackage.deliverables[0].designScore).toBeGreaterThanOrEqual(85);

    const memCall: any = await client.callTool({
      name: "ae_get_project_memory",
      arguments: { projectId: directJson.projectId }
    });
    expect(memCall.isError).toBeFalsy();
    const memJson = JSON.parse(memCall.content[0].text);
    expect(memJson.projectId).toBe(directJson.projectId);
    await client.close();

    // Verify v3.0 doctor toolchain diagnostics
    const doctor = await runDiagnostics();
    const ids = doctor.checks.map((c) => c.id);
    expect(ids).toContain("ffmpeg_toolchain");
    expect(ids).toContain("whisper_toolchain");
    expect(ids).toContain("media_cache");
    expect(ids).toContain("uxp_plugin");
    expect(ids).toContain("consent_policy");
  });
});
