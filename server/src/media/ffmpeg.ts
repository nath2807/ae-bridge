/**
 * Safe FFmpeg / ffprobe Media Worker (B0 — v2.4/v2.5).
 * Strictly uses execFile/spawn with argument arrays (never shell interpolation),
 * enforces concurrency <= 2, timeouts, cancellation, progress parsing, and AE_BRIDGE_ALLOWED_DIRS.
 */

import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import { spawn, execFileSync, type ChildProcess } from "child_process";
import { validateAllowedPath } from "../utils/toolSafety.js";

export interface FfmpegBinaries {
  ffmpeg: string | null;
  ffprobe: string | null;
  version: string | null;
}

export interface MediaJobRecord {
  id: string;
  action: string;
  target: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  progress: { percent: number; outTimeSec?: number };
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  error?: string;
}

const MAX_CONCURRENT_JOBS = 2;
let activeCount = 0;
const waitQueue: Array<() => void> = [];
const mediaJobs = new Map<string, MediaJobRecord>();
const activeProcs = new Map<string, ChildProcess>();

function acquireSlot(): Promise<void> {
  if (activeCount < MAX_CONCURRENT_JOBS) {
    activeCount++;
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    waitQueue.push(() => {
      activeCount++;
      resolve();
    });
  });
}

function releaseSlot(): void {
  activeCount = Math.max(0, activeCount - 1);
  const next = waitQueue.shift();
  if (next) next();
}

function findWinGetFfmpegBinDir(): string | null {
  if (process.platform !== "win32") return null;
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local");
  const pkgRoot = path.join(localAppData, "Microsoft", "WinGet", "Packages");
  if (!fs.existsSync(pkgRoot)) return null;
  try {
    const entries = fs.readdirSync(pkgRoot);
    for (const dir of entries) {
      if (!/ffmpeg/i.test(dir)) continue;
      const pkgPath = path.join(pkgRoot, dir);
      const subEntries = fs.readdirSync(pkgPath);
      for (const sub of subEntries) {
        const binDir = path.join(pkgPath, sub, "bin");
        if (fs.existsSync(path.join(binDir, "ffmpeg.exe"))) {
          return binDir;
        }
      }
      const directBin = path.join(pkgPath, "bin");
      if (fs.existsSync(path.join(directBin, "ffmpeg.exe"))) {
        return directBin;
      }
    }
  } catch {}
  return null;
}

function probeBinaryOnPath(name: string): string | null {
  try {
    const cmd = process.platform === "win32" ? "where.exe" : "which";
    const out = execFileSync(cmd, [name], { encoding: "utf-8", windowsHide: true, timeout: 3000 });
    const first = out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && fs.existsSync(l));
    return first ?? null;
  } catch {
    return null;
  }
}

export function findFfmpegBinaries(): FfmpegBinaries {
  let ffmpeg: string | null = null;
  let ffprobe: string | null = null;

  const envFfmpeg = process.env.AE_BRIDGE_FFMPEG || process.env.FFMPEG_PATH;
  const envFfprobe = process.env.AE_BRIDGE_FFPROBE || process.env.FFPROBE_PATH;

  if (envFfmpeg && fs.existsSync(envFfmpeg)) ffmpeg = envFfmpeg;
  if (envFfprobe && fs.existsSync(envFfprobe)) ffprobe = envFfprobe;

  if (!ffmpeg || !ffprobe) {
    const wingetBin = findWinGetFfmpegBinDir();
    if (wingetBin) {
      const exeExt = process.platform === "win32" ? ".exe" : "";
      if (!ffmpeg && fs.existsSync(path.join(wingetBin, `ffmpeg${exeExt}`))) {
        ffmpeg = path.join(wingetBin, `ffmpeg${exeExt}`);
      }
      if (!ffprobe && fs.existsSync(path.join(wingetBin, `ffprobe${exeExt}`))) {
        ffprobe = path.join(wingetBin, `ffprobe${exeExt}`);
      }
    }
  }

  if (!ffmpeg) ffmpeg = probeBinaryOnPath("ffmpeg");
  if (!ffprobe) ffprobe = probeBinaryOnPath("ffprobe");

  let version: string | null = null;
  if (ffmpeg) {
    try {
      const out = execFileSync(ffmpeg, ["-version"], { encoding: "utf-8", windowsHide: true, timeout: 3000 });
      const m = out.match(/ffmpeg version\s+([^\s]+)/i);
      version = m ? m[1] : out.split(/\r?\n/)[0]?.trim() ?? null;
    } catch {}
  }

  return { ffmpeg, ffprobe, version };
}

export function listMediaJobs(): MediaJobRecord[] {
  return Array.from(mediaJobs.values())
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 30)
    .map((j) => ({ ...j, progress: { ...j.progress } }));
}

export function cancelMediaJob(jobId: string): boolean {
  const rec = mediaJobs.get(jobId);
  const proc = activeProcs.get(jobId);
  if (!rec) return false;
  if (proc && !proc.killed) {
    try {
      proc.kill("SIGTERM");
    } catch {}
    activeProcs.delete(jobId);
  }
  if (rec.status === "running" || rec.status === "queued") {
    rec.status = "cancelled";
    rec.completedAt = Date.now();
    return true;
  }
  return false;
}

export interface RunMediaCommandOptions {
  binary: "ffmpeg" | "ffprobe";
  args: string[];
  action: string;
  target: string;
  outputPathsToValidate?: string[];
  timeoutMs?: number;
  durationSecHint?: number;
  signal?: AbortSignal;
  onProgress?: (percent: number, outTimeSec?: number) => void;
}

export interface RunMediaCommandResult {
  jobId: string;
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Executes ffmpeg or ffprobe safely with argument arrays (never shell), concurrency cap 2,
 * progress parsing, timeout, cancellation, and AE_BRIDGE_ALLOWED_DIRS checks on output paths.
 */
export async function runMediaCommand(
  opts: RunMediaCommandOptions
): Promise<RunMediaCommandResult> {
  for (const outPath of opts.outputPathsToValidate ?? []) {
    validateAllowedPath(outPath);
  }

  const bins = findFfmpegBinaries();
  const exe = opts.binary === "ffmpeg" ? bins.ffmpeg : bins.ffprobe;
  if (!exe) {
    throw new Error(
      `${opts.binary} binary not found. Install FFmpeg or set AE_BRIDGE_${opts.binary.toUpperCase()}.`
    );
  }

  const jobId = `med_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
  const rec: MediaJobRecord = {
    id: jobId,
    action: opts.action,
    target: opts.target,
    status: "queued",
    progress: { percent: 0 },
    createdAt: Date.now()
  };
  mediaJobs.set(jobId, rec);

  await acquireSlot();
  rec.status = "running";
  rec.startedAt = Date.now();

  const timeoutMs = Math.max(1000, opts.timeoutMs ?? 120000);

  return new Promise<RunMediaCommandResult>((resolve, reject) => {
    const child = spawn(exe, opts.args, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      shell: false
    });
    activeProcs.set(jobId, child);

    let stdout = "";
    let stderr = "";
    let finished = false;

    const cleanup = () => {
      activeProcs.delete(jobId);
      releaseSlot();
    };

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try {
        child.kill("SIGKILL");
      } catch {}
      rec.status = "failed";
      rec.error = `Timed out after ${timeoutMs}ms`;
      rec.completedAt = Date.now();
      cleanup();
      reject(new Error(`${opts.binary} (${opts.action}) timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    const onAbort = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        child.kill("SIGTERM");
      } catch {}
      rec.status = "cancelled";
      rec.completedAt = Date.now();
      cleanup();
      reject(new Error(`${opts.binary} (${opts.action}) cancelled by caller`));
    };

    if (opts.signal) {
      if (opts.signal.aborted) {
        onAbort();
        return;
      }
      opts.signal.addEventListener("abort", onAbort, { once: true });
    }

    child.stdout?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf-8");
      stdout += text;
      // Parse -progress pipe:1 key=value lines
      const outTimeMatch = text.match(/out_time_us=(\d+)/);
      if (outTimeMatch && opts.durationSecHint && opts.durationSecHint > 0) {
        const sec = Number(outTimeMatch[1]) / 1_000_000;
        const pct = Math.max(0, Math.min(99, Math.round((sec / opts.durationSecHint) * 100)));
        rec.progress = { percent: pct, outTimeSec: Math.round(sec * 100) / 100 };
        opts.onProgress?.(pct, sec);
      }
    });

    child.stderr?.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    child.on("error", (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      rec.status = "failed";
      rec.error = err.message;
      rec.completedAt = Date.now();
      cleanup();
      reject(err);
    });

    child.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const exitCode = code ?? 0;
      if (exitCode === 0) {
        rec.status = "completed";
        rec.progress.percent = 100;
        rec.completedAt = Date.now();
        cleanup();
        resolve({ jobId, stdout, stderr, exitCode });
      } else {
        rec.status = "failed";
        rec.error = stderr.slice(-400) || `Exited with code ${exitCode}`;
        rec.completedAt = Date.now();
        cleanup();
        reject(new Error(`${opts.binary} failed (exit ${exitCode}): ${rec.error}`));
      }
    });
  });
}
