import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { fileURLToPath } from "url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { setCallDispatcher } from "../src/bridge.js";
import { addShapeOperatorSchema, registerShapeTools } from "../src/tools/shapes.js";
import { registerAnimationTools } from "../src/tools/animation.js";
import { registerColorTools, computeColorMatchGrade, computeShotColorStats } from "../src/tools/color.js";
import { registerRenderTools } from "../src/tools/render.js";
import { compileSceneGraphToLottie } from "../src/lottie/exporter.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

function createToolHarness(registerFn: (server: McpServer) => void) {
  const server = new McpServer({ name: "v21-test", version: "2.1.0" });
  const handlers = new Map<string, (args: Record<string, unknown>) => Promise<any>>();
  const origTool = server.tool.bind(server);
  (server as any).tool = (name: string, ...rest: any[]) => {
    handlers.set(name, rest[rest.length - 1]);
    return origTool(name, ...rest);
  };
  registerFn(server);
  return handlers;
}

describe("v2.1.0 Gap-Closure Suite — Shapes, Parallax, Keying, Color Match, Audio FX & Lottie", () => {
  let tmpDir: string;
  const origHome = process.env.AE_BRIDGE_HOME;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-bridge-v21-"));
    process.env.AE_BRIDGE_HOME = tmpDir;
  });

  afterEach(() => {
    setCallDispatcher(null);
    if (origHome === undefined) delete process.env.AE_BRIDGE_HOME;
    else process.env.AE_BRIDGE_HOME = origHome;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("validates new shape operators (zigZag, puckerBloat, twist, wiggleTransform) and rejects mismatched settings", () => {
    expect(
      addShapeOperatorSchema.safeParse({
        layerRef: { index: 1 },
        operator: "zigZag",
        settings: { size: 14, ridgesPerSegment: 6, points: "smooth" }
      }).success
    ).toBe(true);

    expect(
      addShapeOperatorSchema.safeParse({
        layerRef: { index: 1 },
        operator: "puckerBloat",
        settings: { amount: 45 }
      }).success
    ).toBe(true);

    expect(
      addShapeOperatorSchema.safeParse({
        layerRef: { index: 1 },
        operator: "twist",
        settings: { angle: 120, center: [0, 0] }
      }).success
    ).toBe(true);

    expect(
      addShapeOperatorSchema.safeParse({
        layerRef: { index: 1 },
        operator: "wiggleTransform",
        settings: { wigglesPerSecond: 3, position: [20, 15], rotation: 10 }
      }).success
    ).toBe(true);

    // Twist should reject Trim-only 'start'
    expect(
      addShapeOperatorSchema.safeParse({
        layerRef: { index: 1 },
        operator: "twist",
        settings: { start: 25 }
      }).success
    ).toBe(false);
  });

  it("ae_loop_property builds clean loopOut / loopIn expressions and dispatches ae_set_expression", async () => {
    const calls: Array<{ method: string; params: any }> = [];
    setCallDispatcher(async (method, params) => {
      calls.push({ method, params });
      return { ok: true };
    });

    const handlers = createToolHarness(registerAnimationTools);
    const loopHandler = handlers.get("ae_loop_property")!;

    const res1 = await loopHandler({
      layerRef: { index: 1 },
      path: "position",
      direction: "out",
      type: "pingpong",
      numKeyframes: 2
    });
    expect(res1.isError).toBeUndefined();
    expect(calls[0].method).toBe("ae_set_expression");
    expect(calls[0].params.expression).toBe('loopOut("pingpong", 2)');

    const res2 = await loopHandler({
      layerRef: { index: 1 },
      path: "rotation",
      direction: "in",
      type: "continue",
      numKeyframes: 0
    });
    expect(res2.isError).toBeUndefined();
    expect(calls[1].params.expression).toBe('loopIn("continue")');
  });

  it("computes accurate optical shot-to-shot color match grades with sharp and applies Lumetri via ae_match_color", async () => {
    const darkCoolBuf = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 40, g: 55, b: 95 } }
    })
      .png()
      .toBuffer();

    const brightWarmBuf = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 215, g: 165, b: 100 } }
    })
      .png()
      .toBuffer();

    const targetStats = await computeShotColorStats(darkCoolBuf);
    const refStats = await computeShotColorStats(brightWarmBuf);
    const grade = computeColorMatchGrade(targetStats, refStats, 1.0);

    // Dark cool shot matched to bright warm reference must increase exposure & temperature
    expect(grade.exposure).toBeGreaterThan(1.0);
    expect(grade.temperature).toBeGreaterThan(20);

    const refPath = path.join(tmpDir, "ref_warm.png");
    fs.writeFileSync(refPath, brightWarmBuf);

    let gradedParams: any = null;
    setCallDispatcher(async (method, params: any) => {
      if (method === "ae_preview_layer_isolated" && params.outputPath) {
        fs.mkdirSync(path.dirname(params.outputPath), { recursive: true });
        fs.writeFileSync(params.outputPath, darkCoolBuf);
        return { ok: true };
      }
      if (method === "ae_color_grade") {
        gradedParams = params;
        return { ok: true };
      }
      return { ok: true };
    });

    const handlers = createToolHarness(registerColorTools);
    const res = await handlers.get("ae_match_color")!({
      targetLayerRef: { index: 2 },
      referenceImagePath: refPath,
      strength: 0.85,
      dryRun: false,
      time: 0
    });
    expect(res.isError).toBeUndefined();
    expect(gradedParams).not.toBeNull();
    expect(gradedParams.exposure).toBeGreaterThan(0.8);
    expect(gradedParams.temperature).toBeGreaterThan(15);
  });

  it("compiles shapes, text, solids, parenting, and eased keyframes into standards-compliant Lottie v5.9.6 JSON", async () => {
    const sampleSceneGraph = {
      version: "2.1",
      comp: { name: "HeroBadge", width: 1080, height: 1080, duration: 3, frameRate: 60 },
      layers: [
        {
          index: 1,
          name: "AnimatedRing",
          type: "shape",
          inPoint: 0,
          outPoint: 3,
          enabled: true,
          parentIndex: 2,
          transform: {
            position: [540, 540, 0],
            scale: [100, 100, 100],
            opacity: 100,
            keyframes: {
              opacity: [
                { time: 0, value: 0, outInfluence: 70 },
                { time: 0.5, value: 100, inInfluence: 75 }
              ]
            }
          },
          shapes: [
            {
              kind: "group" as const,
              name: "RingGroup",
              items: [
                { kind: "ellipse" as const, size: [400, 400], position: [0, 0] },
                { kind: "stroke" as const, color: [0.2, 0.8, 1], width: 12, opacity: 100 },
                {
                  kind: "trim" as const,
                  start: 0,
                  end: 100,
                  keyframes: {
                    end: [
                      { time: 0, value: 0 },
                      { time: 1, value: 100 }
                    ]
                  }
                }
              ]
            }
          ]
        },
        {
          index: 2,
          name: "MasterNull",
          type: "null",
          inPoint: 0,
          outPoint: 3,
          enabled: true
        },
        {
          index: 3,
          name: "TitleText",
          type: "text",
          inPoint: 0,
          outPoint: 3,
          enabled: true,
          threeD: true,
          text: { content: "AE BRIDGE 2.1", fontSize: 72, font: "Inter-Bold", fillColor: [1, 1, 1], justification: "center" }
        },
        {
          index: 4,
          name: "BG",
          type: "solid",
          inPoint: 0,
          outPoint: 3,
          enabled: true,
          solid: { color: [0.05, 0.08, 0.12], width: 1080, height: 1080 },
          effects: [{ name: "Glow", matchName: "ADBE Glo2", enabled: true }]
        }
      ]
    };

    const compiled = compileSceneGraphToLottie(sampleSceneGraph);
    expect(compiled.lottie.v).toBe("5.9.6");
    expect(compiled.lottie.fr).toBe(60);
    expect(compiled.lottie.op).toBe(180);
    expect(compiled.layersExported).toBe(4);
    expect(compiled.animatedProperties).toBe(2); // opacity + trim end
    expect(compiled.warnings.some((w) => w.includes("3D"))).toBe(true);
    expect(compiled.warnings.some((w) => w.includes("raster AE effect"))).toBe(true);

    const layers = compiled.lottie.layers as any[];
    expect(layers[0].ty).toBe(4); // shape
    expect(layers[0].parent).toBe(2);
    expect(layers[0].ks.o.a).toBe(1);
    expect(layers[0].shapes[0].ty).toBe("gr");
    expect(layers[0].shapes[0].it.some((x: any) => x.ty === "tm" && x.e.a === 1)).toBe(true);
    expect(layers[1].ty).toBe(3); // null
    expect(layers[2].ty).toBe(5); // text
    expect(layers[3].ty).toBe(1); // solid

    // End-to-end ae_export_lottie tool test writing to disk
    setCallDispatcher(async (method) => {
      if (method === "ae_export_scene_graph") return sampleSceneGraph;
      return { ok: true };
    });

    const outPath = path.join(tmpDir, "hero_badge.lottie.json");
    const renderHandlers = createToolHarness(registerRenderTools);
    const exportRes = await renderHandlers.get("ae_export_lottie")!({
      outputPath: outPath,
      pretty: true,
      includeHiddenLayers: false
    });
    expect(exportRes.isError).toBeUndefined();
    const meta = JSON.parse(exportRes.content[0].text);
    expect(meta.exported).toBe(true);
    expect(meta.layersExported).toBe(4);
    expect(fs.existsSync(outPath)).toBe(true);
    const written = JSON.parse(fs.readFileSync(outPath, "utf-8"));
    expect(written.v).toBe("5.9.6");
    expect(written.nm).toBe("HeroBadge");
  });

  it("keeps all modified ExtendScript JSX files strictly ES3 compliant (no let/const/arrow/template literals)", () => {
    const jsxFiles = [
      "cep-panel/jsx/tools/shapes.jsx",
      "cep-panel/jsx/tools/layers.jsx",
      "cep-panel/jsx/tools/text.jsx",
      "cep-panel/jsx/tools/footage.jsx",
      "cep-panel/jsx/tools/scene3d.jsx",
      "cep-panel/jsx/tools/effects.jsx",
      "cep-panel/jsx/tools/audio.jsx",
      "cep-panel/jsx/tools/scenegraph.jsx"
    ];

    for (const rel of jsxFiles) {
      const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf-8");
      // Strip single-line and multi-line comments before syntax scanning
      const stripped = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      expect(stripped, `${rel} must not use const/let`).not.toMatch(/\b(const|let)\s+[A-Za-z_$]/);
      expect(stripped, `${rel} must not use arrow functions`).not.toMatch(/=>/);
      expect(stripped, `${rel} must not use template literals`).not.toContain("`");
    }
  });
});
