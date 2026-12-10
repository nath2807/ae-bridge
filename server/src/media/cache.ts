/**
 * Content-Addressed Media Analysis Cache (B0 — v2.4/v2.5).
 * Stores probe.json, shots.json, transcript.json, music.json, loudness.json, and thumbs/
 * under ~/.ae-bridge/media-index/<sha1(path+size+mtime)>/ with LRU eviction (default 5 GB cap).
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getAeBridgeHome } from "../utils/paths.js";

export const DEFAULT_MEDIA_CACHE_MAX_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB

export type MediaArtifactKind = "probe" | "shots" | "transcript" | "music" | "loudness";

export function getMediaIndexRoot(): string {
  const dir = path.join(getAeBridgeHome(), "media-index");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getMediaCacheMaxBytes(): number {
  const raw = Number(process.env.AE_BRIDGE_CACHE_MAX_BYTES);
  if (Number.isFinite(raw) && raw > 0) return raw;
  return DEFAULT_MEDIA_CACHE_MAX_BYTES;
}

export function computeMediaCacheKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  const stat = fs.statSync(resolved);
  const fingerprint = `${resolved.toLowerCase()}|${stat.size}|${Math.round(stat.mtimeMs)}`;
  return crypto.createHash("sha1").update(fingerprint).digest("hex");
}

export function getMediaEntryDir(cacheKey: string): string {
  const dir = path.join(getMediaIndexRoot(), cacheKey);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getMediaThumbsDir(cacheKey: string): string {
  const dir = path.join(getMediaEntryDir(cacheKey), "thumbs");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function touchAccessMarker(entryDir: string): void {
  try {
    const marker = path.join(entryDir, ".last_access");
    fs.writeFileSync(marker, String(Date.now()), "utf-8");
  } catch {}
}

export function readMediaArtifact<T>(cacheKey: string, kind: MediaArtifactKind): T | null {
  const entryDir = path.join(getMediaIndexRoot(), cacheKey);
  const filePath = path.join(entryDir, `${kind}.json`);
  if (!fs.existsSync(filePath)) return null;
  try {
    touchAccessMarker(entryDir);
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
}

export function writeMediaArtifact(
  cacheKey: string,
  kind: MediaArtifactKind,
  data: unknown
): string {
  const entryDir = getMediaEntryDir(cacheKey);
  const filePath = path.join(entryDir, `${kind}.json`);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
  touchAccessMarker(entryDir);
  evictCacheIfNeeded();
  return filePath;
}

function computeDirectorySizeBytes(dirPath: string): number {
  let total = 0;
  if (!fs.existsSync(dirPath)) return 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += computeDirectorySizeBytes(full);
    } else {
      try {
        total += fs.statSync(full).size;
      } catch {}
    }
  }
  return total;
}

function readLastAccessMs(entryDir: string): number {
  const marker = path.join(entryDir, ".last_access");
  try {
    if (fs.existsSync(marker)) {
      const val = Number(fs.readFileSync(marker, "utf-8").trim());
      if (Number.isFinite(val)) return val;
    }
    return fs.statSync(entryDir).mtimeMs;
  } catch {
    return 0;
  }
}

export function evictCacheIfNeeded(maxBytes = getMediaCacheMaxBytes()): {
  evictedKeys: string[];
  totalBytes: number;
} {
  const root = getMediaIndexRoot();
  const entries: Array<{ key: string; dir: string; size: number; lastAccess: number }> = [];
  for (const item of fs.readdirSync(root, { withFileTypes: true })) {
    if (!item.isDirectory()) continue;
    const dir = path.join(root, item.name);
    entries.push({
      key: item.name,
      dir,
      size: computeDirectorySizeBytes(dir),
      lastAccess: readLastAccessMs(dir)
    });
  }

  let totalBytes = entries.reduce((acc, e) => acc + e.size, 0);
  const evictedKeys: string[] = [];
  if (totalBytes <= maxBytes) {
    return { evictedKeys, totalBytes };
  }

  // Sort oldest-accessed first (LRU)
  entries.sort((a, b) => a.lastAccess - b.lastAccess);
  for (const e of entries) {
    if (totalBytes <= maxBytes) break;
    try {
      fs.rmSync(e.dir, { recursive: true, force: true });
      totalBytes -= e.size;
      evictedKeys.push(e.key);
    } catch {}
  }

  return { evictedKeys, totalBytes: Math.max(0, totalBytes) };
}

export interface MediaCacheStatus {
  cacheRoot: string;
  entryCount: number;
  totalBytes: number;
  totalMb: number;
  maxBytes: number;
  entries: Array<{ key: string; sizeBytes: number; artifacts: string[]; lastAccess: number }>;
}

export function getMediaCacheStatus(): MediaCacheStatus {
  const root = getMediaIndexRoot();
  const entries: MediaCacheStatus["entries"] = [];
  let totalBytes = 0;

  for (const item of fs.readdirSync(root, { withFileTypes: true })) {
    if (!item.isDirectory()) continue;
    const dir = path.join(root, item.name);
    const sizeBytes = computeDirectorySizeBytes(dir);
    totalBytes += sizeBytes;
    const artifacts = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => f.replace(/\.json$/, ""));
    entries.push({
      key: item.name,
      sizeBytes,
      artifacts,
      lastAccess: readLastAccessMs(dir)
    });
  }

  return {
    cacheRoot: root,
    entryCount: entries.length,
    totalBytes,
    totalMb: Math.round((totalBytes / (1024 * 1024)) * 100) / 100,
    maxBytes: getMediaCacheMaxBytes(),
    entries
  };
}

export function clearMediaCache(cacheKey?: string): { clearedCount: number } {
  const root = getMediaIndexRoot();
  if (cacheKey) {
    const target = path.join(root, path.basename(cacheKey));
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
      return { clearedCount: 1 };
    }
    return { clearedCount: 0 };
  }
  let clearedCount = 0;
  for (const item of fs.readdirSync(root, { withFileTypes: true })) {
    if (item.isDirectory()) {
      fs.rmSync(path.join(root, item.name), { recursive: true, force: true });
      clearedCount++;
    }
  }
  const idxFile = path.join(root, "index.json");
  if (fs.existsSync(idxFile)) {
    try {
      fs.unlinkSync(idxFile);
    } catch {}
  }
  return { clearedCount };
}

export interface UnifiedMediaIndex {
  updatedAt: string;
  files: Record<string, any>;
}

export function loadUnifiedMediaIndex(): UnifiedMediaIndex {
  const filePath = path.join(getMediaIndexRoot(), "index.json");
  if (!fs.existsSync(filePath)) {
    return { updatedAt: new Date().toISOString(), files: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as UnifiedMediaIndex;
  } catch {
    return { updatedAt: new Date().toISOString(), files: {} };
  }
}

export function saveUnifiedMediaIndex(index: UnifiedMediaIndex): void {
  index.updatedAt = new Date().toISOString();
  const filePath = path.join(getMediaIndexRoot(), "index.json");
  fs.writeFileSync(filePath, JSON.stringify(index, null, 2), "utf-8");
}
