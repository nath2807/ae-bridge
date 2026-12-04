import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import {
  decodeWavBuffer,
  decodeAudioFileToPcm,
  computeFftMagnitudes,
  analyzePcmBuffer
} from "../src/audio/dsp.js";
import {
  SFX_TYPES,
  encodeStereoWav16,
  synthesizeSfxSamples,
  generateSfxWavFile
} from "../src/audio/sfx.js";
import { registerAudioTools } from "../src/tools/audio.js";
import { setCallDispatcher } from "../src/bridge.js";

describe("v2.0 Phase B — Native Audio PCM/FFT DSP & Procedural Cinema SFX Engine", () => {
  let tmpDir: string;
  const origHome = process.env.AE_BRIDGE_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-v2-phaseB-"));
    process.env.AE_BRIDGE_HOME = tmpDir;
  });

  afterEach(() => {
    setCallDispatcher(null);
    process.env.AE_BRIDGE_HOME = origHome;
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  it("computes accurate Radix-2 FFT peak bin for a pure 440Hz sine wave", () => {
    const sr = 22050;
    const frameSize = 1024;
    const frame = new Float32Array(frameSize);
    for (let i = 0; i < frameSize; i++) {
      frame[i] = Math.sin((2 * Math.PI * 440 * i) / sr);
    }
    const mags = computeFftMagnitudes(frame);
    let peakBin = 0;
    let peakVal = -1;
    for (let b = 0; b < mags.length; b++) {
      if (mags[b] > peakVal) {
        peakVal = mags[b];
        peakBin = b;
      }
    }
    const detectedHz = (peakBin * sr) / frameSize;
    expect(Math.abs(detectedHz - 440)).toBeLessThan(25);
  });

  it("decodes stereo 16-bit WAV natively and detects accurate BPM & beats on a 120 BPM track", async () => {
    const sr = 22050;
    const durationSec = 4.0;
    const total = Math.floor(sr * durationSec);
    const left = new Float32Array(total);
    const right = new Float32Array(total);

    // Synthesize crisp kick transients every 0.50s (= 120 BPM)
    const beatInterval = 0.5;
    for (let beatT = 0.25; beatT < durationSec - 0.1; beatT += beatInterval) {
      const startIdx = Math.floor(beatT * sr);
      const kickLen = Math.floor(0.14 * sr);
      let phase = 0;
      for (let i = 0; i < kickLen && startIdx + i < total; i++) {
        const t = i / sr;
        const freq = 45 + 140 * Math.exp(-t * 28);
        phase += (2 * Math.PI * freq) / sr;
        const env = Math.exp(-t * 22);
        const s = Math.sin(phase) * env * 0.9;
        left[startIdx + i] += s;
        right[startIdx + i] += s;
      }
    }

    const wavBuf = encodeStereoWav16(left, right, sr);
    const wavPath = path.join(tmpDir, "test_120bpm.wav");
    fs.writeFileSync(wavPath, wavBuf);

    const decoded = decodeWavBuffer(wavBuf);
    expect(decoded.source).toBe("native-wav");
    expect(decoded.sampleRate).toBe(sr);
    expect(decoded.duration).toBeCloseTo(4.0, 1);

    const fromDisk = await decodeAudioFileToPcm(wavPath);
    const analysis = analyzePcmBuffer(fromDisk, wavPath, { sensitivity: 0.6, minGapSec: 0.3 });

    expect(analysis.beats.length).toBeGreaterThanOrEqual(5);
    expect(analysis.bpm).toBeGreaterThanOrEqual(112);
    expect(analysis.bpm).toBeLessThanOrEqual(128);
    expect(analysis.bandCurve.length).toBeGreaterThan(10);
    expect(analysis.peakRms).toBeGreaterThan(0.05);
  });

  it("synthesizes all 6 procedural cinema SFX WAV files cleanly with valid RIFF headers", () => {
    for (const sfxType of SFX_TYPES) {
      const sampleRes = synthesizeSfxSamples(sfxType, { sampleRate: 24000, duration: 0.25 });
      expect(sampleRes.left.length).toBeGreaterThan(1000);
      expect(sampleRes.peakTimeOffset).toBeGreaterThanOrEqual(0);

      const fileRes = generateSfxWavFile(sfxType, { outputDir: path.join(tmpDir, "sfx"), duration: 0.25 });
      expect(fs.existsSync(fileRes.filePath)).toBe(true);
      expect(fileRes.sizeBytes).toBeGreaterThan(44);
      const parsed = decodeWavBuffer(fs.readFileSync(fileRes.filePath));
      expect(parsed.sampleRate).toBe(48000);
    }
  });

  it("executes ae_analyze_audio_pcm, ae_generate_sfx, and ae_spot_sfx via MCP with mocked AE dispatch", async () => {
    const dispatched: Array<{ method: string; params: any }> = [];
    setCallDispatcher(async (method, params) => {
      dispatched.push({ method, params });
      if (method === "ae_detect_comp_impact_cues") {
        return {
          compId: 1,
          compName: "TrailerComp",
          duration: 6,
          cueCount: 2,
          cues: [
            { time: 1.0, startTime: 0.2, layerName: "Title_Y", layerIndex: 1, suggestedType: "hit" },
            { time: 2.2, startTime: 1.5, layerName: "Sub_Line", layerIndex: 2, suggestedType: "whoosh" }
          ]
        };
      }
      if (method === "ae_spot_sfx_layers") {
        return { compName: "TrailerComp", placedCount: (params as any).items.length, layers: (params as any).items };
      }
      if (method === "ae_add_markers") {
        return { compName: "TrailerComp", count: (params as any).markers.length };
      }
      return { ok: true };
    });

    const server = new McpServer({ name: "audio-v2-test", version: "2.0.0" });
    registerAudioTools(server);
    const [cT, sT] = InMemoryTransport.createLinkedPair();
    await server.connect(sT);
    const client = new Client({ name: "audio-client", version: "1.0.0" });
    await client.connect(cT);

    // 1. Generate a WAV SFX via MCP tool
    const genRes: any = await client.callTool({
      name: "ae_generate_sfx",
      arguments: { type: "hit", duration: 0.4, outputDir: tmpDir, fileName: "unit_hit.wav" }
    });
    expect(genRes.isError).not.toBe(true);
    const genJson = JSON.parse(genRes.content[0].text);
    expect(fs.existsSync(genJson.filePath)).toBe(true);

    // 2. Analyze that WAV via ae_analyze_audio_pcm with applyMarkers=true
    const anaRes: any = await client.callTool({
      name: "ae_analyze_audio_pcm",
      arguments: { filePath: genJson.filePath, applyMarkers: true }
    });
    expect(anaRes.isError).not.toBe(true);
    const anaJson = JSON.parse(anaRes.content[0].text);
    expect(anaJson.source).toBe("native-wav");
    expect(anaJson.sampleRate).toBe(48000);

    // 3. Auto-spot SFX onto comp via ae_spot_sfx
    const spotRes: any = await client.callTool({
      name: "ae_spot_sfx",
      arguments: { autoDetect: true, outputDir: path.join(tmpDir, "spotted") }
    });
    expect(spotRes.isError).not.toBe(true);
    const spotJson = JSON.parse(spotRes.content[0].text);
    expect(spotJson.autoDetectedFromComp).toBe(true);
    expect(spotJson.placement.placedCount).toBe(2);
    expect(dispatched.some((d) => d.method === "ae_detect_comp_impact_cues")).toBe(true);
    expect(dispatched.some((d) => d.method === "ae_spot_sfx_layers")).toBe(true);

    await client.close();
    await server.close();
  });
});
