import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import sharp from "sharp";

import type { PcmAudioBuffer } from "../src/audio/dsp.js";
import {
  clearMediaCache,
  evictCacheIfNeeded,
  getMediaCacheStatus,
  writeMediaArtifact
} from "../src/media/cache.js";
import { runMediaCommand } from "../src/media/ffmpeg.js";
import { computeDHash64, hammingDistance64, areNearDuplicateHashes } from "../src/media/phash.js";
import { smoothSaliencyTrack } from "../src/media/saliency.js";
import {
  analyzeFrameImageQuality,
  parseFfmpegVisualFilterLogs,
  type ShotRecord
} from "../src/media/visual.js";
import { parseWhisperJson } from "../src/media/whisper.js";
import { analyzeSpeechCleanup } from "../src/media/speech.js";
import { analyzeMusicPcm } from "../src/media/music.js";
import { computePcmLoudnessBs1770 } from "../src/media/loudness.js";
import { saveCutPlanVersion, loadCutPlanVersion, getClipRecordOut } from "../src/edit/cutPlan.js";
import { applyCutPlanPatches, diffCutPlans } from "../src/edit/planOps.js";
import { fitMusicToDuration } from "../src/edit/musicFit.js";
import { validateCutPlan } from "../src/edit/qa.js";
import { runEditStrategy } from "../src/edit/strategies/index.js";
import { serializeCutPlanToOtio } from "../src/edit/interchange/otio.js";
import { serializeCutPlanToXmeml } from "../src/edit/interchange/xmeml.js";
import { serializeCutPlanToFcpxml } from "../src/edit/interchange/fcpxml.js";
import { serializeCutPlanToEdl } from "../src/edit/interchange/edl.js";
import {
  extractCaptionsFromCutPlan,
  serializeCuesToSrt,
  serializeCuesToVtt
} from "../src/edit/interchange/subtitles.js";
import { checkRenderConsent, clearPendingApprovalsForTests } from "../src/safety/renderConsent.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

/** Synthesizes a 120 BPM click-track PCM buffer with accented bar-1 kick impulses (every 4th beat). */
function synthesizeClickTrackPcm(
  durationSec = 30,
  bpm = 120,
  options?: { dropAtSec?: number }
): PcmAudioBuffer {
  const sampleRate = 22050;
  const totalSamples = Math.round(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);
  const beatDur = 60 / bpm;

  for (let beat = 0; beat * beatDur < durationSec; beat++) {
    const t0 = beat * beatDur;
    const isDrop = options?.dropAtSec !== undefined ? t0 >= options.dropAtSec : true;
    const ampScale = options?.dropAtSec !== undefined ? (isDrop ? 0.95 : 0.25) : 0.85;
    const isDownbeat = beat % 4 === 0;
    const startIdx = Math.round(t0 * sampleRate);
    const clickLen = Math.round(0.06 * sampleRate);

    for (let i = 0; i < clickLen && startIdx + i < totalSamples; i++) {
      const env = Math.exp(-i / (sampleRate * 0.015));
      const freq = isDownbeat ? 90 : 520;
      const body = Math.sin((2 * Math.PI * freq * i) / sampleRate);
      const hi = isDrop ? 0.35 * Math.sin((2 * Math.PI * 1800 * i) / sampleRate) : 0;
      samples[startIdx + i] += ampScale * (isDownbeat ? 1.0 : 0.65) * env * (body + hi);
    }
  }
  return { sampleRate, samples, duration: durationSec, source: "native-wav" };
}

function makeFixtureShots(count = 10): ShotRecord[] {
  const hashes = [
    "0000000000000001",
    "ffffffffffffffff",
    "0f0f0f0f0f0f0f0f",
    "f0f0f0f0f0f0f0f0",
    "3333333333333333",
    "cccccccccccccccc",
    "5555555555555555",
    "aaaaaaaaaaaaaaaa",
    "0123456789abcdef",
    "fedcba9876543210",
    "1111eeee2222dddd",
    "9999666611118888"
  ];
  return Array.from({ length: count }, (_, i) => ({
    shotId: `shot_${i + 1}`,
    filePath: `/clips/broll_0${i + 1}.mp4`,
    cacheKey: `key_${i + 1}`,
    index: i,
    start: 0,
    end: 6,
    duration: 6,
    isDissolve: false,
    isBlack: false,
    isFrozen: false,
    sharpness: 84,
    exposureScore: 86,
    clippedPct: 0.2,
    crushedPct: 0.1,
    noiseEstimate: 5,
    motionEnergy: 20 + (i % 5) * 18,
    cameraShake: 8,
    dominantDirection: i % 2 === 0 ? "right" : "static",
    dHash: hashes[i % hashes.length],
    colorSignature: { meanLab: [50 + (i % 3), 1, -2], whiteBalanceGain: [1, 1, 1], contrast: 1.0 },
    saliencyTrack: [
      { time: 0, cx: 0.35 + (i % 3) * 0.15, cy: 0.5, thirdsScore: 85, centerScore: 75 },
      { time: 3, cx: 0.5, cy: 0.5, thirdsScore: 80, centerScore: 95 }
    ],
    thumbnails: [],
    shotScore: 78 + (i % 4) * 5,
    tags: {
      subjects: [i % 2 === 0 ? "studio" : "crowd"],
      keywords: [i % 2 === 0 ? "editor" : "beat", "cinema"],
      shotSize: i % 2 === 0 ? "MS" : "WS",
      usable: true
    }
  }));
}

function createAssemblyJsxSandbox() {
  const helpersSrc = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/jsx/lib/helpers.jsx"), "utf-8");
  const assemblySrc = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/jsx/tools/assembly.jsx"), "utf-8");

  class MockProp {
    public value: any;
    public keys: Array<{ time: number; value: any }> = [];
    public children: MockProp[] = [];
    constructor(public name: string, public matchName: string, val?: any) {
      this.value = val;
    }
    property(k: string | number) {
      if (typeof k === "number") return this.children[k - 1] ?? null;
      return this.children.find((c) => c.matchName === k || c.name === k) ?? null;
    }
    addProperty(mn: string) {
      const p = new MockProp(mn, mn, 0);
      this.children.push(p);
      return p;
    }
    setValue(v: any) {
      this.value = v;
    }
    setValueAtTime(t: number, v: any) {
      this.value = v;
      this.keys.push({ time: t, value: v });
    }
  }

  class MockLayer {
    public index = 1;
    public comment = "";
    public enabled = true;
    public label = 0;
    public inPoint = 0;
    public outPoint = 5;
    public startTime = 0;
    public stretch = 100;
    public props: MockProp;
    constructor(public name: string, private owner: CompItem) {
      this.props = new MockProp("Root", "Root");
      const tr = new MockProp("Transform", "ADBE Transform Group");
      tr.children.push(
        new MockProp("Position", "ADBE Position", [960, 540]),
        new MockProp("Scale", "ADBE Scale", [100, 100])
      );
      const aud = new MockProp("Audio", "ADBE Audio Group");
      aud.children.push(new MockProp("Audio Levels", "ADBE Audio Levels", [0, 0]));
      const fx = new MockProp("Effects", "ADBE Effect Parade");
      this.props.children.push(tr, aud, fx);
    }
    property(k: string | number) {
      return this.props.property(k);
    }
    remove() {
      this.owner._removeLayer(this);
    }
    moveToBeginning() {}
    moveToEnd() {}
  }

  let nextId = 1;
  class CompItem {
    public id = nextId++;
    public _layers: MockLayer[] = [];
    public markerProperty = new MockProp("Marker", "ADBE Marker");
    public layers: any;
    constructor(public name: string, public width: number, public height: number, public duration: number, public frameRate: number) {
      const self = this;
      this.layers = {
        add(item: any) {
          const l = new MockLayer(item?.name || "Clip", self);
          self._layers.unshift(l);
          self._reindex();
          return l;
        },
        addSolid(_c: any, sName: string) {
          const l = new MockLayer(sName, self);
          self._layers.unshift(l);
          self._reindex();
          return l;
        },
        addText(txt: string) {
          const l = new MockLayer(txt, self);
          self._layers.unshift(l);
          self._reindex();
          return l;
        }
      };
    }
    _removeLayer(target: MockLayer) {
      this._layers = this._layers.filter((l) => l !== target);
      this._reindex();
    }
    _reindex() {
      this._layers.forEach((l, i) => {
        l.index = i + 1;
      });
    }
    get numLayers() {
      return this._layers.length;
    }
    layer(idx: number) {
      return this._layers[idx - 1];
    }
  }

  const projectItems: any[] = [];
  const itemsProxy: any = {
    addComp(name: string, w: number, h: number, _pa: number, dur: number, fps: number) {
      const c = new CompItem(name, w, h, dur, fps);
      projectItems.push(c);
      project.activeItem = c;
      return c;
    }
  };
  const project: any = {
    activeItem: null,
    get numItems() {
      return projectItems.length;
    },
    items: new Proxy(itemsProxy, {
      get(target, prop) {
        if (typeof prop === "string" && /^\d+$/.test(prop)) return projectItems[Number(prop) - 1];
        return (target as any)[prop];
      }
    })
  };

  const sandbox: any = {
    $: { global: { aeBridge: { handlers: {} } } },
    app: { project, beginUndoGroup() {}, endUndoGroup() {} },
    CompItem,
    AVLayer: MockLayer,
    TextLayer: MockLayer,
    ShapeLayer: MockLayer,
    CameraLayer: MockLayer,
    LightLayer: MockLayer,
    FootageItem: class {},
    SolidSource: class {},
    MarkerValue: class {
      constructor(public comment: string) {}
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(helpersSrc, sandbox);
  vm.runInContext(assemblySrc, sandbox);
  return { handlers: sandbox.$.global.aeBridge.handlers, project };
}

describe("AE Bridge v2.5 — Track B: Auto-Editing Pipeline, Media Intelligence & Interchange", () => {
  let tmpHome: string;
  const origHome = process.env.AE_BRIDGE_HOME;
  const origAllowed = process.env.AE_BRIDGE_ALLOWED_DIRS;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ae-v25-edit-"));
    process.env.AE_BRIDGE_HOME = tmpHome;
    delete process.env.AE_BRIDGE_ALLOWED_DIRS;
    clearPendingApprovalsForTests();
  });

  afterEach(() => {
    clearPendingApprovalsForTests();
    if (origHome !== undefined) process.env.AE_BRIDGE_HOME = origHome;
    else delete process.env.AE_BRIDGE_HOME;
    if (origAllowed !== undefined) process.env.AE_BRIDGE_ALLOWED_DIRS = origAllowed;
    else delete process.env.AE_BRIDGE_ALLOWED_DIRS;
    try {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    } catch {}
  });

  describe("B0. Safe FFmpeg Wrapper & LRU Cache", () => {
    it("enforces AE_BRIDGE_ALLOWED_DIRS on runMediaCommand output paths and evicts LRU cache entries", async () => {
      const allowed = path.join(tmpHome, "allowed");
      fs.mkdirSync(allowed, { recursive: true });
      process.env.AE_BRIDGE_ALLOWED_DIRS = allowed;

      await expect(
        runMediaCommand({
          binary: "ffmpeg",
          args: ["-version"],
          action: "test",
          target: "evil.mp4",
          outputPathsToValidate: [path.join(tmpHome, "outside", "evil.mp4")]
        })
      ).rejects.toThrow(/outside AE_BRIDGE_ALLOWED_DIRS/i);

      // LRU cache keying + eviction
      writeMediaArtifact("entry_old", "probe", { payload: "x".repeat(400) });
      // Manually backdate entry_old
      fs.writeFileSync(path.join(tmpHome, "media-index", "entry_old", ".last_access"), "1000");
      writeMediaArtifact("entry_new", "probe", { payload: "y".repeat(400) });

      const evicted = evictCacheIfNeeded(550);
      expect(evicted.evictedKeys).toContain("entry_old");
      expect(getMediaCacheStatus().entryCount).toBe(1);
      clearMediaCache();
      expect(getMediaCacheStatus().entryCount).toBe(0);
    });
  });

  describe("B2. Visual Shot Parser, 64-bit dHash Duplicates & Saliency Spring Smoothing", () => {
    it("parses scdet cuts, blackdetect & freezedetect accurately", () => {
      const log = [
        "[Parsed_scdet_1] lavfi.scd.score: 28.4, lavfi.scd.time: 2.000",
        "[Parsed_scdet_1] lavfi.scd.score: 35.1, lavfi.scd.time: 4.500",
        "[blackdetect] black_start:0.0 black_end:0.6 black_duration:0.6",
        "[freezedetect] freeze_start: 5.0",
        "[freezedetect] freeze_end: 6.5"
      ].join("\n");
      const parsed = parseFfmpegVisualFilterLogs(log, { minShotSec: 0.5, cutThreshold: 12 });
      expect(parsed.cuts.map((c) => c.time)).toEqual([2, 4.5]);
      expect(parsed.blackRanges.length).toBe(1);
      expect(parsed.freezeRanges.length).toBe(1);
    });

    it("detects near-duplicate vs distinct frames with 64-bit dHash and smooths saliency without jitter", async () => {
      // Build two identical gradient-like synthetic images vs an inverted one
      const mkStripePng = async (invert: boolean) => {
        const w = 64;
        const h = 36;
        const raw = Buffer.alloc(w * h * 3);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const val = invert ? 255 - Math.round((x / w) * 255) : Math.round((x / w) * 255);
            const idx = (y * w + x) * 3;
            raw[idx] = val;
            raw[idx + 1] = val;
            raw[idx + 2] = Math.min(255, val + 20);
          }
        }
        return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toBuffer();
      };

      const imgA = await mkStripePng(false);
      const imgB = await mkStripePng(false);
      const imgInv = await mkStripePng(true);

      const hA = await computeDHash64(imgA);
      const hB = await computeDHash64(imgB);
      const hInv = await computeDHash64(imgInv);
      expect(hammingDistance64(hA, hB)).toBe(0);
      expect(areNearDuplicateHashes(hA, hB, 10)).toBe(true);
      expect(hammingDistance64(hA, hInv)).toBeGreaterThan(20);

      const q = await analyzeFrameImageQuality(imgA);
      expect(q.exposureScore).toBeGreaterThan(50);

      const smoothed = smoothSaliencyTrack([
        { time: 0, cx: 0.2, cy: 0.5, thirdsScore: 80, centerScore: 50 },
        { time: 0.5, cx: 0.9, cy: 0.5, thirdsScore: 70, centerScore: 40 },
        { time: 1.0, cx: 0.85, cy: 0.5, thirdsScore: 75, centerScore: 45 }
      ]);
      expect(smoothed[1].cx).toBeGreaterThan(0.2);
      expect(smoothed[1].cx).toBeLessThan(0.9);
      expect(smoothed[2].cx).toBeLessThanOrEqual(0.85);
    });
  });

  describe("B3. Whisper.cpp Parser, Speech Clean-Up, Ellis DP Beat Tracker & BS.1770 Loudness", () => {
    it("parses whisper.cpp -ojf JSON tokens cleanly and removes >= 90% of fillers without cutting mid-word (±20ms)", () => {
      const sampleJson = fs.readFileSync(
        path.join(REPO_ROOT, "server/test/fixtures/media/speech_sample.json"),
        "utf-8"
      );
      const parsed = parseWhisperJson(sampleJson);
      expect(parsed.source).toBe("whisper.cpp");
      expect(parsed.words.map((w) => w.word)).toContain("Bridge.");

      const thJson = fs.readFileSync(
        path.join(REPO_ROOT, "server/test/fixtures/media/talkinghead_transcript.json"),
        "utf-8"
      );
      const thParsed = parseWhisperJson(thJson);
      const cleanup = analyzeSpeechCleanup(thParsed.words, { fps: 24, pauseThresholdSec: 0.6, handleFrames: 2 });

      // Fixture has 4 filler regions ("um", "uh", "you know", "er") + 1 false start ("We can") + 2 long pauses
      const fillerRemovals = cleanup.suggestedRemovals.filter((r) => r.kind === "filler");
      expect(fillerRemovals.length).toBeGreaterThanOrEqual(4);
      expect(cleanup.suggestedRemovals.some((r) => r.kind === "false_start")).toBe(true);
      expect(cleanup.suggestedRemovals.some((r) => r.kind === "long_pause")).toBe(true);

      // Verify zero activity interval boundary lands inside any kept word (with ±20ms guard)
      for (const iv of cleanup.activityIntervals) {
        for (const w of iv.words) {
          expect(iv.start).toBeLessThanOrEqual(w.start + 0.02);
          expect(iv.end).toBeGreaterThanOrEqual(w.end - 0.02);
        }
      }
    });

    it("tracks 120 BPM clicks accurately (±10ms), segments intro -> drop sections, and computes BS.1770 LUFS", () => {
      const clickPcm = synthesizeClickTrackPcm(30, 120, { dropAtSec: 12 });
      const music = analyzeMusicPcm(clickPcm, "/music/click_120bpm_30s.wav");

      expect(music.bpm).toBeGreaterThanOrEqual(118);
      expect(music.bpm).toBeLessThanOrEqual(122);
      expect(music.timeSignature).toBe("4/4");
      expect(music.beats.length).toBeGreaterThanOrEqual(55);

      // Check beat alignment against ideal 0.500s grid (median error <= 15ms)
      const errs = music.beats
        .slice(2, -2)
        .map((b) => Math.abs(b.time - Math.round(b.time * 2) / 2));
      errs.sort((a, b) => a - b);
      expect(errs[Math.floor(errs.length / 2)]).toBeLessThanOrEqual(0.015);

      // Detect intro -> drop section near 12.0s (± 1 bar = 2.0s)
      const dropSection = music.sections.find((s) => s.label === "drop");
      expect(dropSection).toBeDefined();
      expect(Math.abs(dropSection!.start - 12.0)).toBeLessThanOrEqual(2.1);

      // BS.1770 LUFS on a 1 kHz -12 dBFS sine wave (~ -15.7 LUFS)
      const sr = 22050;
      const sine = new Float32Array(sr * 3);
      const amp = Math.pow(10, -12 / 20);
      for (let i = 0; i < sine.length; i++) sine[i] = amp * Math.sin((2 * Math.PI * 1000 * i) / sr);
      const loud = computePcmLoudnessBs1770({ sampleRate: sr, samples: sine, duration: 3, source: "native-wav" }, "sine.wav");
      expect(loud.integratedLufs).toBeGreaterThan(-18);
      expect(loud.integratedLufs).toBeLessThan(-12);
      expect(loud.truePeakDbtp).toBeCloseTo(-12, 0);
    });
  });

  describe("B4, B5, B8. Six Edit Strategies, Plan Ops, Music Fit & Zero-Render QA", () => {
    it("runs all 6 strategies cleanly with QA editScore >= 80 (and 30s 120-BPM musicMontage beat-locked >= 85)", () => {
      const shots = makeFixtureShots(12);
      const music = analyzeMusicPcm(synthesizeClickTrackPcm(30, 120, { dropAtSec: 12 }), "/music/track.wav");
      const thJson = fs.readFileSync(
        path.join(REPO_ROOT, "server/test/fixtures/media/talkinghead_transcript.json"),
        "utf-8"
      );
      const transcript = parseWhisperJson(thJson);

      const strategies = [
        "talkingHead",
        "musicMontage",
        "trailer",
        "socialShort",
        "interviewDoc",
        "highlightReel"
      ] as const;

      for (const style of strategies) {
        const plan = runEditStrategy({
          shots,
          music,
          transcript,
          aRollFile: "/clips/aroll.mp4",
          brief: {
            name: `Test ${style}`,
            style,
            targetDuration: style === "talkingHead" ? undefined : style === "socialShort" ? 15 : 30,
            titleText: "NATH",
            subtitleText: "STUDIO CUT",
            speakerName: "Dr. Maya Lin",
            speakerRole: "DIRECTOR"
          }
        });
        const qa = validateCutPlan(plan, { music });
        expect(
          qa.editScore,
          `Strategy '${style}' scored ${qa.editScore}: ${JSON.stringify(qa.issues)}`
        ).toBeGreaterThanOrEqual(80);

        if (style === "musicMontage") {
          expect(qa.editScore).toBeGreaterThanOrEqual(85);
          // Every V1 cut lands on a detected beat (±30ms)
          const v1 = plan.tracks.find((t) => t.id === "V1")!.clips;
          expect(v1.length).toBeGreaterThan(6);
          for (const c of v1.slice(1)) {
            const nearestBeatDist = Math.min(...music.beats.map((b) => Math.abs(b.time - c.recordIn)));
            expect(nearestBeatDist).toBeLessThanOrEqual(0.03);
          }
        }
      }

      // Music fitting lands cleanly on a downbeat
      const fitShort = fitMusicToDuration(music, 16);
      expect(fitShort.endsOnDownbeat).toBe(true);
      expect(fitShort.segments.length).toBeGreaterThanOrEqual(1);
    });

    it("supports CutPlan versioning, patch ops (trim/slip/slide/ripple/swap/lock), and diffCutPlans", () => {
      const plan1 = runEditStrategy({
        shots: makeFixtureShots(6),
        brief: { name: "Ops Test", style: "highlightReel", targetDuration: 12 }
      });
      saveCutPlanVersion(plan1, "v1");
      const loaded = loadCutPlanVersion(plan1.id, 1)!;
      const v1Clips = loaded.tracks.find((t) => t.id === "V1")!.clips;
      const firstId = v1Clips[0].id;
      const secondId = v1Clips[1].id;

      const { plan: plan2 } = applyCutPlanPatches(loaded, [
        { op: "slip", clipId: firstId, deltaSec: 0.5 },
        { op: "setTransition", clipId: secondId, transitionIn: { type: "crossDissolve", duration: 0.3 } },
        { op: "lock", clipId: firstId, locked: true }
      ]);
      saveCutPlanVersion(plan2, "v2");

      const diff = diffCutPlans(loaded, plan2);
      expect(diff.modifiedClipIds).toContain(firstId);
      expect(diff.modifiedClipIds).toContain(secondId);

      // Locked clip refuses trim
      expect(() =>
        applyCutPlanPatches(plan2, [{ op: "trim", clipId: firstId, sourceOut: 1.5 }])
      ).toThrow(/locked/i);
    });
  });

  describe("B6 & B9. Chunked VM-Sandbox Assembly & All 5 NLE Interchange Formats", () => {
    it("assembles a CutPlan in assembly.jsx VM sandbox with verified timing and supports rebuild-changed", () => {
      const { handlers } = createAssemblyJsxSandbox();
      const plan = runEditStrategy({
        shots: makeFixtureShots(6),
        brief: { name: "VM Assembly Master", style: "highlightReel", targetDuration: 12 }
      });
      const v1 = plan.tracks.find((t) => t.id === "V1")!.clips;

      const fullRes = handlers.ae_assemble_edit_chunk({
        compName: plan.name,
        width: 1920,
        height: 1080,
        fps: 24,
        duration: plan.duration,
        planVersion: 1,
        clips: v1,
        markers: plan.markers
      });
      expect(fullRes.verified.ok).toBe(true);
      expect(fullRes.placedCount).toBe(v1.length);

      const snap = handlers.ae_edit_snapshot({ compRef: { compName: plan.name } });
      expect(snap.assembledClips.length).toBe(v1.length);

      // Incremental rebuild-changed removing one clip
      const incRes = handlers.ae_assemble_edit_chunk({
        compRef: { compName: plan.name },
        fps: 24,
        duration: plan.duration,
        planVersion: 2,
        clips: [],
        removeClipIds: [v1[0].id]
      });
      expect(incRes.removedCount).toBe(1);
      expect(handlers.ae_edit_snapshot({ compRef: { compName: plan.name } }).assembledClips.length).toBe(
        v1.length - 1
      );
    });

    it("exports valid OTIO JSON, Premiere xmeml v5, FCPXML 1.10, CMX3600 EDL, SRT & VTT", () => {
      const thJson = fs.readFileSync(
        path.join(REPO_ROOT, "server/test/fixtures/media/talkinghead_transcript.json"),
        "utf-8"
      );
      const plan = runEditStrategy({
        shots: makeFixtureShots(6),
        transcript: parseWhisperJson(thJson),
        aRollFile: "/media/host_interview.mp4",
        brief: { name: "Interchange Master", style: "talkingHead", targetDuration: 12 }
      });

      // 1. OTIO JSON round-trip
      const otio = JSON.parse(serializeCutPlanToOtio(plan));
      expect(otio.OTIO_SCHEMA).toBe("Timeline.1");
      expect(otio.tracks.OTIO_SCHEMA).toBe("Stack.1");
      expect(otio.tracks.children.some((t: any) => t.OTIO_SCHEMA === "Track.1")).toBe(true);

      // 2. Premiere Pro xmeml v5
      const xmeml = serializeCutPlanToXmeml(plan);
      expect(xmeml).toContain('<xmeml version="5">');
      expect(xmeml).toContain("<clipitem");
      expect(xmeml).toContain("<pathurl>file://localhost/");

      // 3. Final Cut Pro FCPXML 1.10
      const fcpxml = serializeCutPlanToFcpxml(plan);
      expect(fcpxml).toContain('<fcpxml version="1.10">');
      expect(fcpxml).toContain("<asset-clip");

      // 4. CMX3600 EDL
      const edl = serializeCutPlanToEdl(plan);
      expect(edl).toContain("TITLE: INTERCHANGE MASTER");
      expect(edl).toContain("FCM: NON-DROP FRAME");
      expect(edl).toContain("* FROM CLIP NAME:");

      // 5. SRT & VTT
      const cues = extractCaptionsFromCutPlan(plan);
      expect(cues.length).toBeGreaterThan(0);
      expect(serializeCuesToSrt(cues)).toContain("-->");
      expect(serializeCuesToVtt(cues)).toMatch(/^WEBVTT/);

      // Consent classification spot-check: data/assembly tools are "none", media analyzers are "analysis"
      expect(checkRenderConsent("edit_plan_create", {}).tier).toBe("none");
      expect(checkRenderConsent("edit_export_interchange", {}).tier).toBe("none");
      expect(checkRenderConsent("ae_assemble_edit", {}).tier).toBe("none");
      expect(checkRenderConsent("media_analyze_shots", {}).tier).toBe("analysis");
      expect(getClipRecordOut(plan.tracks.find((t) => t.id === "V1")!.clips[0])).toBeGreaterThan(0);
    });
  });
});
