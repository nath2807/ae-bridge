import { spawn, type ChildProcessWithoutNullStreams } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import readline from "readline";
import { WIN32_GUI_WORKER_PS1 } from "./win32WorkerScript.js";
import {
  processCapturedWindow,
  type NormalizedRegion,
  type ProcessedCaptureResult
} from "./gridOverlay.js";

export interface WindowBoundsPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AeWindowStatus {
  found: boolean;
  focused: boolean;
  pid: number;
  hwnd: number;
  title: string;
  foregroundProcess: string;
  foregroundTitle: string;
  isModalDialog: boolean;
  dpi: number;
  scalePercent: number;
  boundsPx: WindowBoundsPx;
  foregroundBoundsPx: WindowBoundsPx;
  cursorPx: { x: number; y: number };
  failsafeTripped: boolean;
  failsafeReason: string;
}

export interface CaptureOptions {
  region?: NormalizedRegion;
  grid?: boolean;
  maxWidth?: number;
  activeDialogOnly?: boolean;
  saveToPath?: string;
}

export interface CaptureResult extends AeWindowStatus {
  imageBase64: string;
  imagePath?: string;
  outputWidth: number;
  outputHeight: number;
  appliedRegion: NormalizedRegion;
  gridStep: number | null;
  timingMs: {
    captureMs: number;
    overlayMs: number;
    totalMs: number;
  };
}

export interface MouseActionParams {
  action: "move" | "click" | "doubleClick" | "rightClick" | "drag" | "scroll";
  x: number;
  y: number;
  toX?: number;
  toY?: number;
  steps?: number;
  durationMs?: number;
  scrollDelta?: number;
  modifiers?: string[];
  useActiveDialogBounds?: boolean;
}

export interface KeyboardActionParams {
  action: "press" | "type" | "hold" | "release";
  keys?: string[];
  text?: string;
  delayMs?: number;
}

interface PendingRequest {
  resolve: (value: any) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

function getGuiTempDir(): string {
  const dir = path.join(os.tmpdir(), "ae-bridge-gui");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function resolvePowerShellExecutable(): string {
  // Prefer Windows PowerShell 5.1 or pwsh — both support System.Drawing + Add-Type C#
  if (process.env.AE_BRIDGE_POWERSHELL) {
    return process.env.AE_BRIDGE_POWERSHELL;
  }
  return "powershell.exe";
}

export class Win32GuiDriver {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private startPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingRequest>();
  private reqCounter = 0;
  private scriptPath: string | null = null;
  private exitHooked = false;

  private ensureWindows(): void {
    if (process.platform !== "win32") {
      throw new Error(
        `Direct GUI Operator is currently implemented for Windows (detected '${process.platform}').`
      );
    }
  }

  public async ensureStarted(): Promise<void> {
    this.ensureWindows();
    if (this.proc && !this.proc.killed && this.proc.exitCode === null) {
      return;
    }
    if (this.startPromise) {
      return this.startPromise;
    }

    this.startPromise = new Promise<void>((resolve, reject) => {
      const tempDir = getGuiTempDir();
      this.scriptPath = path.join(tempDir, `ae_gui_worker_${process.pid}.ps1`);
      fs.writeFileSync(this.scriptPath, WIN32_GUI_WORKER_PS1, "utf8");

      const exe = resolvePowerShellExecutable();
      const child = spawn(
        exe,
        ["-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", this.scriptPath],
        {
          stdio: ["pipe", "pipe", "pipe"],
          windowsHide: true
        }
      );

      this.proc = child;
      let readyResolved = false;
      let stderrBuf = "";

      const startupTimer = setTimeout(() => {
        if (!readyResolved) {
          readyResolved = true;
          this.stop();
          reject(new Error(`Win32 GUI worker startup timed out after 15s. stderr=${stderrBuf.trim()}`));
        }
      }, 15000);

      const rl = readline.createInterface({ input: child.stdout });
      rl.on("line", (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let msg: any;
        try {
          msg = JSON.parse(trimmed);
        } catch {
          return;
        }
        if (msg.ready && !readyResolved) {
          readyResolved = true;
          clearTimeout(startupTimer);
          resolve();
          return;
        }
        const id = String(msg.id ?? "");
        const entry = this.pending.get(id);
        if (!entry) return;
        this.pending.delete(id);
        clearTimeout(entry.timer);
        if (msg.ok) {
          entry.resolve(msg.result);
        } else {
          entry.reject(new Error(String(msg.error || "Win32 GUI worker error")));
        }
      });

      child.stderr.on("data", (chunk: Buffer) => {
        stderrBuf += chunk.toString("utf8");
      });

      child.on("exit", (code) => {
        if (!readyResolved) {
          readyResolved = true;
          clearTimeout(startupTimer);
          reject(new Error(`Win32 GUI worker exited during startup (code=${code}): ${stderrBuf.trim()}`));
        }
        for (const [id, entry] of this.pending.entries()) {
          clearTimeout(entry.timer);
          entry.reject(new Error(`Win32 GUI worker exited unexpectedly (code=${code}).`));
          this.pending.delete(id);
        }
        this.proc = null;
        this.startPromise = null;
      });

      if (!this.exitHooked) {
        this.exitHooked = true;
        process.once("exit", () => this.stop());
      }
    });

    try {
      await this.startPromise;
    } catch (err) {
      this.startPromise = null;
      throw err;
    }
  }

  private async send<T>(cmd: string, params: Record<string, unknown> = {}, timeoutMs = 15000): Promise<T> {
    await this.ensureStarted();
    if (!this.proc || this.proc.killed) {
      throw new Error("Win32 GUI worker is not running.");
    }

    const id = String(++this.reqCounter);
    const payload = JSON.stringify({ id, cmd, params }) + "\n";

    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Win32 GUI command '${cmd}' timed out after ${timeoutMs}ms.`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.proc!.stdin.write(payload, "utf8");
    });
  }

  public async status(): Promise<AeWindowStatus> {
    return this.send<AeWindowStatus>("status");
  }

  public async resetFailsafe(): Promise<{ reset: boolean; failsafeTripped: boolean }> {
    return this.send("reset_failsafe");
  }

  public async focusAe(): Promise<AeWindowStatus & { timingMs: number }> {
    const t0 = Date.now();
    const res = await this.send<AeWindowStatus>("focus");
    return { ...res, timingMs: Date.now() - t0 };
  }

  public async captureAeWindow(options: CaptureOptions = {}): Promise<CaptureResult> {
    const t0 = Date.now();
    const tempDir = getGuiTempDir();
    const rawPath = path.join(tempDir, `raw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`);

    try {
      const rawMeta = await this.send<AeWindowStatus & { capturedPath: string }>("capture", {
        outputPath: rawPath,
        activeDialogOnly: Boolean(options.activeDialogOnly)
      });
      const captureMs = Date.now() - t0;

      const tOverlay = Date.now();
      const processed: ProcessedCaptureResult = await processCapturedWindow(rawPath, {
        region: options.region,
        grid: options.grid !== false,
        maxWidth: options.maxWidth ?? 1280
      });
      const overlayMs = Date.now() - tOverlay;

      let savedPath: string | undefined;
      if (options.saveToPath) {
        fs.mkdirSync(path.dirname(options.saveToPath), { recursive: true });
        fs.writeFileSync(options.saveToPath, processed.buffer);
        savedPath = options.saveToPath;
      }

      return {
        ...rawMeta,
        imageBase64: processed.buffer.toString("base64"),
        imagePath: savedPath,
        outputWidth: processed.outputWidth,
        outputHeight: processed.outputHeight,
        appliedRegion: processed.appliedRegion,
        gridStep: processed.gridStep,
        timingMs: {
          captureMs,
          overlayMs,
          totalMs: Date.now() - t0
        }
      };
    } finally {
      try {
        if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
      } catch {
        // Ignore cleanup failure
      }
    }
  }

  public async mouseAction(params: MouseActionParams): Promise<Record<string, unknown> & { timingMs: number }> {
    const t0 = Date.now();
    const res = await this.send<Record<string, unknown>>("mouse", {
      action: params.action,
      x: params.x,
      y: params.y,
      toX: params.toX,
      toY: params.toY,
      steps: params.steps ?? 20,
      durationMs: params.durationMs ?? 320,
      scrollDelta: params.scrollDelta ?? 0,
      modifiers: params.modifiers ?? [],
      useActiveDialogBounds: Boolean(params.useActiveDialogBounds)
    });
    return { ...res, timingMs: Date.now() - t0 };
  }

  public async keyboardAction(
    params: KeyboardActionParams
  ): Promise<Record<string, unknown> & { timingMs: number }> {
    const t0 = Date.now();
    const res = await this.send<Record<string, unknown>>("keyboard", {
      action: params.action,
      keys: params.keys ?? [],
      text: params.text ?? "",
      delayMs: params.delayMs ?? 14
    });
    return { ...res, timingMs: Date.now() - t0 };
  }

  public stop(): void {
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.write(JSON.stringify({ id: "quit", cmd: "quit", params: {} }) + "\n");
      } catch {
        // Ignore
      }
      try {
        this.proc.kill();
      } catch {
        // Ignore
      }
    }
    this.proc = null;
    this.startPromise = null;
    if (this.scriptPath) {
      try {
        if (fs.existsSync(this.scriptPath)) fs.unlinkSync(this.scriptPath);
      } catch {
        // Ignore
      }
      this.scriptPath = null;
    }
  }
}

let sharedDriver: Win32GuiDriver | null = null;

export function getSharedGuiDriver(): Win32GuiDriver {
  if (!sharedDriver) {
    sharedDriver = new Win32GuiDriver();
  }
  return sharedDriver;
}

export function stopSharedGuiDriver(): void {
  if (sharedDriver) {
    sharedDriver.stop();
    sharedDriver = null;
  }
}
