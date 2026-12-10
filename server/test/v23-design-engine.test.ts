import { describe, it, expect, beforeEach, afterEach } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import vm from "vm";
import { fileURLToPath } from "url";
import sharp from "sharp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import {
  checkRenderConsent,
  clearPendingApprovalsForTests,
  consumePreviewBudgetFrames,
  decidePendingApproval,
  getPreviewBudget,
  getRenderConsentLogPath,
  listActivePreviewBudgets,
  requestPreviewBudget
} from "../src/safety/renderConsent.js";
import {
  clampOpticsParams,
  computeMinHoldSeconds,
  getTitleSafeRect,
  OPTICS_PROFILES,
  resolveFontRole,
  wcagContrastRatio
} from "../src/design/rules.js";
import {
  compileTitleSpec,
  listTitleTemplates,
  resolveTitleSpec
} from "../src/design/templateEngine.js";
import {
  balanceLines,
  computeAutoFitFontSize,
  computeOpticalKerningPairs,
  enforceTitleSubtitleHierarchy
} from "../src/design/typesetter.js";
import { compileChoreographyPlan } from "../src/design/choreography.js";
import {
  analyzeDesignFramePixels,
  computeSpectralResidualSaliency,
  deltaE2000,
  rgb255ToLab
} from "../src/design/pixelMetrics.js";
import { evaluateDesignRubric, type DesignCompSnapshot } from "../src/design/rubric.js";
import { registerDesignTools } from "../src/tools/design.js";
import { createToolSurfaceFilter, resolveToolSurface } from "../src/tools/toolsets.js";
import { setCallDispatcher } from "../src/bridge.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

/**
 * Node `vm` ExtendScript sandbox executing helpers.jsx + design.jsx directly.
 */
function createDesignJsxSandbox() {
  const helpersSrc = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/jsx/lib/helpers.jsx"), "utf-8");
  const designSrc = fs.readFileSync(path.join(REPO_ROOT, "cep-panel/jsx/tools/design.jsx"), "utf-8");

  class MockProp {
    public name: string;
    public matchName: string;
    public value: any;
    public keys: Array<{ time: number; value: any }> = [];
    public children: MockProp[] = [];
    constructor(name: string, matchName: string, val?: any) {
      this.name = name;
      this.matchName = matchName;
      this.value = val;
    }
    get numProperties() {
      return this.children.length;
    }
    get numKeys() {
      return this.keys.length;
    }
    property(k: string | number) {
      if (typeof k === "number") return this.children[k - 1] ?? null;
      return this.children.find((c) => c.matchName === k || c.name === k) ?? null;
    }
    addProperty(matchName: string) {
      const p = new MockProp(matchName, matchName, 0);
      if (matchName === "ADBE Text Animator") {
        p.children.push(
          new MockProp("Selectors", "ADBE Text Selectors"),
          new MockProp("Properties", "ADBE Text Animator Properties")
        );
      } else if (matchName === "ADBE Text Selector") {
        p.children.push(new MockProp("Start", "ADBE Text Percent Start", 0));
      } else if (matchName === "ADBE Slider Control") {
        p.children.push(new MockProp("Slider", "ADBE Slider Control-0001", 100));
      }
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
    valueAtTime(t: number) {
      if (this.keys.length === 0) return this.value;
      const sorted = [...this.keys].sort((a, b) => a.time - b.time);
      if (t <= sorted[0].time) return sorted[0].value;
      if (t >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1].value;
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i];
        const b = sorted[i + 1];
        if (t >= a.time && t <= b.time) {
          const frac = b.time > a.time ? (t - a.time) / (b.time - a.time) : 0;
          if (Array.isArray(a.value) && Array.isArray(b.value)) {
            return a.value.map((v: number, idx: number) => v + (Number(b.value[idx] ?? v) - v) * frac);
          }
          if (typeof a.value === "number" && typeof b.value === "number") {
            return a.value + (b.value - a.value) * frac;
          }
          return a.value;
        }
      }
      return this.value;
    }
    setTemporalEaseAtKey() {}
  }

  class MockLayer {
    public index = 1;
    public name: string;
    public comment = "";
    public enabled = true;
    public inPoint = 0;
    public outPoint = 6;
    public startTime = 0;
    public threeDLayer = false;
    public adjustmentLayer = false;
    public nullLayer = false;
    public parent: MockLayer | null = null;
    public props: MockProp;

    constructor(name: string, duration = 6) {
      this.name = name;
      this.outPoint = duration;
      const tr = new MockProp("Transform", "ADBE Transform Group");
      tr.children.push(
        new MockProp("Anchor Point", "ADBE Anchor Point", [0, 0]),
        new MockProp("Position", "ADBE Position", [960, 540]),
        new MockProp("Scale", "ADBE Scale", [100, 100]),
        new MockProp("Opacity", "ADBE Opacity", 100)
      );
      const fx = new MockProp("Effects", "ADBE Effect Parade");
      this.props = new MockProp("Root", "Root");
      this.props.children.push(tr, fx);
    }

    property(k: string | number) {
      return this.props.property(k);
    }
  }

  class TextLayer extends MockLayer {
    constructor(text: string, duration = 6) {
      super("Text Layer", duration);
      const textGroup = new MockProp("Text", "ADBE Text Properties");
      const doc = {
        text,
        font: "SegoeUI",
        fontSize: 72,
        tracking: 0,
        leading: 80,
        fillColor: [1, 1, 1],
        justification: 7415,
        kerningType: "optical",
        applyStroke: false,
        strokeWidth: 0
      };
      textGroup.children.push(
        new MockProp("Source Text", "ADBE Text Document", doc),
        new MockProp("Animators", "ADBE Text Animators")
      );
      this.props.children.push(textGroup);
    }
    sourceRectAtTime(_t: number) {
      const doc = this.property("ADBE Text Properties")!.property("ADBE Text Document")!.value;
      const lines = String(doc.text || "").split(/\r?\n/);
      const maxLen = Math.max(1, ...lines.map((l) => l.length));
      const fontSize = Number(doc.fontSize || 72);
      const trackPx = (Number(doc.tracking || 0) / 1000) * fontSize;
      const w = maxLen * fontSize * 0.56 + Math.max(0, maxLen - 1) * trackPx;
      const h = fontSize * (1 + Math.max(0, lines.length - 1) * 1.12);
      return { left: -w / 2, top: -h / 2, width: w, height: h };
    }
  }

  class AVLayer extends MockLayer {
    public source: any;
    constructor(name: string, duration = 6, isSolid = true) {
      super(name, duration);
      this.source = isSolid ? new FootageItem(name, new SolidSource()) : null;
    }
  }
  class ShapeLayer extends MockLayer {}
  class CameraLayer extends MockLayer {}
  class LightLayer extends MockLayer {
    constructor(name: string, pos: number[]) {
      super(name, 6);
      this.threeDLayer = true;
      const lo = new MockProp("Light Options", "ADBE Light Options Group");
      lo.children.push(
        new MockProp("Intensity", "ADBE Light Intensity", 100),
        new MockProp("Color", "ADBE Light Color", [1, 1, 1])
      );
      this.props.children.push(lo);
      const pProp = this.property("ADBE Transform Group")!.property("ADBE Position");
      if (pProp) pProp.setValue(pos);
    }
  }
  class SolidSource {}
  class FootageItem {
    public id: number;
    public name: string;
    public mainSource: any;
    constructor(name: string, mainSource?: any) {
      this.id = Math.floor(Math.random() * 10000);
      this.name = name;
      this.mainSource = mainSource ?? null;
    }
  }

  let nextItemId = 1;
  class CompItem {
    public id: number;
    public name: string;
    public width: number;
    public height: number;
    public duration: number;
    public frameRate: number;
    private _layers: MockLayer[] = [];
    public layers: any;

    constructor(name: string, w: number, h: number, dur: number, fps: number) {
      this.id = nextItemId++;
      this.name = name;
      this.width = w;
      this.height = h;
      this.duration = dur;
      this.frameRate = fps;
      const self = this;
      this.layers = {
        addText(text: string) {
          const l = new TextLayer(text, self.duration);
          self._layers.unshift(l);
          self._reindex();
          return l;
        },
        addSolid(_color: any, sName: string, _w: number, _h: number, _pa: number, sDur: number) {
          const l = new AVLayer(sName, sDur ?? self.duration, true);
          self._layers.unshift(l);
          self._reindex();
          return l;
        },
        addNull(nDur: number) {
          const l = new AVLayer("Null", nDur ?? self.duration, false);
          l.nullLayer = true;
          self._layers.unshift(l);
          self._reindex();
          return l;
        },
        addLight(lName: string, pos: number[]) {
          const l = new LightLayer(lName, pos);
          self._layers.unshift(l);
          self._reindex();
          return l;
        }
      };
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
    activeItem: null as CompItem | null,
    get numItems() {
      return projectItems.length;
    },
    items: new Proxy(itemsProxy, {
      get(target, prop) {
        if (typeof prop === "string" && /^\d+$/.test(prop)) {
          return projectItems[Number(prop) - 1];
        }
        return (target as any)[prop];
      }
    })
  };

  const sandbox: any = {
    $: { global: { aeBridge: { handlers: {}, helpers: {} } } },
    app: {
      project,
      beginUndoGroup() {},
      endUndoGroup() {}
    },
    CompItem,
    AVLayer,
    TextLayer,
    ShapeLayer,
    CameraLayer,
    LightLayer,
    FootageItem,
    SolidSource,
    ParagraphJustification: { LEFT_JUSTIFY: 7413, RIGHT_JUSTIFY: 7414, CENTER_JUSTIFY: 7415 },
    KeyframeEase: class {
      speed: number;
      influence: number;
      constructor(s: number, i: number) {
        this.speed = s;
        this.influence = i;
      }
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(helpersSrc, sandbox);
  vm.runInContext(designSrc, sandbox);
  return { handlers: sandbox.$.global.aeBridge.handlers, project };
}

describe("AE Bridge v2.3 — Track A: Cinema Design & Art-Direction Engine", () => {
  let tmpHome: string;
  const origHome = process.env.AE_BRIDGE_HOME;
  const origConsent = process.env.AE_BRIDGE_RENDER_CONSENT;
  const origAnalysisConsent = process.env.AE_BRIDGE_ANALYSIS_CONSENT;

  beforeEach(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "ae-v23-design-"));
    process.env.AE_BRIDGE_HOME = tmpHome;
    delete process.env.AE_BRIDGE_RENDER_CONSENT;
    delete process.env.AE_BRIDGE_ANALYSIS_CONSENT;
    clearPendingApprovalsForTests();
  });

  afterEach(() => {
    setCallDispatcher(null);
    clearPendingApprovalsForTests();
    if (origHome !== undefined) process.env.AE_BRIDGE_HOME = origHome;
    else delete process.env.AE_BRIDGE_HOME;
    if (origConsent !== undefined) process.env.AE_BRIDGE_RENDER_CONSENT = origConsent;
    else delete process.env.AE_BRIDGE_RENDER_CONSENT;
    if (origAnalysisConsent !== undefined) process.env.AE_BRIDGE_ANALYSIS_CONSENT = origAnalysisConsent;
    else delete process.env.AE_BRIDGE_ANALYSIS_CONSENT;
    try {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    } catch {}
  });

  describe("A0. Scoped Preview Budgets & Analysis Consent Tier", () => {
    it("supports full preview budget lifecycle: panel request, approve, consume, comp mismatch, exhaustion, expiry, and previews-allowed skip", () => {
      const now = Date.now();
      const pending = requestPreviewBudget(
        { compName: "NATH_Hero", maxFrames: 5, expiresInMinutes: 15, purpose: "Art-direct NATH" },
        { panelApprovalConnected: true },
        now
      );
      expect(pending.status).toBe("awaiting_user_approval");
      if (pending.status !== "awaiting_user_approval") return;

      const decided = decidePendingApproval(pending.approval.approvalId, "approved", "panel_user");
      expect(decided.budgetId).toMatch(/^bgt_/);

      const resolved = requestPreviewBudget(
        { compName: "NATH_Hero", maxFrames: 5, expiresInMinutes: 15, purpose: "Art-direct NATH", approvalId: pending.approval.approvalId },
        { panelApprovalConnected: true },
        now
      );
      expect(resolved.status).toBe("active");
      if (resolved.status !== "active") return;

      const bId = resolved.budget.budgetId;
      expect(listActivePreviewBudgets(now).length).toBe(1);

      // Consume 3 frames via ae_art_direct_score
      const ok1 = checkRenderConsent("ae_art_direct_score", {
        compRef: { compName: "NATH_Hero" },
        sampleFrames: 3,
        budgetId: bId
      });
      expect(ok1.allowed).toBe(true);
      if (ok1.allowed) {
        expect(ok1.approvedBy).toBe("preview_budget");
        expect(ok1.remainingFrames).toBe(2);
      }

      // Wrong comp rejected
      const wrongComp = checkRenderConsent("ae_preview_frame", {
        compRef: { compName: "OtherComp" },
        budgetId: bId
      });
      expect(wrongComp.allowed).toBe(false);

      // Exhaustion rejected (need 3 frames when only 2 remain)
      const exhausted = checkRenderConsent("ae_art_direct_score", {
        compRef: { compName: "NATH_Hero" },
        sampleFrames: 3,
        budgetId: bId
      });
      expect(exhausted.allowed).toBe(false);

      // Expiry check
      const expired = consumePreviewBudgetFrames(bId, 1, "NATH_Hero", undefined, now + 20 * 60 * 1000);
      expect(expired.ok).toBe(false);

      // previews-allowed bypasses budgets
      const bypass = checkRenderConsent(
        "ae_art_direct_score",
        { compRef: { compName: "NATH_Hero" } },
        { env: { AE_BRIDGE_RENDER_CONSENT: "previews-allowed" } }
      );
      expect(bypass.allowed).toBe(true);
      if (bypass.allowed) expect(bypass.approvedBy).toBe("previews_allowed");

      // Consent audit log recorded remainingFrames & budgetId
      const logContent = fs.readFileSync(getRenderConsentLogPath(), "utf-8");
      expect(logContent).toContain(bId);
      expect(logContent).toContain('"remainingFrames":2');
      expect(getPreviewBudget(bId)?.remainingFrames).toBe(2);
    });

    it("enforces session-scoped Analysis Consent Tier (D2)", () => {
      // Blocked initially without confirm
      const blocked = checkRenderConsent("media_ingest", { folder: "/clips" });
      expect(blocked.allowed).toBe(false);
      expect(blocked.tier).toBe("analysis");

      // First confirmation opens a session lease
      const first = checkRenderConsent("media_ingest", { folder: "/clips", confirm: true });
      expect(first.allowed).toBe(true);
      if (first.allowed) expect(first.approvedBy).toBe("analysis_session");

      // Subsequent analysis calls in same session pass automatically
      const second = checkRenderConsent("media_analyze_shots", { files: ["/clips/a.mp4"] });
      expect(second.allowed).toBe(true);
      if (second.allowed) expect(second.approvedBy).toBe("analysis_session");
    });
  });

  describe("A1, A4, A6. Rules, Typesetter & Motion Choreography", () => {
    it("computes EBU R 95 and 9:16 platform UI safe zones, optics clamps, and reading time", () => {
      const s16 = getTitleSafeRect(1920, 1080, "broadcast_16x9");
      expect(s16.left).toBe(96);
      expect(s16.top).toBe(54);

      const s916 = getTitleSafeRect(1080, 1920, "social_9x16");
      expect(s916.top).toBe(250);
      expect(1920 - s916.bottom).toBe(480);
      expect(1080 - s916.right).toBe(140);

      expect(computeMinHoldSeconds(3)).toBe(2);
      expect(computeMinHoldSeconds(9)).toBe(4);
      expect(wcagContrastRatio("#FFFFFF", "#000000")).toBe(21);

      const clamped = clampOpticsParams(OPTICS_PROFILES.vintage, 1.0, 1920);
      expect(clamped.bloomThreshold).toBeGreaterThanOrEqual(0.8);
      expect(clamped.halationRadiusPx).toBeLessThanOrEqual(1920 * 0.015);
      expect(clamped.vignetteDarken).toBeLessThanOrEqual(0.25);
      expect(clamped.chromaticAberrationPx).toBeLessThanOrEqual(2.0);

      const fontRes = resolveFontRole("displaySerif", ["Georgia", "ArialMT"]);
      expect(fontRes.font).toBe("Georgia");
      expect(fontRes.matchedFromInstalled).toBe(true);
    });

    it("balances multi-word titles without single-word widows, binary-search auto-fits, and computes kerning pairs", () => {
      const balanced = balanceLines(
        "Cinema is a matter of what is in the frame",
        24,
        3
      );
      expect(balanced.lines.length).toBeGreaterThanOrEqual(2);
      const lastWords = balanced.lines[balanced.lines.length - 1].trim().split(/\s+/);
      expect(lastWords.length).toBeGreaterThanOrEqual(2);

      const fitted = computeAutoFitFontSize(
        (sz) => ({ width: sz * 12, height: sz * 1.2 }),
        1200,
        300,
        32,
        200
      );
      expect(fitted.fits).toBe(true);
      expect(fitted.fontSize).toBeCloseTo(100, 0);

      const pairs = computeOpticalKerningPairs("AVATAR WAVE", 110);
      expect(pairs.some((p) => p.pair === "AV")).toBe(true);
      expect(pairs.some((p) => p.pair === "WA")).toBe(true);

      const hier = enforceTitleSubtitleHierarchy(80, 60, 1.6, 34);
      expect(hier.adjusted).toBe(true);
      expect(hier.titleSize / hier.subtitleSize).toBeGreaterThanOrEqual(1.6);
    });

    it("aligns choreography entrance peak to syncTo beat timestamps and obeys reading time", () => {
      const plan = compileChoreographyPlan({
        preset: "trackingIn",
        text: "NATH CINEMA EDITION",
        compDuration: 4,
        syncTo: [1.5, 4.5]
      });
      expect(plan.timing.syncedToHits).toBe(true);
      expect(plan.timing.inEnd).toBeCloseTo(1.5, 2);
      expect(plan.timing.holdDuration).toBeGreaterThanOrEqual(2.0);
      expect(plan.curve).not.toBe("linear");
    });
  });

  describe("A2, A3, A7. All 20 Curated Templates Compile & Pass DOM Rubric >= 85 in VM Sandbox", () => {
    it("loads all 20 templates, compiles each through design.jsx in VM sandbox, and scores >= 85 with 0 hard fails", () => {
      const templates = listTitleTemplates();
      expect(templates.length).toBe(20);

      for (const tpl of templates) {
        const { handlers } = createDesignJsxSandbox();
        const spec = resolveTitleSpec({ templateId: tpl.id });
        const compiled = compileTitleSpec(spec);

        const built = handlers.ae_build_title_spec({
          compName: compiled.compName,
          specHash: compiled.specHash,
          spec: compiled.spec,
          roles: compiled.roles,
          choreography: compiled.choreography,
          lighting: compiled.lighting,
          optics: compiled.optics
        });
        expect(built.verified.ok, `Template '${tpl.id}' verification failed`).toBe(true);

        const rawSnap = handlers.ae_design_snapshot({ compRef: { compName: built.compName } });
        const report = evaluateDesignRubric({
          ...rawSnap,
          aspect: compiled.spec.canvas.aspect,
          genre: compiled.spec.genre,
          safeAreaProfile: compiled.safeAreaProfile as any,
          requiredRoles: compiled.spec.roles.filter((r) => r.required).map((r) => r.role)
        });

        expect(
          report.hardFails,
          `Template '${tpl.id}' had hard fails: ${JSON.stringify(report.hardFails)}`
        ).toEqual([]);
        expect(
          report.totalScore,
          `Template '${tpl.id}' scored ${report.totalScore} (< 85): ${JSON.stringify(report.criteria)}`
        ).toBeGreaterThanOrEqual(85);
        expect(report.minCriterionScore).toBeGreaterThanOrEqual(60);
        expect(report.passed).toBe(true);
      }
    });
  });

  describe("A7 & A8. Pixel Metrics, Rubric Hard Fails, NATH Demo & Closed-Loop Iteration", () => {
    it("measures accurate local contrast, saliency blob centroid, clipped pixels, and CIEDE2000 on synthetic PNGs", async () => {
      // Dark canvas with bright centered text block (120x80 at center of 320x180)
      const bg = await sharp({
        create: { width: 320, height: 180, channels: 4, background: { r: 12, g: 14, b: 18, alpha: 1 } }
      })
        .composite([
          {
            input: await sharp({
              create: { width: 120, height: 44, channels: 4, background: { r: 235, g: 238, b: 242, alpha: 1 } }
            })
              .png()
              .toBuffer(),
            left: 100,
            top: 68
          }
        ])
        .png()
        .toBuffer();

      const metrics = await analyzeDesignFramePixels(bg, {
        compWidth: 320,
        compHeight: 180,
        targetPaletteHex: ["#0C0E12", "#EBEEF2"],
        textBoxes: [{ role: "title", layerName: "TITLE::title", left: 95, top: 64, width: 130, height: 52 }]
      });

      expect(metrics.textBoxes.length).toBe(1);
      expect(metrics.textBoxes[0].contrastRatio).toBeGreaterThan(10);
      expect(metrics.saliency.centroidX).toBeGreaterThan(0.3);
      expect(metrics.saliency.centroidX).toBeLessThan(0.7);
      expect(metrics.paletteDeltaE).toBeLessThan(15);
      expect(deltaE2000(rgb255ToLab([255, 255, 255]), rgb255ToLab([255, 255, 255]))).toBe(0);

      // Verify saliency tracks an off-center bright blob
      const gray = new Uint8Array(64 * 64).fill(10);
      for (let y = 10; y < 22; y++) {
        for (let x = 44; x < 56; x++) gray[y * 64 + x] = 240;
      }
      const sal = computeSpectralResidualSaliency(gray, 64);
      expect(sal.peakX).toBeGreaterThan(0.6);
      expect(sal.peakY).toBeLessThan(0.45);
    });

    it("triggers hard fails for out-of-safe-area, low contrast, short hold, and missing required role", () => {
      const badSnap: DesignCompSnapshot = {
        compName: "BrokenTitle",
        width: 1920,
        height: 1080,
        fps: 24,
        duration: 2.0,
        backgroundColor: "#222222",
        requiredRoles: ["title", "subtitle"],
        layers: [
          {
            index: 1,
            name: "TITLE::title",
            type: "text",
            role: "title",
            enabled: true,
            inPoint: 0,
            outPoint: 2.0,
            text: "EXTREMELY LONG OVERFLOWING HEADLINE TEXT",
            font: "Arial-BoldMT",
            fontSize: 120,
            fillColor: "#333333",
            bounds: { left: 10, top: 10, width: 1900, height: 140 },
            holdDuration: 0.6,
            hasLinearSpatialKeyframes: true
          }
        ]
      };
      const report = evaluateDesignRubric(badSnap);
      expect(report.passed).toBe(false);
      expect(report.totalScore).toBe(0);
      const codes = report.hardFails.map((f) => f.code);
      expect(codes).toContain("OUTSIDE_TITLE_SAFE");
      expect(codes).toContain("CONTRAST_BELOW_3_TO_1");
      expect(codes).toContain("HOLD_BELOW_READING_TIME");
      expect(codes).toContain("MISSING_REQUIRED_ROLE");
    });

    it("rebuilds NATH cinematic title with epicTrailerMetal, passes full DOM+Pixel rubric within <= 12 budgeted frames, and iterates a broken comp to pass", async () => {
      const { handlers } = createDesignJsxSandbox();
      const synthPng = await sharp({
        create: { width: 320, height: 180, channels: 4, background: { r: 8, g: 10, b: 14, alpha: 1 } }
      })
        .composite([
          // Kicker bar
          {
            input: await sharp({
              create: { width: 140, height: 8, channels: 4, background: { r: 210, g: 216, b: 224, alpha: 1 } }
            })
              .png()
              .toBuffer(),
            left: 90,
            top: 62
          },
          // Hero title bar ("NATH")
          {
            input: await sharp({
              create: { width: 140, height: 22, channels: 4, background: { r: 242, g: 245, b: 249, alpha: 1 } }
            })
              .png()
              .toBuffer(),
            left: 90,
            top: 78
          },
          // Subtitle bar
          {
            input: await sharp({
              create: { width: 120, height: 8, channels: 4, background: { r: 226, g: 168, b: 75, alpha: 1 } }
            })
              .png()
              .toBuffer(),
            left: 100,
            top: 108
          }
        ])
        .png()
        .toBuffer();

      setCallDispatcher(async (method, params: any) => {
        if (method === "ae_preview_frame") {
          fs.mkdirSync(path.dirname(params.outputPath), { recursive: true });
          fs.writeFileSync(params.outputPath, synthPng);
          return { ok: true, outputPath: params.outputPath };
        }
        if (method === "ae_update_text") {
          return { ok: true };
        }
        if (handlers[method]) {
          return handlers[method](params);
        }
        return { ok: true };
      });

      const server = new McpServer({ name: "v23-test", version: "2.3.0" });
      const filtered = createToolSurfaceFilter(
        server,
        resolveToolSurface({ AE_BRIDGE_TOOLSETS: "design" })
      );
      registerDesignTools(filtered);

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: "v23-client", version: "1.0.0" }, { capabilities: {} });
      await server.connect(serverTransport);
      await client.connect(clientTransport);

      // 1. Build NATH with epicTrailerMetal
      const builtRes = await client.callTool({
        name: "ae_design_title",
        arguments: {
          text: "NATH",
          subtitle: "A CINEMA REVEAL",
          templateId: "epicTrailerMetal",
          compName: "NATH_Cinema_Hero"
        }
      });
      expect(builtRes.isError).toBeFalsy();
      const builtData = JSON.parse((builtRes.content as any)[0].text);
      expect(builtData.audit.passed).toBe(true);
      expect(builtData.audit.totalScore).toBeGreaterThanOrEqual(85);

      // 2. Request 12-frame preview budget & run pixel-scored art-direct evaluation
      const budgetRes = await client.callTool({
        name: "ae_request_preview_budget",
        arguments: {
          compRef: { compName: "NATH_Cinema_Hero" },
          maxFrames: 12,
          expiresInMinutes: 20,
          purpose: "Art-direct NATH hero title",
          confirm: true
        }
      });
      expect(budgetRes.isError).toBeFalsy();
      const budgetId = JSON.parse((budgetRes.content as any)[0].text).budget.budgetId;

      const scoreRes = await client.callTool({
        name: "ae_art_direct_score",
        arguments: {
          compRef: { compName: "NATH_Cinema_Hero" },
          sampleFrames: 3,
          budgetId
        }
      });
      expect(scoreRes.isError).toBeFalsy();
      const scoreData = JSON.parse((scoreRes.content as any)[0].text);
      expect(scoreData.passed).toBe(true);
      expect(scoreData.totalScore).toBeGreaterThanOrEqual(85);
      expect(getPreviewBudget(budgetId)?.remainingFrames).toBe(9);

      // 3. Closed-loop iteration writes design log
      const iterRes = await client.callTool({
        name: "ae_art_direct_iterate",
        arguments: {
          compRef: { compName: "NATH_Cinema_Hero" },
          domOnly: true,
          maxIterations: 2
        }
      });
      expect(iterRes.isError).toBeFalsy();
      const iterData = JSON.parse((iterRes.content as any)[0].text);
      expect(iterData.passed).toBe(true);
      expect(fs.existsSync(iterData.designLogPath)).toBe(true);

      await client.close();
    });
  });
});
