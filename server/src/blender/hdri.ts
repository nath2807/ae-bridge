import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getHdriDir } from "./locator.js";
import { validateAllowedPath } from "../utils/toolSafety.js";

export const HDRI_PRESET_ALIASES: Record<string, string> = {
  studiosoft: "studio_small_08",
  studiodramatic: "studio_small_09",
  darkstudio: "studio_small_03",
  workshop: "aerodynamics_workshop",
  cityglass: "modern_buildings_2",
  goldensunset: "dranger_suburb",
  naturalforest: "autumn_forest_01"
};

export const RECOMMENDED_HDRIS = [
  "studio_small_08",
  "studio_small_09",
  "studio_small_03",
  "aerodynamics_workshop",
  "modern_buildings_2",
  "dranger_suburb",
  "autumn_forest_01"
] as const;

export interface ResolveHdriOptions {
  hdriPath?: string;
  preset?: string;
  resolution?: "1k" | "2k";
  fetchImpl?: typeof fetch;
}

export interface ResolveHdriResult {
  hdriPath: string;
  name: string;
  resolution: "1k" | "2k";
  source: "local" | "cache" | "polyhaven";
  downloaded: boolean;
  bytes: number;
  folder: string;
}

export function normalizeHdriSlug(raw: string): string {
  const trimmed = String(raw || "").trim();
  const aliasKey = trimmed.toLowerCase().replace(/[\s_-]+/g, "");
  const mapped = HDRI_PRESET_ALIASES[aliasKey] ?? trimmed.toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,80}$/i.test(mapped)) {
    throw new Error(
      `Invalid HDRI preset name '${raw}'. Expected a Poly Haven identifier or studio alias (alphanumeric, '_' or '-').`
    );
  }
  return mapped;
}

export function findCachedHdri(
  hdriDir: string,
  slug: string,
  resolution: "1k" | "2k" = "1k"
): string | null {
  const candidates = [
    `${slug}_${resolution}.hdr`,
    `${slug}_${resolution}.exr`,
    `${slug}_1k.hdr`,
    `${slug}_2k.hdr`,
    `${slug}.hdr`,
    `${slug}.exr`
  ];
  for (const name of candidates) {
    const full = path.join(hdriDir, name);
    try {
      const stat = fs.statSync(full);
      if (stat.isFile() && stat.size > 0) {
        return full.replace(/\\/g, "/");
      }
    } catch {
      // candidate missing
    }
  }
  return null;
}

/**
 * Resolves a local HDRI file, hits the $AE_BRIDGE_HOME/hdri cache, or atomically downloads
 * a CC0 Poly Haven HDRI map into the cache directory.
 */
export async function resolveOrFetchHdri(options: ResolveHdriOptions): Promise<ResolveHdriResult> {
  const resolution: "1k" | "2k" = options.resolution === "2k" ? "2k" : "1k";

  // 1. Explicit local HDRI path
  if (options.hdriPath && options.hdriPath.trim().length > 0) {
    const validated = validateAllowedPath(options.hdriPath);
    if (!fs.existsSync(validated)) {
      throw new Error(`HDRI file not found at: ${validated}`);
    }
    const stat = fs.statSync(validated);
    if (!stat.isFile() || stat.size === 0) {
      throw new Error(`HDRI file is empty or invalid: ${validated}`);
    }
    if (!/\.(hdr|exr)$/i.test(validated)) {
      throw new Error(`Unsupported HDRI format for '${validated}'. Expected .hdr or .exr.`);
    }
    const normalized = validated.replace(/\\/g, "/");
    return {
      hdriPath: normalized,
      name: path.basename(normalized, path.extname(normalized)),
      resolution,
      source: "local",
      downloaded: false,
      bytes: stat.size,
      folder: path.dirname(normalized).replace(/\\/g, "/")
    };
  }

  // 2. Preset / Poly Haven identifier
  const hdriDir = getHdriDir();
  const slug = normalizeHdriSlug(options.preset || "studio_small_08");

  const cached = findCachedHdri(hdriDir, slug, resolution);
  if (cached) {
    const stat = fs.statSync(cached);
    return {
      hdriPath: cached,
      name: slug,
      resolution,
      source: "cache",
      downloaded: false,
      bytes: stat.size,
      folder: hdriDir
    };
  }

  // 3. Atomic download from Poly Haven CDN (CC0)
  const fetcher = options.fetchImpl ?? fetch;
  const cdnUrl = `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/${resolution}/${slug}_${resolution}.hdr`;
  const targetFile = path.join(hdriDir, `${slug}_${resolution}.hdr`).replace(/\\/g, "/");
  const tempFile = path.join(
    hdriDir,
    `.${slug}_${resolution}.${crypto.randomBytes(4).toString("hex")}.tmp`
  );

  try {
    const res = await fetcher(cdnUrl, { redirect: "follow" });
    if (!res.ok) {
      throw new Error(
        `Poly Haven download failed for '${slug}' (${resolution}) with HTTP status ${res.status}.`
      );
    }
    const arrayBuf = await res.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length === 0) {
      throw new Error(`Poly Haven returned an empty HDRI file for '${slug}'.`);
    }

    fs.writeFileSync(tempFile, buf);
    fs.renameSync(tempFile, targetFile);

    return {
      hdriPath: targetFile,
      name: slug,
      resolution,
      source: "polyhaven",
      downloaded: true,
      bytes: buf.length,
      folder: hdriDir
    };
  } catch (err) {
    try {
      if (fs.existsSync(tempFile)) fs.unlinkSync(tempFile);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}
