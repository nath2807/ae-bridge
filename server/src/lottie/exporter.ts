export interface SceneGraphKeyframe {
  time: number;
  value: number | number[];
  inInfluence?: number;
  outInfluence?: number;
}

export interface SceneGraphShapeItem {
  kind: "group" | "rect" | "ellipse" | "star" | "path" | "fill" | "stroke" | "trim";
  name?: string;
  items?: SceneGraphShapeItem[];
  size?: number[];
  position?: number[];
  roundness?: number;
  points?: number;
  outerRadius?: number;
  innerRadius?: number;
  rotation?: number;
  starType?: number;
  vertices?: number[][];
  inTangents?: number[][];
  outTangents?: number[][];
  closed?: boolean;
  color?: number[];
  opacity?: number;
  width?: number;
  lineCap?: number;
  lineJoin?: number;
  start?: number;
  end?: number;
  offset?: number;
  keyframes?: Record<string, SceneGraphKeyframe[]>;
}

export interface SceneGraphLayer {
  index: number;
  name: string;
  type: string;
  inPoint?: number;
  outPoint?: number;
  startTime?: number;
  threeD?: boolean;
  enabled?: boolean;
  parentIndex?: number | null;
  transform?: {
    position?: number[];
    scale?: number[];
    rotation?: number;
    opacity?: number;
    anchorPoint?: number[];
    keyframes?: Record<string, SceneGraphKeyframe[]>;
  };
  text?: {
    content?: string;
    fontSize?: number;
    font?: string;
    fillColor?: number[];
    justification?: string;
  };
  solid?: {
    color?: number[];
    width?: number;
    height?: number;
  };
  shapes?: SceneGraphShapeItem[];
  effects?: Array<{ name?: string; matchName?: string; enabled?: boolean }>;
}

export interface SceneGraphInput {
  version?: string;
  comp?: {
    name?: string;
    width?: number;
    height?: number;
    duration?: number;
    frameRate?: number;
    bgColor?: number[];
  };
  layers?: SceneGraphLayer[];
}

export interface LottieCompileOptions {
  includeHiddenLayers?: boolean;
}

export interface LottieCompileResult {
  lottie: Record<string, unknown>;
  layersExported: number;
  animatedProperties: number;
  warnings: string[];
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function rgbToHex(rgb?: number[]): string {
  const r = Math.round(clamp01(rgb?.[0] ?? 0.5) * 255);
  const g = Math.round(clamp01(rgb?.[1] ?? 0.5) * 255);
  const b = Math.round(clamp01(rgb?.[2] ?? 0.5) * 255);
  return (
    "#" +
    [r, g, b]
      .map((c) => c.toString(16).padStart(2, "0"))
      .join("")
  );
}

function normalizeRgba(rgb?: number[]): [number, number, number, number] {
  return [
    Number(clamp01(rgb?.[0] ?? 1).toFixed(4)),
    Number(clamp01(rgb?.[1] ?? 1).toFixed(4)),
    Number(clamp01(rgb?.[2] ?? 1).toFixed(4)),
    1
  ];
}

function toVec2(val: unknown, fallback: [number, number] = [0, 0]): [number, number] {
  if (Array.isArray(val) && val.length >= 2) {
    return [Number(val[0]) || 0, Number(val[1]) || 0];
  }
  return fallback;
}

function toVec3(val: unknown, fallback: [number, number, number] = [0, 0, 0]): [number, number, number] {
  if (Array.isArray(val) && val.length >= 2) {
    return [Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2] ?? fallback[2]) || 0];
  }
  return fallback;
}

function buildLottieProperty(
  staticVal: number | number[],
  keyframes: SceneGraphKeyframe[] | undefined,
  fps: number,
  isMultiDim: boolean,
  counter: { animated: number }
): Record<string, unknown> {
  if (!keyframes || keyframes.length < 2) {
    const val = keyframes && keyframes.length === 1 ? keyframes[0].value : staticVal;
    return {
      a: 0,
      k: isMultiDim
        ? Array.isArray(val)
          ? val.map((n) => Number(n) || 0)
          : [Number(val) || 0, Number(val) || 0]
        : Array.isArray(val)
          ? Number(val[0]) || 0
          : Number(val) || 0
    };
  }

  counter.animated += 1;
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  const lottieKeys = sorted.map((kf, idx) => {
    const t = Number((kf.time * fps).toFixed(3));
    const sArr = Array.isArray(kf.value)
      ? kf.value.map((n) => Number(n) || 0)
      : [Number(kf.value) || 0];

    if (idx === sorted.length - 1) {
      return { t, s: sArr };
    }

    const outInf = clamp01((kf.outInfluence ?? 33) / 100);
    const nextKf = sorted[idx + 1];
    const inInf = clamp01((nextKf.inInfluence ?? 33) / 100);
    const ox = Number(Math.max(0.05, Math.min(0.95, outInf)).toFixed(3));
    const ix = Number(Math.max(0.05, Math.min(0.95, 1 - inInf)).toFixed(3));

    return {
      t,
      s: sArr,
      o: { x: isMultiDim ? sArr.map(() => ox) : [ox], y: isMultiDim ? sArr.map(() => 0) : [0] },
      i: { x: isMultiDim ? sArr.map(() => ix) : [ix], y: isMultiDim ? sArr.map(() => 1) : [1] }
    };
  });

  return { a: 1, k: lottieKeys };
}

function convertShapeItems(
  items: SceneGraphShapeItem[],
  fps: number,
  counter: { animated: number }
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];

  for (const item of items) {
    if (item.kind === "group") {
      const inner = convertShapeItems(item.items ?? [], fps, counter);
      // Every Lottie shape group ends with a transform item ("tr")
      inner.push({
        ty: "tr",
        p: { a: 0, k: [0, 0] },
        a: { a: 0, k: [0, 0] },
        s: { a: 0, k: [100, 100] },
        r: { a: 0, k: 0 },
        o: { a: 0, k: 100 },
        sk: { a: 0, k: 0 },
        sa: { a: 0, k: 0 },
        nm: "Transform"
      });
      out.push({
        ty: "gr",
        nm: item.name || "Group",
        it: inner
      });
    } else if (item.kind === "rect") {
      out.push({
        ty: "rc",
        d: 1,
        nm: item.name || "Rectangle Path",
        s: buildLottieProperty(toVec2(item.size, [100, 100]), item.keyframes?.size, fps, true, counter),
        p: buildLottieProperty(toVec2(item.position, [0, 0]), item.keyframes?.position, fps, true, counter),
        r: buildLottieProperty(item.roundness ?? 0, item.keyframes?.roundness, fps, false, counter)
      });
    } else if (item.kind === "ellipse") {
      out.push({
        ty: "el",
        d: 1,
        nm: item.name || "Ellipse Path",
        s: buildLottieProperty(toVec2(item.size, [100, 100]), item.keyframes?.size, fps, true, counter),
        p: buildLottieProperty(toVec2(item.position, [0, 0]), item.keyframes?.position, fps, true, counter)
      });
    } else if (item.kind === "star") {
      out.push({
        ty: "sr",
        sy: item.starType === 2 ? 2 : 1,
        d: 1,
        nm: item.name || "Polystar Path",
        pt: { a: 0, k: item.points ?? 5 },
        p: { a: 0, k: toVec2(item.position, [0, 0]) },
        r: { a: 0, k: item.rotation ?? 0 },
        or: { a: 0, k: item.outerRadius ?? 100 },
        os: { a: 0, k: 0 },
        ...(item.starType !== 2
          ? { ir: { a: 0, k: item.innerRadius ?? 50 }, is: { a: 0, k: 0 } }
          : {})
      });
    } else if (item.kind === "path") {
      out.push({
        ty: "sh",
        d: 1,
        nm: item.name || "Path",
        ks: {
          a: 0,
          k: {
            c: item.closed !== false,
            v: item.vertices ?? [],
            i: item.inTangents ?? (item.vertices ?? []).map(() => [0, 0]),
            o: item.outTangents ?? (item.vertices ?? []).map(() => [0, 0])
          }
        }
      });
    } else if (item.kind === "fill") {
      out.push({
        ty: "fl",
        nm: item.name || "Fill",
        c: { a: 0, k: normalizeRgba(item.color) },
        o: buildLottieProperty(item.opacity ?? 100, item.keyframes?.opacity, fps, false, counter),
        r: 1
      });
    } else if (item.kind === "stroke") {
      out.push({
        ty: "st",
        nm: item.name || "Stroke",
        c: { a: 0, k: normalizeRgba(item.color) },
        o: buildLottieProperty(item.opacity ?? 100, item.keyframes?.opacity, fps, false, counter),
        w: buildLottieProperty(item.width ?? 2, item.keyframes?.width, fps, false, counter),
        lc: item.lineCap ?? 2,
        lj: item.lineJoin ?? 2,
        ml: 4
      });
    } else if (item.kind === "trim") {
      out.push({
        ty: "tm",
        nm: item.name || "Trim Paths",
        s: buildLottieProperty(item.start ?? 0, item.keyframes?.start, fps, false, counter),
        e: buildLottieProperty(item.end ?? 100, item.keyframes?.end, fps, false, counter),
        o: buildLottieProperty(item.offset ?? 0, item.keyframes?.offset, fps, false, counter),
        m: 1
      });
    }
  }

  return out;
}

function justificationToLottie(raw?: string): number {
  const s = String(raw || "").toLowerCase();
  if (s.includes("right")) return 1;
  if (s.includes("center")) return 2;
  return 0; // left
}

/**
 * Compiles an AE Bridge scene graph (with optional keyframes and shape contents)
 * directly into a standards-compliant Lottie v5.9.6 JSON payload.
 */
export function compileSceneGraphToLottie(
  sceneGraph: SceneGraphInput,
  options: LottieCompileOptions = {}
): LottieCompileResult {
  const comp = sceneGraph.comp ?? {};
  const width = Math.max(1, Math.round(Number(comp.width) || 1920));
  const height = Math.max(1, Math.round(Number(comp.height) || 1080));
  const fps = Math.max(1, Number(comp.frameRate) || 30);
  const duration = Math.max(0.1, Number(comp.duration) || 5);
  const totalFrames = Math.max(1, Math.round(duration * fps));

  const warnings: string[] = [];
  const counter = { animated: 0 };
  const fontSet = new Set<string>();
  const lottieLayers: Array<Record<string, unknown>> = [];

  for (const layer of sceneGraph.layers ?? []) {
    if (layer.enabled === false && !options.includeHiddenLayers) {
      continue;
    }

    if (layer.threeD) {
      warnings.push(`Layer '${layer.name}' is 3D; Lottie web/mobile flattens 3D layers to 2D transforms.`);
    }
    if (layer.effects && layer.effects.length > 0) {
      warnings.push(
        `Layer '${layer.name}' has ${layer.effects.length} raster AE effect(s) (${layer.effects
          .map((e) => e.name || e.matchName)
          .join(", ")}) which are not natively supported in Lottie.`
      );
    }

    const ip = Number(((layer.inPoint ?? 0) * fps).toFixed(3));
    const op = Number(((layer.outPoint ?? duration) * fps).toFixed(3));
    const st = Number(((layer.startTime ?? 0) * fps).toFixed(3));
    const tr = layer.transform ?? {};
    const kfs = tr.keyframes ?? {};

    const ks: Record<string, unknown> = {
      o: buildLottieProperty(tr.opacity ?? 100, kfs.opacity, fps, false, counter),
      r: buildLottieProperty(tr.rotation ?? 0, kfs.rotation, fps, false, counter),
      p: buildLottieProperty(
        toVec3(tr.position, [width / 2, height / 2, 0]),
        kfs.position,
        fps,
        true,
        counter
      ),
      a: buildLottieProperty(toVec3(tr.anchorPoint, [0, 0, 0]), kfs.anchorPoint, fps, true, counter),
      s: buildLottieProperty(toVec3(tr.scale, [100, 100, 100]), kfs.scale, fps, true, counter)
    };

    const baseLayer: Record<string, unknown> = {
      ddd: 0,
      ind: layer.index,
      nm: layer.name || `Layer ${layer.index}`,
      sr: 1,
      ks,
      ao: 0,
      ip,
      op,
      st,
      bm: 0,
      ...(layer.enabled === false ? { hd: true } : {}),
      ...(layer.parentIndex ? { parent: layer.parentIndex } : {})
    };

    if (layer.type === "solid") {
      lottieLayers.push({
        ...baseLayer,
        ty: 1,
        sw: Math.round(layer.solid?.width ?? width),
        sh: Math.round(layer.solid?.height ?? height),
        sc: rgbToHex(layer.solid?.color)
      });
    } else if (layer.type === "null") {
      lottieLayers.push({
        ...baseLayer,
        ty: 3
      });
    } else if (layer.type === "shape") {
      const shapes = convertShapeItems(layer.shapes ?? [], fps, counter);
      if (shapes.length === 0) {
        warnings.push(`Shape layer '${layer.name}' had no serializable vector paths/fills exported.`);
      }
      lottieLayers.push({
        ...baseLayer,
        ty: 4,
        shapes
      });
    } else if (layer.type === "text") {
      const fontName = layer.text?.font || "ArialMT";
      fontSet.add(fontName);
      const fontSize = Number(layer.text?.fontSize) || 48;
      const fc = layer.text?.fillColor ?? [1, 1, 1];
      lottieLayers.push({
        ...baseLayer,
        ty: 5,
        t: {
          d: {
            k: [
              {
                s: {
                  s: fontSize,
                  f: fontName,
                  t: layer.text?.content ?? "",
                  j: justificationToLottie(layer.text?.justification),
                  tr: 0,
                  lh: Number((fontSize * 1.2).toFixed(2)),
                  ls: 0,
                  fc: [
                    Number(clamp01(fc[0] ?? 1).toFixed(4)),
                    Number(clamp01(fc[1] ?? 1).toFixed(4)),
                    Number(clamp01(fc[2] ?? 1).toFixed(4))
                  ]
                },
                t: 0
              }
            ]
          },
          p: {},
          m: { g: 1, a: { a: 0, k: [0, 0] } },
          a: []
        }
      });
    } else {
      warnings.push(
        `Skipped layer '${layer.name}' (type '${layer.type}'): Lottie native export supports shape, text, solid, and null layers.`
      );
    }
  }

  const lottie: Record<string, unknown> = {
    v: "5.9.6",
    fr: fps,
    ip: 0,
    op: totalFrames,
    w: width,
    h: height,
    nm: comp.name || "AE_Bridge_Lottie",
    ddd: 0,
    assets: [],
    ...(fontSet.size > 0
      ? {
          fonts: {
            list: Array.from(fontSet).map((f) => ({
              fName: f,
              fFamily: f.split("-")[0] || f,
              fStyle: f.includes("Bold") ? "Bold" : "Regular",
              ascent: 72
            }))
          }
        }
      : {}),
    layers: lottieLayers
  };

  return {
    lottie,
    layersExported: lottieLayers.length,
    animatedProperties: counter.animated,
    warnings
  };
}
