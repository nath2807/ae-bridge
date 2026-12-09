import { describe, it, expect } from "vitest";
import sharp from "sharp";
import {
  normalizeRegion,
  regionToCropPx,
  buildGridOverlaySvg,
  processCapturedWindow
} from "../src/gui/gridOverlay.js";
import { WIN32_GUI_WORKER_PS1 } from "../src/gui/win32WorkerScript.js";
import { getToolCatalog } from "../src/tools/registry.js";
import {
  TOOLSET_NAMES,
  TOOLSET_DEFINITIONS,
  DEFAULT_TOOLSETS,
  resolveToolSurface,
  isToolAllowedInSurface
} from "../src/tools/toolsets.js";

describe("Direct GUI Operator (gridOverlay, Win32 worker guardrails & gui toolset)", () => {
  it("normalizes and clamps crop regions safely into [0..1000]", () => {
    expect(normalizeRegion()).toEqual({ x1: 0, y1: 0, x2: 1000, y2: 1000 });
    expect(normalizeRegion({ x1: 800, y1: 600, x2: 200, y2: 100 })).toEqual({
      x1: 200,
      y1: 100,
      x2: 800,
      y2: 600
    });
    expect(normalizeRegion({ x1: -50, y1: -10, x2: 1500, y2: 2000 })).toEqual({
      x1: 0,
      y1: 0,
      x2: 1000,
      y2: 1000
    });
  });

  it("maps normalized regions to exact physical crop pixels", () => {
    const crop = regionToCropPx(1920, 1200, { x1: 250, y1: 500, x2: 750, y2: 1000 });
    expect(crop).toEqual({ left: 480, top: 600, width: 960, height: 600 });
  });

  it("generates finer grid steps when zoomed into a sub-panel with global labels", () => {
    const full = buildGridOverlaySvg(1280, 800, { x1: 0, y1: 0, x2: 1000, y2: 1000 });
    expect(full.step).toBe(100);
    expect(full.svg.toString("utf8")).toContain("GRID [0..1000] step=100");

    const zoomed = buildGridOverlaySvg(800, 500, { x1: 100, y1: 550, x2: 450, y2: 950 });
    expect(zoomed.step).toBe(50);
    expect(zoomed.svg.toString("utf8")).toContain(">200</text>");
    expect(zoomed.svg.toString("utf8")).toContain(">750</text>");
  });

  it("crops, resizes, and composites grid overlay onto a synthetic PNG buffer", async () => {
    const rawPng = await sharp({
      create: {
        width: 1920,
        height: 1200,
        channels: 4,
        background: { r: 24, g: 24, b: 28, alpha: 1 }
      }
    })
      .png()
      .toBuffer();

    const processed = await processCapturedWindow(rawPng, {
      region: { x1: 0, y1: 500, x2: 1000, y2: 1000 },
      grid: true,
      maxWidth: 960
    });

    expect(processed.originalWidth).toBe(1920);
    expect(processed.originalHeight).toBe(1200);
    expect(processed.outputWidth).toBe(960);
    expect(processed.outputHeight).toBe(300);
    expect(processed.gridStep).toBe(100);
    expect(processed.buffer.length).toBeGreaterThan(500);
  });

  it("embeds all mandatory Win32 safety guardrails in the C# worker", () => {
    expect(WIN32_GUI_WORKER_PS1).toContain("SetProcessDpiAwarenessContext");
    expect(WIN32_GUI_WORKER_PS1).toContain("DWMWA_EXTENDED_FRAME_BOUNDS");
    expect(WIN32_GUI_WORKER_PS1).toContain("FAILSAFE_CORNER_ABORT");
    expect(WIN32_GUI_WORKER_PS1).toContain("FAILSAFE_KEY_ABORT");
    expect(WIN32_GUI_WORKER_PS1).toContain("FOCUS_LOST_ABORT");
    expect(WIN32_GUI_WORKER_PS1).toContain("BOUNDS_GUARD_ABORT");
    expect(WIN32_GUI_WORKER_PS1).toContain("SendInput");
  });

  it("registers the opt-in 'gui' toolset (disabled by default, enabled explicitly)", () => {
    expect(TOOLSET_NAMES).toContain("gui");
    expect(TOOLSET_DEFINITIONS.gui.defaultEnabled).toBe(false);
    expect(DEFAULT_TOOLSETS).not.toContain("gui");

    const catalog = getToolCatalog();
    const guiTools = catalog.filter((t) => t.toolset === "gui").map((t) => t.name);
    expect(guiTools).toEqual(
      expect.arrayContaining([
        "gui_focus_ae",
        "gui_capture_ae_window",
        "gui_mouse_action",
        "gui_keyboard_action",
        "gui_reset_failsafe"
      ])
    );

    const defaultSurface = resolveToolSurface({});
    expect(isToolAllowedInSurface("gui_mouse_action", defaultSurface)).toBe(false);

    const optInSurface = resolveToolSurface({ AE_BRIDGE_TOOLSETS: "core,gui" });
    expect(isToolAllowedInSurface("gui_mouse_action", optInSurface)).toBe(true);
    expect(isToolAllowedInSurface("gui_capture_ae_window", optInSurface)).toBe(true);
  });
});
