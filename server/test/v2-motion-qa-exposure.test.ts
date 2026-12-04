import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  analyzeMotionSequence,
  computeExposureMultiplier,
  registerVisionTools
} from "../src/tools/vision.js";
import { setCallDispatcher } from "../src/bridge.js";

async function makeSolidPng(r: number, g: number, b: number, width = 160, height = 90): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 4, background: { r, g, b, alpha: 1 } }
  })
    .png()
    .toBuffer();
}

describe("v2.0 Phase C — Video-Native Motion Preview & Auto-Exposure 3D Calibrator", () => {
  let tmpDir: string;
  const origHome = process.env.AE_BRIDGE_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-v2-phaseC-"));
    process.env.AE_BRIDGE_HOME = tmpDir;
  });

  afterEach(() => {
    setCallDispatcher(null);
    process.env.AE_BRIDGE_HOME = origHome;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  it("detects frozen segments, smooth motion, and abrupt pops in analyzeMotionSequence", async () => {
    const f0 = await makeSolidPng(20, 20, 20);
    const f1 = await makeSolidPng(20, 20, 20); // identical -> frozen
    const f2 = await makeSolidPng(35, 35, 35); // smooth ramp
    const f3 = await makeSolidPng(240, 240, 240); // sudden flash -> pop_or_cut

    const report = await analyzeMotionSequence([
      { time: 0, buffer: f0 },
      { time: 1, buffer: f1 },
      { time: 2, buffer: f2 },
      { time: 3, buffer: f3 }
    ]);

    expect(report.frameCount).toBe(4);
    expect(report.frozenSegments.length).toBe(1);
    expect(report.abruptPops.length).toBe(1);
    expect(report.pairDeltas[1].status).toBe("smooth");
  });

  it("computes accurate exposure multipliers for underexposed, overexposed, clipped, and in-range frames", () => {
    const dark = computeExposureMultiplier(
      {
        width: 1920,
        height: 1080,
        meanBrightness: 10,
        rmsContrast: 8,
        blurScore: 100,
        clipping: { blackPercent: 60, whitePercent: 0 },
        dominantColors: []
      },
      "darkCinematic"
    );
    expect(dark.inRange).toBe(false);
    expect(dark.factor).toBeGreaterThan(1.5);

    const clipped = computeExposureMultiplier(
      {
        width: 1920,
        height: 1080,
        meanBrightness: 60,
        rmsContrast: 50,
        blurScore: 120,
        clipping: { blackPercent: 10, whitePercent: 18 },
        dominantColors: []
      },
      "darkCinematic"
    );
    expect(clipped.inRange).toBe(false);
    expect(clipped.factor).toBeLessThan(0.85);

    const ideal = computeExposureMultiplier(
      {
        width: 1920,
        height: 1080,
        meanBrightness: 48,
        rmsContrast: 42,
        blurScore: 140,
        clipping: { blackPercent: 12, whitePercent: 0.5 },
        dominantColors: []
      },
      "darkCinematic"
    );
    expect(ideal.inRange).toBe(true);
    expect(ideal.factor).toBe(1.0);
  });

  it("executes ae_preview_motion and ae_auto_expose_3d end-to-end with mocked AE bridge", async () => {
    let sceneBrightness = 12; // starts underexposed
    const scaleCalls: number[] = [];

    setCallDispatcher(async (method, params: any) => {
      if (method === "getComp") {
        return { id: 1, name: "Hero3D", duration: 6, width: 1920, height: 1080 };
      }
      if (method === "ae_list_lights_summary") {
        return {
          compId: 1,
          compName: "Hero3D",
          lightCount: 2,
          lights: [
            { index: 1, name: "Key_Spot", enabled: true, lightType: "spot", intensity: 100 },
            { index: 2, name: "Env_IBL", enabled: true, lightType: "environment", intensity: 40 }
          ]
        };
      }
      if (method === "ae_scale_scene_lights") {
        scaleCalls.push(params.factor);
        sceneBrightness = Math.min(250, Math.round(sceneBrightness * params.factor * 1.4));
        return { compId: 1, factor: params.factor, updatedCount: 2, lights: [] };
      }
      if (method === "ae_preview_frame") {
        const lum = Math.min(250, Math.round(sceneBrightness + (params.time || 0) * 6));
        const png = await makeSolidPng(lum, lum, lum);
        fs.mkdirSync(path.dirname(params.outputPath), { recursive: true });
        fs.writeFileSync(params.outputPath, png);
        return { outputPath: params.outputPath };
      }
      return { ok: true };
    });

    const server = new McpServer({ name: "vision-v2-test", version: "2.0.0" });
    registerVisionTools(server);
    const [cT, sT] = InMemoryTransport.createLinkedPair();
    await server.connect(sT);
    const client = new Client({ name: "vision-client", version: "1.0.0" });
    await client.connect(cT);

    // 1. ae_preview_motion generates filmstrip JPEG and returns inline image + motion telemetry
    const motionRes: any = await client.callTool({
      name: "ae_preview_motion",
      arguments: { frameCount: 4, thumbWidth: 160, format: "strip", includeImage: true }
    });
    expect(motionRes.isError).not.toBe(true);
    expect(motionRes.content.length).toBe(2);
    expect(motionRes.content[1].type).toBe("image");
    const motionJson = JSON.parse(motionRes.content[0].text);
    expect(motionJson.motion.frameCount).toBe(4);
    expect(fs.existsSync(motionJson.outputPath)).toBe(true);

    // 2. ae_auto_expose_3d boosts underexposed 3D lights and converges
    sceneBrightness = 12;
    const exposeRes: any = await client.callTool({
      name: "ae_auto_expose_3d",
      arguments: { profile: "darkCinematic", maxIterations: 3, time: 0 }
    });
    expect(exposeRes.isError).not.toBe(true);
    const exposeJson = JSON.parse(exposeRes.content[0].text);
    expect(scaleCalls.length).toBeGreaterThanOrEqual(1);
    expect(scaleCalls[0]).toBeGreaterThan(1.5);
    expect(exposeJson.converged).toBe(true);

    await client.close();
    await server.close();
  });
});
