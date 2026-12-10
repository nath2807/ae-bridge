import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import fs from "fs";
import https from "https";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import sharp from "sharp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

// Hermetic mocks for Blender & aerender subprocess boundaries so no external
// binaries or network calls are ever invoked during unit tests.
const mockState = vi.hoisted(() => ({
  blenderPreviewPath: "",
  blenderOutputDir: "",
  fakeBlenderExe: "",
  hdriDir: "",
  rendersDir: "",
  stylesDir: ""
}));

vi.mock("../src/director/styles.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/director/styles.js")>();
  return {
    ...actual,
    getStylesDir: vi.fn(() => mockState.stylesDir || actual.getStylesDir())
  };
});

vi.mock("../src/blender/locator.js", () => ({
  findBlenderExecutable: vi.fn(() => mockState.fakeBlenderExe || "/mock/blender"),
  setStoredBlenderPath: vi.fn(() => {}),
  getHdriDir: vi.fn(() => mockState.hdriDir),
  getBlenderRendersDir: vi.fn(() => mockState.rendersDir)
}));

vi.mock("../src/blender/jobs.js", () => {
  const makeJob = (action: string, overrides: Record<string, any> = {}) => ({
    id: "mock-blender-job-1",
    action,
    status: "completed",
    progress: { done: 10, total: 10, percent: 100 },
    outputDir: mockState.blenderOutputDir,
    outputPaths: {
      colorDir: path.join(mockState.blenderOutputDir, "color"),
      depthDir: path.join(mockState.blenderOutputDir, "depth"),
      cameraJson: path.join(mockState.blenderOutputDir, "camera.json"),
      previewPath: mockState.blenderPreviewPath,
      blendPath: path.join(mockState.blenderOutputDir, "scene.blend")
    },
    hardware: { device_type: "MOCK_GPU", device_name: "Virtual GPU", count: 1 },
    engine: "eevee",
    blenderVersion: "4.2.0",
    createdAt: Date.now(),
    completedAt: Date.now(),
    error: null,
    ...overrides
  });

  return {
    startBlenderJob: vi.fn((_spec: any, action = "render") => makeJob(action, { status: "running" })),
    runBlenderSyncJob: vi.fn(async (_spec: any, action = "preview") => makeJob(action)),
    getJobRecord: vi.fn((jobId: string) =>
      jobId === "mock-blender-job-1" ? makeJob("render") : null
    ),
    cancelBlenderJob: vi.fn(() => true),
    killAllBlenderJobs: vi.fn(() => {})
  };
});

vi.mock("../src/render/jobs.js", () => {
  const mockRenderJob = {
    id: "mock-render-job-1",
    compName: "MockComp",
    outputPath: "/mock/out.mp4",
    preset: "mp4High",
    status: "running" as const,
    progress: { currentFrame: 10, totalFrames: 100, percent: 10 },
    pid: 99999,
    createdAt: Date.now(),
    startedAt: Date.now(),
    logTail: ["PROGRESS: 00:00:00:10"]
  };

  return {
    startRenderJob: vi.fn((opts: any) => ({
      ...mockRenderJob,
      compName: opts?.compName ?? "MockComp",
      outputPath: opts?.outputPath ?? "/mock/out.mp4",
      preset: opts?.preset
    })),
    getRenderJob: vi.fn((jobId: string) =>
      jobId === "mock-render-job-1" ? mockRenderJob : null
    ),
    cancelRenderJob: vi.fn((jobId: string) => jobId === "mock-render-job-1"),
    listRenderJobs: vi.fn(() => [mockRenderJob]),
    killAllRenderJobs: vi.fn(() => {})
  };
});

vi.mock("../src/gui/win32Driver.js", () => {
  const mockBounds = { x: 0, y: 0, width: 1920, height: 1200 };
  const mockStatus = {
    found: true,
    focused: true,
    pid: 12345,
    hwnd: 99999,
    title: "Adobe After Effects 2027 - Mock.aep",
    foregroundProcess: "AfterFX",
    foregroundTitle: "Adobe After Effects 2027 - Mock.aep",
    isModalDialog: false,
    dpi: 144,
    scalePercent: 150,
    boundsPx: mockBounds,
    foregroundBoundsPx: mockBounds,
    cursorPx: { x: 960, y: 600 },
    failsafeTripped: false,
    failsafeReason: ""
  };
  const mockDriver = {
    focusAe: vi.fn(async () => ({ ...mockStatus, timingMs: 12 })),
    captureAeWindow: vi.fn(async () => ({
      ...mockStatus,
      imageBase64:
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      outputWidth: 1280,
      outputHeight: 800,
      appliedRegion: { x1: 0, y1: 0, x2: 1000, y2: 1000 },
      gridStep: 100,
      timingMs: { captureMs: 25, overlayMs: 18, totalMs: 43 }
    })),
    mouseAction: vi.fn(async (p: any) => ({
      ok: true,
      action: p?.action ?? "click",
      targetPx: { x: 960, y: 600 },
      isModalDialog: false,
      timingMs: 35
    })),
    keyboardAction: vi.fn(async (p: any) => ({
      ok: true,
      action: p?.action ?? "press",
      isModalDialog: false,
      timingMs: 22
    })),
    resetFailsafe: vi.fn(async () => ({ reset: true, failsafeTripped: false })),
    stop: vi.fn(() => {})
  };
  return {
    getSharedGuiDriver: vi.fn(() => mockDriver),
    stopSharedGuiDriver: vi.fn(() => {})
  };
});

import { setCallDispatcher } from "../src/bridge.js";
import { TOOL_MODULES } from "../src/tools/registry.js";
import { resolveToolSurface, createToolSurfaceFilter } from "../src/tools/toolsets.js";
import { getStylesDir } from "../src/director/styles.js";
import {
  collectRegisteredTools,
  generateValidToolInput,
  type RegisteredToolRecord
} from "./harness/zod-fixtures.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RecordedDispatch {
  method: string;
  params: object;
  options?: unknown;
}

/**
 * Tools that execute purely in Node.js (meta-tools, local disk/sharp analysis,
 * mocked Blender/aerender job managers, or static schema/catalog readers)
 * without dispatching over `callAE`.
 */
const LOCAL_ONLY_TOOLS = new Set<string>([
  // Core meta/telemetry
  "ae_bridge_status",
  "ae_search_tools",
  "ae_list_profiles",
  "list_toolsets",
  "ae_pair_host",
  "ae_list_hosts",
  // Local disk/sharp/transcript/audio-DSP tools
  "ae_transcribe_audio",
  "ae_analyze_audio_pcm",
  "ae_generate_sfx",
  "ae_analyze_reference",
  "ae_create_style_from_reference",
  "ae_render_status",
  "ae_render_job_status",
  "ae_render_job_cancel",
  "ae_render_job_list",
  // Director local config & catalogs
  "ae_set_brand_kit",
  "ae_get_brand_kit",
  "ae_list_styles",
  "ae_get_style",
  "ae_set_active_style",
  "ae_list_recipes",
  "ae_get_recipe",
  "ae_storyboard_schema",
  "ae_direct",
  "ae_get_project_memory",
  // Studio Preset Vault & Components local catalogs
  "ae_list_presets",
  "ae_list_components",
  // Blender CLI/local tools
  "blender_status",
  "blender_set_path",
  "blender_preview",
  "blender_render",
  "blender_job_status",
  "blender_cancel_job",
  "blender_save_blend",
  "blender_list_presets",
  "blender_3d_title",
  "blender_logo_reveal",
  "blender_product_shot",
  "blender_physics_shot",
  "blender_hdri_fetch",
  "blender_validate_spec",
  // Direct GUI Operator (Win32 local driver)
  "gui_focus_ae",
  "gui_capture_ae_window",
  "gui_mouse_action",
  "gui_keyboard_action",
  "gui_reset_failsafe",
  // Cinema Design Engine local catalog & budget tools
  "ae_request_preview_budget",
  "ae_list_title_templates",
  "ae_get_title_template",
  // Auto-Editing & Media local analysis / data / interchange tools
  "media_ingest",
  "media_index_get",
  "media_cache_status",
  "media_analyze_shots",
  "media_contact_sheet",
  "media_tag_shots",
  "media_transcribe",
  "media_analyze_music",
  "media_loudness",
  "edit_plan_create",
  "edit_plan_get",
  "edit_plan_update",
  "edit_plan_diff",
  "edit_plan_validate",
  "edit_music_fit",
  "edit_export_interchange",
  "edit_export_captions"
]);

const TEST_REF_STYLE_NAME = "__phase4_tmp_ref_style__";

describe("Exhaustive Mocked Dispatcher Suite for Every Registered MCP Tool", () => {
  let tmpRoot: string;
  let tmpHome: string;
  let tmpAeBridgeHome: string;
  let samplePngBuffer: Buffer;
  let sampleRefImagePath: string;
  let sampleModelPath: string;
  let samplePresetPath: string;
  let sampleWavPath: string;
  let blenderRenderDir: string;

  let server: McpServer;
  let client: Client;
  let recordedDispatches: RecordedDispatch[] = [];

  const originalAeBridgeHome = process.env.AE_BRIDGE_HOME;
  const originalAllowRaw = process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS;
  const originalToolsets = process.env.AE_BRIDGE_TOOLSETS;
  const originalRenderConsent = process.env.AE_BRIDGE_RENDER_CONSENT;
  let homedirSpy: ReturnType<typeof vi.spyOn>;
  let httpsGetSpy: ReturnType<typeof vi.spyOn>;

  const registeredTools = collectRegisteredTools();
  const registeredByName = new Map<string, RegisteredToolRecord>(
    registeredTools.map((t) => [t.name, t])
  );

  beforeAll(async () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "ae-all-dispatch-"));
    tmpHome = path.join(tmpRoot, "home");
    tmpAeBridgeHome = path.join(tmpRoot, "ae-bridge-home");
    fs.mkdirSync(tmpHome, { recursive: true });
    fs.mkdirSync(tmpAeBridgeHome, { recursive: true });

    // Isolate AE_BRIDGE_HOME and os.homedir() so nothing ever mutates user home
    process.env.AE_BRIDGE_HOME = tmpAeBridgeHome;
    process.env.AE_BRIDGE_TOOLSETS = "all";
    delete process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS;

    homedirSpy = vi.spyOn(os, "homedir").mockReturnValue(tmpHome);
    httpsGetSpy = vi.spyOn(https, "get").mockImplementation(() => {
      throw new Error("Network access via https.get is forbidden in hermetic tests");
    });

    // Generate a real 64x64 RGBA PNG once for sharp-backed preview/vision/reference tools
    samplePngBuffer = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 4,
        background: { r: 42, g: 120, b: 220, alpha: 1 }
      }
    })
      .png()
      .toBuffer();

    sampleRefImagePath = path.join(tmpRoot, "reference.png");
    fs.writeFileSync(sampleRefImagePath, samplePngBuffer);

    sampleModelPath = path.join(tmpRoot, "asset.glb");
    fs.writeFileSync(sampleModelPath, "glTF-mock-binary", "utf-8");

    samplePresetPath = path.join(tmpRoot, "sample_preset.ffx");
    fs.writeFileSync(samplePresetPath, "MOCK_FFX_PRESET", "utf-8");

    // Generate a valid minimal stereo 16-bit WAV fixture for native PCM audio DSP tests
    sampleWavPath = path.join(tmpRoot, "sample_beat.wav");
    {
      const sr = 22050;
      const frames = 2205;
      const dataSize = frames * 4;
      const wav = Buffer.alloc(44 + dataSize);
      wav.write("RIFF", 0, "ascii");
      wav.writeUInt32LE(36 + dataSize, 4);
      wav.write("WAVE", 8, "ascii");
      wav.write("fmt ", 12, "ascii");
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(2, 22);
      wav.writeUInt32LE(sr, 24);
      wav.writeUInt32LE(sr * 4, 28);
      wav.writeUInt16LE(4, 32);
      wav.writeUInt16LE(16, 34);
      wav.write("data", 36, "ascii");
      wav.writeUInt32LE(dataSize, 40);
      fs.writeFileSync(sampleWavPath, wav);
    }

    // Prepare mock Blender directories & artifacts
    blenderRenderDir = path.join(tmpRoot, "blender-render");
    const colorDir = path.join(blenderRenderDir, "color");
    const depthDir = path.join(blenderRenderDir, "depth");
    fs.mkdirSync(colorDir, { recursive: true });
    fs.mkdirSync(depthDir, { recursive: true });
    fs.writeFileSync(path.join(colorDir, "0001.png"), samplePngBuffer);
    fs.writeFileSync(path.join(depthDir, "0001.png"), samplePngBuffer);
    fs.writeFileSync(
      path.join(blenderRenderDir, "camera.json"),
      JSON.stringify({ fps: 30, frames: [{ frame: 1, position: [0, 0, -500] }] }),
      "utf-8"
    );

    const previewPngPath = path.join(blenderRenderDir, "preview.png");
    fs.writeFileSync(previewPngPath, samplePngBuffer);

    const hdriDir = path.join(tmpAeBridgeHome, "hdri");
    const rendersDir = path.join(tmpAeBridgeHome, "blender-renders");
    const tmpStylesDir = path.join(tmpRoot, "styles");
    fs.mkdirSync(hdriDir, { recursive: true });
    fs.mkdirSync(rendersDir, { recursive: true });
    fs.mkdirSync(tmpStylesDir, { recursive: true });
    fs.writeFileSync(path.join(hdriDir, "cached_studio_1k.hdr"), "MOCK_HDRI", "utf-8");

    // Copy built-in style packs into isolated temp styles dir so ae_create_style_from_reference never mutates repo/styles
    const repoStylesDir = path.resolve(__dirname, "../../styles");
    for (const file of fs.readdirSync(repoStylesDir)) {
      if (file.endsWith(".json")) {
        fs.copyFileSync(path.join(repoStylesDir, file), path.join(tmpStylesDir, file));
      }
    }

    // Pre-seed a valid CutPlan (v1 + v2) inside tmpAeBridgeHome/edits/mock_plan_1 for edit_* / ae_edit_* tests
    {
      const planDir = path.join(tmpAeBridgeHome, "edits", "mock_plan_1");
      fs.mkdirSync(planDir, { recursive: true });
      const basePlan = {
        id: "mock_plan_1",
        name: "Mock Auto Edit",
        fps: 24,
        resolution: [1920, 1080],
        aspect: "16:9",
        duration: 6,
        targetDuration: 6,
        strategy: "highlightReel",
        tracks: [
          {
            id: "V1",
            kind: "video",
            role: "A-roll",
            clips: [
              {
                id: "clip_1",
                track: "V1",
                mediaRef: { file: sampleRefImagePath, shotId: "s1", dHash: "0123456789abcdef", shotScore: 88, meanLab: [50, 2, -3] },
                sourceIn: 0,
                sourceOut: 3,
                recordIn: 0,
                speed: 1,
                locked: false,
                reason: "Opening hero shot"
              },
              {
                id: "clip_2",
                track: "V1",
                mediaRef: { file: sampleRefImagePath, shotId: "s2", dHash: "fedcba9876543210", shotScore: 90, meanLab: [52, 1, -2] },
                sourceIn: 0,
                sourceOut: 3,
                recordIn: 3,
                speed: 1,
                locked: false,
                reason: "Closing hero shot"
              }
            ]
          },
          { id: "V2", kind: "video", role: "B-roll", clips: [] },
          { id: "V3", kind: "video", role: "Titles", clips: [] },
          {
            id: "V4",
            kind: "video",
            role: "Captions",
            clips: [
              {
                id: "cap_1",
                track: "V4",
                mediaRef: { file: "virtual://caption" },
                sourceIn: 0,
                sourceOut: 2,
                recordIn: 0.5,
                speed: 1,
                locked: false,
                caption: { text: "Hello auto edit", style: "subtitle" },
                reason: "Sample subtitle"
              }
            ]
          },
          { id: "A1", kind: "audio", role: "Dialogue", clips: [] },
          {
            id: "A2",
            kind: "audio",
            role: "Music",
            clips: [
              {
                id: "a2_music_1",
                track: "A2",
                mediaRef: { file: sampleWavPath },
                sourceIn: 0,
                sourceOut: 6,
                recordIn: 0,
                speed: 1,
                locked: false,
                reason: "Music bed"
              }
            ]
          },
          { id: "A3", kind: "audio", role: "SFX", clips: [] },
          { id: "A4", kind: "audio", role: "Room Tone", clips: [] }
        ],
        markers: [],
        version: 1,
        history: [{ version: 1, timestamp: new Date().toISOString(), summary: "Seed v1" }]
      };
      fs.writeFileSync(path.join(planDir, "v1.json"), JSON.stringify(basePlan, null, 2), "utf-8");
    }

    mockState.blenderPreviewPath = previewPngPath;
    mockState.blenderOutputDir = blenderRenderDir;
    mockState.fakeBlenderExe = path.join(tmpRoot, "mock-blender.exe");
    mockState.hdriDir = hdriDir;
    mockState.rendersDir = rendersDir;
    mockState.stylesDir = tmpStylesDir;

    // Install mocked callAE dispatcher returning realistic structured payloads
    // and materializing sample PNG files whenever a tool requests frame renders.
    setCallDispatcher(async (method: string, params: object, options?: unknown) => {
      recordedDispatches.push({ method, params, options });
      const p = (params ?? {}) as Record<string, any>;

      if (method === "ae_preview_frame" || method === "ae_preview_layer_isolated") {
        if (typeof p.outputPath === "string") {
          fs.mkdirSync(path.dirname(p.outputPath), { recursive: true });
          fs.writeFileSync(p.outputPath, samplePngBuffer);
        }
        return {
          compName: "MockComp",
          compId: 1,
          layerName: "MockLayer",
          layerIndex: 1,
          time: p.time ?? 0,
          width: 64,
          height: 64,
          outputPath: p.outputPath ?? "",
          method: "saveFrameToPng"
        };
      }

      if (method === "ae_sample_asset_frames" && Array.isArray(p.samples)) {
        for (const s of p.samples) {
          if (typeof s?.outputPath === "string") {
            fs.mkdirSync(path.dirname(s.outputPath), { recursive: true });
            fs.writeFileSync(s.outputPath, samplePngBuffer);
          }
        }
        return { sampled: p.samples.length };
      }

      if (method === "ae_analyze_assets") {
        return {
          totalAssets: 1,
          assets: [
            {
              id: 1,
              name: "Clip_01.mp4",
              kind: "video",
              duration: 2.0,
              width: 64,
              height: 64,
              frameRate: 30,
              hasAudio: true,
              hasVideo: true,
              midTime: 1.0,
              filePath: "/mock/Clip_01.mp4"
            }
          ]
        };
      }

      if (method === "getComp") {
        return {
          id: 1,
          name: "MockComp",
          width: 1920,
          height: 1080,
          duration: 1.0,
          frameRate: 30,
          workAreaStart: 0,
          workAreaDuration: 1.0
        };
      }

      if (method === "ae_project_status") {
        return {
          path: path.join(tmpRoot, "mock.aep").replace(/\\/g, "/"),
          name: "mock.aep",
          dirty: false,
          compCount: 1,
          footageCount: 1,
          folderCount: 1,
          aeVersion: "24.0"
        };
      }

      if (method === "ae_generate_versions") {
        return {
          folder: "Versions",
          folderId: 10,
          totalGenerated: 1,
          versions: [{ compId: 11, compName: "MockComp_v1", suffix: "v1" }]
        };
      }

      if (method === "ae_audit_comp") {
        return {
          compId: 1,
          compName: "MockComp",
          width: 1920,
          height: 1080,
          duration: 10,
          frameRate: 24,
          resolutionFactor: [1, 1],
          draft3d: false,
          layers: []
        };
      }

      if (method === "ae_design_snapshot") {
        return {
          compId: 1,
          compName: "MockTitleComp",
          width: 1920,
          height: 1080,
          fps: 24,
          duration: 6,
          backgroundColor: "#090A0D",
          layers: [
            {
              index: 1,
              name: "TITLE::title",
              type: "text",
              role: "title",
              enabled: true,
              inPoint: 0,
              outPoint: 6,
              text: "NATH",
              font: "Cinzel-Regular",
              fontFamily: "Cinzel",
              fontStyle: "Regular",
              fontSize: 120,
              tracking: 240,
              leading: 128,
              fillColor: "#F5F7FA",
              kerningMode: "optical",
              bounds: { left: 660, top: 470, width: 600, height: 140 },
              hasLinearSpatialKeyframes: false,
              entranceDuration: 0.8,
              holdDuration: 4.4,
              exitDuration: 0.6,
              holdScaleDriftPct: 1.5,
              effects: []
            }
          ]
        };
      }

      if (method === "ae_build_title_spec") {
        return {
          compId: 1,
          compName: p.compName || "MockTitleComp",
          width: 1920,
          height: 1080,
          duration: 6,
          fps: 24,
          specHash: p.specHash || "deadbeef",
          layers: [],
          verified: { ok: true, checked: 1, mismatches: [] }
        };
      }

      if (method === "ae_assemble_edit_chunk") {
        return {
          compId: 2,
          compName: p.compName || "Mock Auto Edit",
          duration: p.duration || 6,
          fps: p.fps || 24,
          placedCount: Array.isArray(p.clips) ? p.clips.length : 0,
          removedCount: 0,
          placed: [],
          verified: { ok: true, checked: 2, mismatches: [] }
        };
      }

      if (method === "ae_edit_snapshot") {
        return {
          compId: 2,
          compName: "Mock Auto Edit",
          width: 1920,
          height: 1080,
          fps: 24,
          duration: 6,
          totalLayers: 2,
          assembledClips: [
            { clipId: "clip_1", track: "V1", planVersion: 1, layerIndex: 1, layerName: "V1::clip_1", enabled: true, inPoint: 0, outPoint: 3, startTime: 0 },
            { clipId: "clip_2", track: "V1", planVersion: 1, layerIndex: 2, layerName: "V1::clip_2", enabled: true, inPoint: 3, outPoint: 6, startTime: 3 }
          ]
        };
      }

      if (method === "ae_apply_edit_polish") {
        return {
          compId: 2,
          compName: "Mock Auto Edit",
          kind: p.kind || "polish",
          appliedCount: Array.isArray(p.ops) ? p.ops.length : 0,
          applied: [],
          verified: { ok: true, checked: 1, mismatches: [] }
        };
      }

      return { ok: true, method, receivedKeys: Object.keys(p) };
    });

    // Disable render-consent gate strictly inside the exhaustive mocked fixture dispatcher
    // (real consent enforcement is tested exhaustively in test/v22-consent-qa-reliability.test.ts)
    process.env.AE_BRIDGE_RENDER_CONSENT = "off";

    // Register every tool on a real McpServer exposed over InMemoryTransport
    server = new McpServer({ name: "ae-bridge-all-dispatch-test", version: "2.2.0" });
    const surface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "all" });
    const filtered = createToolSurfaceFilter(server, surface);
    for (const mod of TOOL_MODULES) {
      mod.register(filtered);
    }

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "all-dispatch-client", version: "1.0.0" }, { capabilities: {} });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  beforeEach(() => {
    recordedDispatches = [];
  });

  afterAll(async () => {
    setCallDispatcher(null);
    await client?.close();
    homedirSpy?.mockRestore();
    httpsGetSpy?.mockRestore();

    if (originalAeBridgeHome !== undefined) {
      process.env.AE_BRIDGE_HOME = originalAeBridgeHome;
    } else {
      delete process.env.AE_BRIDGE_HOME;
    }

    if (originalAllowRaw !== undefined) {
      process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS = originalAllowRaw;
    } else {
      delete process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS;
    }
    if (originalRenderConsent !== undefined) {
      process.env.AE_BRIDGE_RENDER_CONSENT = originalRenderConsent;
    } else {
      delete process.env.AE_BRIDGE_RENDER_CONSENT;
    }

    if (originalToolsets !== undefined) {
      process.env.AE_BRIDGE_TOOLSETS = originalToolsets;
    } else {
      delete process.env.AE_BRIDGE_TOOLSETS;
    }

    // Remove any temporary style JSON created by ae_create_style_from_reference
    try {
      const tmpStyleFile = path.join(getStylesDir(), `${TEST_REF_STYLE_NAME}.json`);
      if (fs.existsSync(tmpStyleFile)) {
        fs.unlinkSync(tmpStyleFile);
      }
    } catch {}

    try {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    } catch {}
  });

  function buildInputForTool(record: RegisteredToolRecord): Record<string, unknown> {
    const minimalSceneSpec = {
      frames: { start: 1, end: 10, fps: 30 },
      resolution: [640, 360],
      engine: "eevee",
      quality: "preview",
      lighting: "studioDramatic",
      objects: [
        {
          id: "Hero_Cube",
          kind: "primitive",
          params: { primitive: "cube" }
        }
      ],
      camera: { lens: 50, sensorWidth: 36, move: "pushIn", curve: "smooth" }
    };

    const overrides: Record<string, Record<string, unknown>> = {
      ae_transcribe_audio: {
        rawTranscript: "1\n00:00:00,500 --> 00:00:02,000\nHello AE Bridge"
      },
      ae_analyze_audio_pcm: {
        filePath: sampleWavPath,
        applyMarkers: false
      },
      ae_generate_sfx: {
        type: "hit",
        duration: 0.2,
        outputDir: path.join(tmpRoot, "sfx")
      },
      ae_spot_sfx: {
        autoDetect: false,
        cues: [{ time: 1.0, type: "hit", levelDb: -6 }],
        outputDir: path.join(tmpRoot, "sfx")
      },
      ae_batch_csv_replace: {
        csvData: "id,Title,Accent\nv1,Hello,#FF0000\nv2,World,#00FF00"
      },
      ae_get_recipe: { name: "youtubeIntro" },
      ae_run_recipe: { name: "youtubeIntro" },
      ae_direct: {
        brief: "Create a 15s cinematic highlight reel",
        name: "DispatchSmoke",
        assembleInAe: false
      },
      ae_get_project_memory: {},
      ae_set_active_style: { name: "minimalPremium" },
      ae_analyze_reference: { imagePath: sampleRefImagePath },
      ae_compare_to_reference: { imagePath: sampleRefImagePath, time: 0 },
      ae_create_style_from_reference: {
        imagePath: sampleRefImagePath,
        name: TEST_REF_STYLE_NAME
      },
      ae_import_blender_render: { folder: blenderRenderDir },
      ae_import_3d_asset: { filePath: sampleModelPath, renderMode: "ae_native" },
      ae_setup_hdri_lighting: { preset: "cached_studio", intensity: 110 },
      blender_hdri_fetch: { name: "cached_studio" },
      blender_set_path: { path: mockState.fakeBlenderExe },
      blender_job_status: { jobId: "mock-blender-job-1" },
      blender_cancel_job: { jobId: "mock-blender-job-1" },
      blender_preview: { spec: minimalSceneSpec, frame: 1 },
      blender_render: { spec: minimalSceneSpec },
      blender_save_blend: {
        spec: minimalSceneSpec,
        path: path.join(tmpRoot, "saved.blend")
      },
      ae_render_job_status: { jobId: "mock-render-job-1" },
      ae_render_job_cancel: { jobId: "mock-render-job-1" },
      ae_render_status: { outputPath: path.join(tmpRoot, "pending_render.mp4") },
      ae_render: {
        preset: "mp4High",
        outputPath: path.join(tmpRoot, "rendered.mp4"),
        mode: "ame"
      },
      ae_export_frame: {
        outputPath: path.join(tmpRoot, "exported_frame.png"),
        format: "png"
      },
      ae_export_gif: {
        fps: 2,
        width: 120,
        outputPath: path.join(tmpRoot, "exported.gif")
      },
      ae_export_lottie: {
        outputPath: path.join(tmpRoot, "exported.lottie.json"),
        pretty: false
      },
      ae_import_layered: {
        filePath: sampleRefImagePath,
        importAs: "compCroppedLayers"
      },
      ae_match_color: {
        targetLayerRef: { index: 1 },
        referenceImagePath: sampleRefImagePath,
        strength: 0.8,
        dryRun: true
      },
      ae_key_screen: {
        layerRef: { index: 1 },
        screenColor: "green",
        despill: true
      },
      ae_add_light_wrap: {
        foregroundLayerRef: { index: 1 },
        backgroundLayerRef: { index: 2 },
        intensity: 40
      },
      ae_add_audio_effect: {
        layerRef: { index: 1 },
        preset: "voiceBroadcast"
      },
      ae_loop_property: {
        layerRef: { index: 1 },
        path: "position",
        direction: "out",
        type: "pingpong"
      },
      ae_add_shape_gradient: {
        layerRef: { index: 1 },
        target: "fill",
        gradientType: "linear"
      },
      ae_create_parallax_scene: {
        zNear: -200,
        zFar: 800,
        cameraMove: "pushIn"
      },
      ae_export_mogrt: { outputPath: path.join(tmpRoot, "template.mogrt") },
      ae_render_mogrt: { outputPath: path.join(tmpRoot, "template2.mogrt") },
      ae_save_project: { path: path.join(tmpRoot, "saved_proj.aep") },
      ae_open_project: { path: path.join(tmpRoot, "saved_proj.aep"), force: true },
      ae_contact_sheet: { count: 2, columns: 2, maxWidth: 256 },
      ae_preview_clip: { itemId: 1, count: 2 },
      ae_measure_comp: { sampleCount: 2 },
      ae_preview_motion: { frameCount: 4, thumbWidth: 160, format: "strip", includeImage: false },
      ae_auto_expose_3d: { profile: "darkCinematic", maxIterations: 1, dryRun: true },
      ae_build_storyboard: {
        storyboard: {
          title: "Hermetic Test Storyboard",
          scenes: [
            {
              type: "title",
              duration: 2,
              content: { text: "Hello World" }
            }
          ]
        }
      },
      ae_execute_extendscript: {
        code: "1 + 1"
      },
      ae_set_layer_style: {
        layerRef: { index: 1 },
        style: "dropShadow",
        enabled: true
      },
      ae_apply_preset: {
        layerRef: { index: 1 },
        presetPath: samplePresetPath
      },
      ae_apply_studio_preset: {
        layerRef: { index: 1 },
        preset: "neonTubeGlow",
        intensity: 1.0
      },
      ae_save_component: {
        name: "testSavedComponent",
        description: "Hermetic test component"
      },
      ae_insert_component: {
        name: "hudCallout",
        overrides: { LABEL: "TEST", VALUE: "100%" }
      },
      ae_update_effect: {
        layerRef: { index: 1 },
        effect: 1,
        enabled: true
      },
      ae_set_spatial_keyframe: {
        layerRef: { index: 1 },
        path: "position",
        keyIndex: 1,
        autoBezier: true
      },
      ae_set_expression: {
        layerRef: { index: 1 },
        path: "opacity",
        expression: "100"
      },
      ae_set_dropdown_items: {
        layerRef: { index: 1 },
        control: "Dropdown Control",
        items: ["Option A", "Option B"]
      },
      ae_set_3d_geometry: {
        layerRef: { index: 1 },
        extrusionDepth: 20
      },
      ae_set_audio_level: {
        layerRef: { index: 1 },
        levelDb: -6
      },
      ae_remove_markers: {
        all: true,
        confirm: true
      },
      ae_set_project_color_settings: {
        bitsPerChannel: 16
      },
      ae_manage_project_item: {
        action: "createFolder",
        name: "MockFolder"
      },
      ae_set_proxy: {
        itemId: 1,
        action: "clear"
      },
      ae_manage_render_queue: {
        action: "setQueued",
        itemIndex: 1,
        queued: true
      },
      ae_add_to_essential_graphics: {
        layerRef: { index: 1 },
        path: "opacity"
      },
      ae_set_essential_property: {
        layerRef: { index: 1 },
        propertyIndex: 1,
        value: 50
      },
      ae_remove_mask: {
        layerRef: { index: 1 },
        maskRef: 1,
        confirm: true
      },
      ae_cleanup_project: {
        action: "consolidate"
      },
      ae_close_project: {
        saveMode: "save"
      },
      ae_compare_frames: {
        timeA: 0,
        timeB: 0.5
      },
      ae_request_preview_budget: {
        compRef: { compName: "MockTitleComp" },
        maxFrames: 12,
        expiresInMinutes: 20,
        purpose: "Art-direct mock title",
        confirm: true
      },
      ae_get_title_template: {
        templateId: "prestigeDrama"
      },
      ae_design_title: {
        text: "NATH",
        subtitle: "A MOTION PICTURE",
        templateId: "epicTrailerMetal"
      },
      ae_title_variants: {
        text: "NATH",
        count: 2,
        contactSheet: false
      },
      ae_apply_choreography: {
        preset: "trackingIn",
        timing: "auto"
      },
      ae_art_direct_score: {
        sampleFrames: 2,
        includeContactSheet: false
      },
      ae_art_direct_iterate: {
        domOnly: true,
        maxIterations: 2
      },
      media_ingest: {
        files: [sampleRefImagePath, sampleWavPath],
        importToAE: false
      },
      media_cache_status: {
        action: "status"
      },
      media_analyze_shots: {
        files: [sampleRefImagePath]
      },
      media_contact_sheet: {
        includeImage: false
      },
      media_tag_shots: {
        tags: [{ shotId: "s1", keywords: ["hero"], usable: true }]
      },
      media_transcribe: {
        rawTranscript: "1\n00:00:00,200 --> 00:00:02,000\nHello auto editor"
      },
      media_analyze_music: {
        file: sampleWavPath
      },
      media_loudness: {
        file: sampleWavPath
      },
      edit_plan_create: {
        strategy: "talkingHead",
        name: "Dispatch Talking Head",
        targetDuration: 10
      },
      edit_plan_get: {
        planId: "mock_plan_1"
      },
      edit_plan_update: {
        planId: "mock_plan_1",
        ops: [{ op: "lock", clipId: "clip_1", locked: false }]
      },
      edit_plan_diff: {
        planId: "mock_plan_1",
        fromVersion: 1,
        toVersion: 1
      },
      edit_plan_validate: {
        planId: "mock_plan_1"
      },
      edit_music_fit: {
        musicAnalysis: {
          filePath: sampleWavPath,
          duration: 16,
          sampleRate: 22050,
          bpm: 120,
          bpmConfidence: 0.9,
          timeSignature: "4/4",
          beats: [],
          downbeats: [0, 2, 4, 6, 8, 10, 12, 14, 16],
          sections: [{ label: "drop", start: 4, end: 12, startBeatIndex: 8, endBeatIndex: 24, meanEnergy: 0.9 }],
          hitPoints: [],
          energyCurve: []
        },
        targetDuration: 10
      },
      edit_export_interchange: {
        planId: "mock_plan_1",
        formats: ["otio", "xmeml", "fcpxml", "edl", "srt", "vtt"],
        outputDir: path.join(tmpRoot, "interchange")
      },
      edit_export_captions: {
        planId: "mock_plan_1",
        formats: ["srt", "vtt"],
        outputDir: path.join(tmpRoot, "captions")
      },
      ae_assemble_edit: {
        planId: "mock_plan_1",
        mode: "full"
      },
      ae_edit_audit: {
        planId: "mock_plan_1"
      },
      ae_edit_color_continuity: {
        planId: "mock_plan_1"
      },
      ae_edit_audio_mix: {
        planId: "mock_plan_1",
        target: "youtube"
      },
      ae_edit_captions: {
        planId: "mock_plan_1",
        style: "subtitle"
      },
      ae_edit_reframe: {
        planId: "mock_plan_1",
        aspects: ["9:16"]
      }
    };

    if (record.name in overrides) {
      return overrides[record.name];
    }

    return generateValidToolInput(record);
  }

  it("dynamically dispatches EVERY registered MCP tool with valid inputs and verifies result & dispatcher invariants", async () => {
    const listed = await client.listTools();
    const listedNames = listed.tools.map((t) => t.name);

    expect(listedNames.length).toBeGreaterThanOrEqual(186);
    expect(listedNames.length).toBe(registeredTools.length);

    let bridgeBackedCount = 0;
    let localOnlyCount = 0;

    for (const toolName of listedNames) {
      const record = registeredByName.get(toolName);
      expect(record, `Tool '${toolName}' missing from collected registry`).toBeDefined();

      recordedDispatches = [];
      const args = buildInputForTool(record!);

      // Sanity check input conforms to Zod schema before dispatch
      const parseCheck = record!.zodObject.safeParse(args);
      expect(
        parseCheck.success,
        `Prepared fixture for '${toolName}' failed Zod schema: ${
          parseCheck.success ? "" : JSON.stringify(parseCheck.error.issues)
        }`
      ).toBe(true);

      const res = await client.callTool({
        name: toolName,
        arguments: args
      });

      // 1. Valid MCP tool result shape, never unhandled exception or error
      expect(res, `Tool '${toolName}' returned empty response`).toBeDefined();
      expect(
        res.isError,
        `Tool '${toolName}' returned isError=true: ${JSON.stringify(res.content)}`
      ).toBeFalsy();
      expect(Array.isArray(res.content), `Tool '${toolName}' content must be an array`).toBe(true);
      const content = res.content as Array<Record<string, any>>;
      expect(content.length, `Tool '${toolName}' returned empty content array`).toBeGreaterThan(0);

      for (const item of content) {
        if (item.type === "text") {
          expect(typeof item.text, `Tool '${toolName}' text block must be string`).toBe("string");
          expect(item.text.trim().length, `Tool '${toolName}' returned empty text`).toBeGreaterThan(0);
          expect(
            () => JSON.parse(item.text),
            `Tool '${toolName}' returned non-JSON text: ${item.text.slice(0, 120)}`
          ).not.toThrow();
        } else if (item.type === "image") {
          expect(typeof item.data, `Tool '${toolName}' image data must be base64 string`).toBe("string");
          expect(item.data.length, `Tool '${toolName}' image data must be non-empty`).toBeGreaterThan(20);
          expect(item.mimeType).toMatch(/^image\/(png|jpeg|webp)$/);
        } else {
          throw new Error(`Tool '${toolName}' returned unexpected content type '${item.type}'`);
        }
      }

      // 2. Dispatcher invariants for bridge-backed tools
      if (recordedDispatches.length > 0) {
        bridgeBackedCount++;
        for (const call of recordedDispatches) {
          // Fixed method identifier (no raw script string concatenation)
          expect(
            call.method,
            `Tool '${toolName}' dispatched invalid method name '${call.method}'`
          ).toMatch(/^[a-zA-Z0-9_]+$/);

          // Plain JSON-serializable params object
          expect(
            typeof call.params === "object" && call.params !== null && !Array.isArray(call.params),
            `Tool '${toolName}' dispatched non-object params`
          ).toBe(true);

          const roundTripped = JSON.parse(JSON.stringify(call.params));
          expect(typeof roundTripped).toBe("object");

          // Only ae_execute_extendscript may invoke executeScript or pass raw ExtendScript snippets
          if (toolName !== "ae_execute_extendscript") {
            expect(
              call.method,
              `Tool '${toolName}' must not dispatch executeScript`
            ).not.toBe("executeScript");
            const serialized = JSON.stringify(call.params);
            expect(serialized).not.toContain("app.beginUndoGroup");
            expect(serialized).not.toContain("app.project.");
          }
        }
      } else {
        localOnlyCount++;
        expect(
          LOCAL_ONLY_TOOLS.has(toolName),
          `Tool '${toolName}' did not call callAE() and is not listed in LOCAL_ONLY_TOOLS`
        ).toBe(true);
      }
    }

    expect(bridgeBackedCount).toBeGreaterThan(140);
    expect(localOnlyCount).toBeGreaterThan(20);
    expect(bridgeBackedCount + localOnlyCount).toBe(listedNames.length);
  }, 30000);

  describe("ae_execute_extendscript AE_BRIDGE_ALLOW_RAW_SCRIPTS gating", () => {
    it("allows raw ExtendScript dispatch when AE_BRIDGE_ALLOW_RAW_SCRIPTS is unset", async () => {
      delete process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS;
      recordedDispatches = [];

      const res = await client.callTool({
        name: "ae_execute_extendscript",
        arguments: { code: "app.version" }
      });

      expect(res.isError).toBeFalsy();
      expect(recordedDispatches.length).toBe(1);
      expect(recordedDispatches[0].method).toBe("executeScript");
      expect(recordedDispatches[0].params).toEqual({ code: "app.version" });
    });

    it("allows raw ExtendScript dispatch when AE_BRIDGE_ALLOW_RAW_SCRIPTS='true'", async () => {
      process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS = "true";
      recordedDispatches = [];

      const res = await client.callTool({
        name: "ae_execute_extendscript",
        arguments: { code: "1 + 2" }
      });

      expect(res.isError).toBeFalsy();
      expect(recordedDispatches.length).toBe(1);
      expect(recordedDispatches[0].method).toBe("executeScript");
      expect(recordedDispatches[0].params).toEqual({ code: "1 + 2" });
    });

    it("blocks raw ExtendScript dispatch when AE_BRIDGE_ALLOW_RAW_SCRIPTS='false'", async () => {
      process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS = "false";
      recordedDispatches = [];

      const res = await client.callTool({
        name: "ae_execute_extendscript",
        arguments: { code: "app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES)" }
      });

      expect(res.isError).toBe(true);
      expect(recordedDispatches.length).toBe(0);
      const text = (res.content as any)[0].text;
      expect(text).toContain("AE_BRIDGE_ALLOW_RAW_SCRIPTS=false");
    });
  });

  describe("Additional hermetic branch coverage for dual-mode local/bridge tools", () => {
    it("exercises ae_import_3d_asset in blender mode without spawning real processes", async () => {
      const res = await client.callTool({
        name: "ae_import_3d_asset",
        arguments: { filePath: sampleModelPath, renderMode: "blender", frames: 10 }
      });
      expect(res.isError).toBeFalsy();
      const payload = JSON.parse((res.content as any)[0].text);
      expect(payload.mode).toBe("blender");
      expect(payload.jobId).toBe("mock-blender-job-1");
    });

    it("exercises blender_hdri_fetch listing mode without hitting network", async () => {
      const res = await client.callTool({
        name: "blender_hdri_fetch",
        arguments: {}
      });
      expect(res.isError).toBeFalsy();
      const payload = JSON.parse((res.content as any)[0].text);
      expect(payload.downloadedHdris).toContain("cached_studio_1k.hdr");
      expect(httpsGetSpy).not.toHaveBeenCalled();
    });
  });
});
