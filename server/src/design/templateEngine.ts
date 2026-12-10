/**
 * Parametric Title Template Engine (A2 & A3 — v2.3).
 * Loads server/templates/titles/*.json, resolves tokens/styles/fonts/layout inside safe areas,
 * and compiles deterministic chunked build payloads with `aeb:spec=<hash>:role=<role>` tags.
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import {
  clampOpticsParams,
  getMinTextSizeForComp,
  getTitleSafeRect,
  inferSafeAreaProfile,
  OPTICS_PROFILES,
  resolveFontRole,
  type AspectPreset,
  type DesignGenre,
  type OpticsProfileName
} from "./rules.js";
import {
  titleSpecSchema,
  titleTemplateFileSchema,
  type TitlePalette,
  type TitleRoleKind,
  type TitleSpec,
  type TitleTemplateFile
} from "./titleSpec.js";
import {
  applyTextCase,
  balanceLines,
  computeOpticalKerningPairs,
  computeRuleLeading,
  computeRuleTracking,
  enforceTitleSubtitleHierarchy,
  estimateTextBoxPx,
  type KerningAdjustment
} from "./typesetter.js";
import { compileChoreographyPlan, type CompiledChoreographyPlan } from "./choreography.js";
import type { StyleDefinition } from "../director/styles.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function getTitleTemplatesDir(): string {
  const candidates = [
    path.resolve(__dirname, "../../templates/titles"),
    path.resolve(__dirname, "../../../server/templates/titles"),
    path.resolve(process.cwd(), "templates/titles"),
    path.resolve(process.cwd(), "server/templates/titles")
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
      return dir;
    }
  }
  return candidates[0];
}

export function listTitleTemplates(filter?: { genre?: string; query?: string }): TitleTemplateFile[] {
  const dir = getTitleTemplatesDir();
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const list: TitleTemplateFile[] = [];

  for (const file of files) {
    const raw = fs.readFileSync(path.join(dir, file), "utf-8");
    const parsed = titleTemplateFileSchema.parse(JSON.parse(raw));
    list.push(parsed);
  }

  let filtered = list;
  if (filter?.genre) {
    const g = filter.genre.trim().toLowerCase();
    filtered = filtered.filter((t) => t.genre.toLowerCase() === g);
  }
  if (filter?.query) {
    const q = filter.query.trim().toLowerCase();
    filtered = filtered.filter(
      (t) =>
        t.id.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q) ||
        t.bestFor.toLowerCase().includes(q) ||
        t.genre.toLowerCase().includes(q)
    );
  }
  return filtered;
}

export function getTitleTemplateById(templateId: string): TitleTemplateFile | null {
  const all = listTitleTemplates();
  const target = templateId.trim().toLowerCase();
  return (
    all.find((t) => t.id.toLowerCase() === target) ??
    all.find((t) => t.name.toLowerCase() === target) ??
    null
  );
}

export function selectTemplateForGenre(genre?: string): TitleTemplateFile {
  const all = listTitleTemplates();
  if (all.length === 0) {
    throw new Error("No title templates found in server/templates/titles/.");
  }
  if (!genre) return all.find((t) => t.id === "prestigeDrama") ?? all[0];
  const g = genre.trim().toLowerCase();
  const byId = all.find((t) => t.id.toLowerCase() === g);
  if (byId) return byId;
  const byGenre = all.find((t) => t.genre.toLowerCase() === g);
  if (byGenre) return byGenre;
  const byBestFor = all.find(
    (t) => t.mood.toLowerCase().includes(g) || t.bestFor.toLowerCase().includes(g)
  );
  return byBestFor ?? all[0];
}

export interface CompiledRoleLayer {
  role: TitleRoleKind;
  layerName: string;
  commentTag: string;
  text: string;
  rawText: string;
  font: string;
  fontRole: string;
  fallbackUsed: boolean;
  fontSize: number;
  weight: string;
  tracking: number;
  leading: number;
  leadingRatio: number;
  alignment: "left" | "center" | "right";
  color: string;
  position: [number, number];
  maxBoxWidth: number;
  estimatedBox: { width: number; height: number; lines: number };
  kerningPairs: KerningAdjustment[];
  is3D: boolean;
  extrusionDepth: number;
  required: boolean;
  accentBar: boolean;
}

export interface CompiledTitleBuild {
  specHash: string;
  compName: string;
  spec: TitleSpec;
  safeRect: { left: number; top: number; right: number; bottom: number; width: number; height: number };
  safeAreaProfile: string;
  roles: CompiledRoleLayer[];
  choreography: CompiledChoreographyPlan;
  optics: {
    profile: string;
    intensity: number;
    protectText: boolean;
    params: ReturnType<typeof clampOpticsParams> | null;
  };
  lighting: {
    rig: string;
    intensity: number;
    lightSweepCount: number;
  };
  /** Chunked <= 25 operations metadata for non-blocking bridge dispatch */
  chunks: Array<{ chunkIndex: number; opCount: number; roles: string[] }>;
}

const ASPECT_DIMENSIONS: Record<AspectPreset, [number, number]> = {
  "16:9": [1920, 1080],
  "2.39:1": [1920, 1080],
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:5": [1080, 1350]
};

function replaceTokens(input: string, tokens: Record<string, string>): string {
  return input.replace(/\{\{([A-Z0-9_]+)\}\}/g, (_m, key: string) => {
    if (Object.prototype.hasOwnProperty.call(tokens, key) && tokens[key] !== undefined) {
      return tokens[key];
    }
    return key;
  });
}

export interface ResolveTitleSpecOptions {
  templateId?: string;
  genre?: DesignGenre | string;
  text?: string;
  subtitle?: string;
  kicker?: string;
  roles?: Partial<Record<TitleRoleKind, string>>;
  compName?: string;
  duration?: number;
  aspect?: AspectPreset;
  width?: number;
  height?: number;
  fps?: number;
  style?: StyleDefinition | null;
  paletteOverride?: Partial<TitlePalette>;
  syncTo?: number[];
  installedFonts?: string[];
  specOverride?: TitleSpec;
}

export function resolveTitleSpec(options: ResolveTitleSpecOptions): TitleSpec {
  let baseSpec: TitleSpec;
  let defaultTokens: Record<string, string> = {};

  if (options.specOverride) {
    baseSpec = titleSpecSchema.parse(JSON.parse(JSON.stringify(options.specOverride)));
  } else {
    const tpl = options.templateId
      ? getTitleTemplateById(options.templateId)
      : selectTemplateForGenre(options.genre);
    if (!tpl) {
      throw new Error(`Title template '${options.templateId}' not found.`);
    }
    defaultTokens = { ...tpl.tokens };
    baseSpec = titleSpecSchema.parse(JSON.parse(JSON.stringify(tpl.spec)));
  }

  // Merge user text / roles into token map
  const tokenMap: Record<string, string> = { ...defaultTokens };
  if (options.text) {
    tokenMap.TITLE = options.text;
    tokenMap.NAME = options.text;
    tokenMap.QUOTE = options.text;
    tokenMap.BRAND = options.text;
    tokenMap.CTA = options.text;
  }
  if (options.subtitle) {
    tokenMap.SUBTITLE = options.subtitle;
    tokenMap.ROLE = options.subtitle;
    tokenMap.HANDLE = options.subtitle;
  }
  if (options.kicker) {
    tokenMap.KICKER = options.kicker;
    tokenMap.NUMERAL = options.kicker;
  }
  if (options.roles) {
    for (const [roleKey, val] of Object.entries(options.roles)) {
      if (typeof val === "string" && val.trim()) {
        tokenMap[roleKey.toUpperCase()] = val.trim();
      }
    }
  }

  // Resolve canvas dimensions & aspect
  const aspect = options.aspect ?? baseSpec.canvas.aspect;
  const [defaultW, defaultH] = ASPECT_DIMENSIONS[aspect] ?? [1920, 1080];
  baseSpec.canvas.aspect = aspect;
  baseSpec.canvas.width = options.width ?? (options.aspect ? defaultW : baseSpec.canvas.width);
  baseSpec.canvas.height = options.height ?? (options.aspect ? defaultH : baseSpec.canvas.height);
  if (options.fps) baseSpec.canvas.fps = options.fps;
  if (options.duration) baseSpec.canvas.duration = options.duration;
  if (options.aspect) {
    baseSpec.layout.safeAreaProfile = inferSafeAreaProfile(
      baseSpec.canvas.width,
      baseSpec.canvas.height,
      aspect
    );
  }

  // Apply style palette if supplied
  if (options.style) {
    const sp = options.style.palette;
    baseSpec.palette = {
      bg: typeof sp.bg === "string" ? sp.bg : baseSpec.palette.bg,
      surface: typeof sp.surface === "string" ? sp.surface : baseSpec.palette.surface,
      primary: typeof sp.primary === "string" ? sp.primary : baseSpec.palette.primary,
      secondary: typeof sp.secondary === "string" ? sp.secondary : baseSpec.palette.secondary,
      accent: typeof sp.accent === "string" ? sp.accent : baseSpec.palette.accent,
      text: typeof sp.text === "string" ? sp.text : baseSpec.palette.text,
      glow: typeof sp.glow === "string" ? sp.glow : baseSpec.palette.glow
    };
  }
  if (options.paletteOverride) {
    baseSpec.palette = { ...baseSpec.palette, ...options.paletteOverride };
  }

  // Apply role token substitutions & direct role text overrides
  baseSpec.roles = baseSpec.roles.map((r) => {
    let text = replaceTokens(r.text, tokenMap);
    if (options.roles && options.roles[r.role]) {
      text = options.roles[r.role]!;
    } else if (r.role === "title" && options.text) {
      text = options.text;
    } else if ((r.role === "subtitle" || r.role === "role") && options.subtitle) {
      text = options.subtitle;
    } else if (r.role === "kicker" && options.kicker) {
      text = options.kicker;
    }
    return { ...r, text };
  });

  if (options.syncTo && options.syncTo.length > 0) {
    baseSpec.motion.syncTo = options.syncTo;
  }

  return titleSpecSchema.parse(baseSpec);
}

export function computeSpecHash(spec: TitleSpec): string {
  return crypto
    .createHash("sha1")
    .update(JSON.stringify(spec))
    .digest("hex")
    .slice(0, 8);
}

/**
 * Compiles a validated TitleSpec into exact typography, safe-area positions,
 * choreography timing, clamped optics parameters, and deterministic layer tags.
 */
export function compileTitleSpec(
  specInput: TitleSpec,
  options?: { compName?: string; installedFonts?: string[] }
): CompiledTitleBuild {
  const spec = titleSpecSchema.parse(specInput);
  const specHash = computeSpecHash(spec);
  const { width, height, aspect, duration } = spec.canvas;
  const safeAreaProfile =
    spec.layout.safeAreaProfile ?? inferSafeAreaProfile(width, height, aspect);
  const safeRect = getTitleSafeRect(width, height, safeAreaProfile, aspect);
  const shortEdgeScale = Math.min(width, height) / 1080;

  // 1. Compute modular font sizes & enforce title/subtitle >= 1.6x ratio
  const rawSizes = spec.roles.map((r) => {
    const base1080 = r.fontSize
      ? r.fontSize
      : Math.round(spec.layout.baseFontSize1080p * Math.pow(spec.layout.typeScaleRatio, r.scaleStep));
    const minKind =
      r.role === "name"
        ? "lowerThirdName"
        : r.role === "role"
          ? "lowerThirdRole"
          : r.role === "body"
            ? "body"
            : r.role === "kicker"
              ? "kicker"
              : r.role === "subtitle"
                ? "subtitle"
                : r.role === "credit"
                  ? "credit"
                  : "title";
    const minPx = getMinTextSizeForComp(minKind, height, width);
    return Math.max(minPx, Math.round(base1080 * shortEdgeScale));
  });

  const titleIdx = spec.roles.findIndex((r) => r.role === "title" || r.role === "name");
  const subIdx = spec.roles.findIndex((r) => r.role === "subtitle" || r.role === "role");
  if (titleIdx >= 0 && subIdx >= 0) {
    const minSub = getMinTextSizeForComp(
      spec.roles[subIdx].role === "role" ? "lowerThirdRole" : "subtitle",
      height,
      width
    );
    const enforced = enforceTitleSubtitleHierarchy(
      rawSizes[titleIdx],
      rawSizes[subIdx],
      spec.constraints.minTitleSubtitleRatio ?? 1.6,
      minSub
    );
    rawSizes[titleIdx] = enforced.titleSize;
    rawSizes[subIdx] = enforced.subtitleSize;
  }

  // 2. Typeset each role inside safeRect width
  const maxBoxWidth = Math.round(
    spec.layout.grid === "lowerThirdLeft"
      ? safeRect.width * 0.62
      : spec.layout.grid === "splitAsymmetric"
        ? safeRect.width * 0.72
        : safeRect.width * 0.88
  );

  const compiledRoles: CompiledRoleLayer[] = spec.roles.map((r, idx) => {
    const fontResolution = r.fontOverride
      ? { font: r.fontOverride, fallbackUsed: false, matchedFromInstalled: true }
      : resolveFontRole(r.fontRole, options?.installedFonts);
    let fontSize = rawSizes[idx];
    const cased = applyTextCase(r.text, r.case);
    const tracking = computeRuleTracking(
      r.case,
      fontSize,
      r.role === "body",
      r.tracking
    );
    const isDisplay = r.role === "title" || r.role === "name" || r.role === "logo";
    const leadingRatio =
      r.leadingRatio ?? (isDisplay ? 1.08 : 1.26);

    // Balance lines and auto-fit if estimated width exceeds maxBoxWidth
    const measureStr = (str: string) =>
      estimateTextBoxPx(str, fontSize, tracking, leadingRatio).width;
    let balanced = balanceLines(cased, maxBoxWidth, r.maxLines, measureStr);
    let est = estimateTextBoxPx(balanced.text, fontSize, tracking, leadingRatio);

    const [minFit, maxFit] = spec.constraints.autoFitRange;
    const minRolePx = Math.max(
      Math.round(minFit * shortEdgeScale),
      getMinTextSizeForComp(
        r.role === "role" ? "lowerThirdRole" : r.role === "subtitle" ? "subtitle" : r.role === "kicker" ? "kicker" : "body",
        height,
        width
      )
    );
    while (est.width > maxBoxWidth && fontSize > minRolePx) {
      fontSize = Math.max(minRolePx, Math.floor(fontSize * 0.92));
      balanced = balanceLines(cased, maxBoxWidth, r.maxLines, (s) =>
        estimateTextBoxPx(s, fontSize, tracking, leadingRatio).width
      );
      est = estimateTextBoxPx(balanced.text, fontSize, tracking, leadingRatio);
    }
    fontSize = Math.min(Math.round(maxFit * shortEdgeScale), fontSize);

    const leading = computeRuleLeading(fontSize, isDisplay ? "display" : "body", leadingRatio);
    const color = spec.palette[r.colorRole] ?? spec.palette.text;

    return {
      role: r.role,
      layerName: `TITLE::${r.role}`,
      commentTag: `aeb:spec=${specHash}:role=${r.role}`,
      text: balanced.text,
      rawText: r.text,
      font: fontResolution.font,
      fontRole: r.fontRole,
      fallbackUsed: fontResolution.fallbackUsed,
      fontSize,
      weight: r.weight,
      tracking,
      leading,
      leadingRatio: Math.round((leading / Math.max(1, fontSize)) * 100) / 100,
      alignment: r.alignment,
      color,
      position: [Math.round(width * 0.5), Math.round(height * 0.5)],
      maxBoxWidth,
      estimatedBox: est,
      kerningPairs: computeOpticalKerningPairs(balanced.text, fontSize),
      is3D: Boolean(r.is3D),
      extrusionDepth: r.extrusionDepth ?? 0,
      required: Boolean(r.required),
      accentBar: Boolean(r.accentBar)
    };
  });

  // 3. Position stacked roles inside safeRect
  const gapPx = Math.round(spec.layout.verticalGapPx * shortEdgeScale);
  const totalStackHeight =
    compiledRoles.reduce((acc, r) => acc + r.estimatedBox.height, 0) +
    Math.max(0, compiledRoles.length - 1) * gapPx;

  let anchorX = safeRect.left + safeRect.width * spec.layout.anchorX;
  let startY: number;

  if (spec.layout.grid === "lowerThirdLeft") {
    anchorX = safeRect.left + Math.round(safeRect.width * 0.04);
    startY = Math.max(
      safeRect.top,
      safeRect.bottom - totalStackHeight - Math.round(safeRect.height * 0.06)
    );
  } else if (spec.layout.grid === "splitAsymmetric") {
    anchorX = safeRect.left + Math.round(safeRect.width * 0.1);
    startY = safeRect.top + (safeRect.height - totalStackHeight) * 0.48;
  } else if (spec.layout.grid === "chapterNumeral") {
    anchorX = safeRect.left + safeRect.width * 0.5;
    startY = safeRect.top + (safeRect.height - totalStackHeight) * 0.45;
  } else {
    anchorX = safeRect.left + safeRect.width * spec.layout.anchorX;
    startY = safeRect.top + (safeRect.height - totalStackHeight) * spec.layout.anchorY;
  }

  // Clamp stack cleanly inside safeRect vertical bounds
  startY = Math.max(safeRect.top + 8, Math.min(safeRect.bottom - totalStackHeight - 8, startY));

  let cursorY = startY;
  for (const roleLayer of compiledRoles) {
    let x = anchorX;
    if (roleLayer.alignment === "left") {
      x = Math.max(safeRect.left + 8, Math.min(safeRect.right - roleLayer.estimatedBox.width - 8, anchorX));
    } else if (roleLayer.alignment === "right") {
      x = Math.min(safeRect.right - 8, Math.max(safeRect.left + roleLayer.estimatedBox.width + 8, anchorX));
    } else {
      const halfW = roleLayer.estimatedBox.width / 2;
      x = Math.max(safeRect.left + halfW + 8, Math.min(safeRect.right - halfW - 8, anchorX));
    }
    const centerY = cursorY + roleLayer.estimatedBox.height / 2;
    roleLayer.position = [Math.round(x), Math.round(centerY)];
    cursorY += roleLayer.estimatedBox.height + gapPx;
  }

  // 4. Choreography timing obeying reading-time rule
  const allText = compiledRoles.map((r) => r.rawText).join(" ");
  const choreography = compileChoreographyPlan({
    preset: spec.motion.preset,
    text: allText,
    compDuration: duration,
    curve: spec.motion.curve,
    timing: spec.motion.timing,
    staggerMs: spec.motion.staggerMs,
    holdScaleDriftPct: spec.motion.holdScaleDriftPct,
    syncTo: spec.motion.syncTo
  });

  // Update spec canvas duration if reading time requires longer hold
  if (choreography.timing.totalDuration > spec.canvas.duration) {
    spec.canvas.duration = Math.ceil(choreography.timing.totalDuration * 10) / 10;
  }

  // 5. Clamped optics parameters
  const opticsParams =
    spec.optics.profile !== "none"
      ? clampOpticsParams(
          OPTICS_PROFILES[spec.optics.profile as OpticsProfileName],
          spec.optics.intensity,
          width
        )
      : null;

  // 6. Chunk plan (<= 25 ops per batch)
  const chunks: CompiledTitleBuild["chunks"] = [];
  const CHUNK_SIZE = 25;
  for (let i = 0; i < compiledRoles.length; i += CHUNK_SIZE) {
    const slice = compiledRoles.slice(i, i + CHUNK_SIZE);
    chunks.push({
      chunkIndex: chunks.length,
      opCount: slice.length * 3,
      roles: slice.map((r) => r.role)
    });
  }

  const compName = options?.compName ?? `${spec.name.replace(/[^A-Za-z0-9 _-]/g, "")}_${specHash}`;

  return {
    specHash,
    compName,
    spec,
    safeRect,
    safeAreaProfile,
    roles: compiledRoles,
    choreography,
    optics: {
      profile: spec.optics.profile,
      intensity: spec.optics.intensity,
      protectText: spec.optics.protectText,
      params: opticsParams
    },
    lighting: {
      rig: spec.lighting.rig,
      intensity: spec.lighting.intensity,
      lightSweepCount: Math.min(1, spec.lighting.lightSweepCount)
    },
    chunks
  };
}
