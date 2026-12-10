#!/usr/bin/env node

import fs from "fs";
import os from "os";
import path from "path";
import net from "net";
import http from "http";
import https from "https";
import crypto from "crypto";
import { execSync, execFileSync } from "child_process";
import { fileURLToPath } from "url";
import { getAuthTokenPath } from "./bridge.js";
import { CSXS_VERSIONS, CANONICAL_EXTENSION_NAME, VERSION } from "./utils/paths.js";
import { findFfmpegBinaries } from "./media/ffmpeg.js";
import { detectWhisperCppStatus } from "./media/whisper.js";
import { getMediaCacheStatus } from "./media/cache.js";
import { resolveAnalysisConsentMode, resolveRenderConsentMode } from "./safety/renderConsent.js";
import { resolveHostPreference } from "./hub/router.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");

interface DepInfo {
  version: string;
  repository: string;
  commit: string;
  url: string;
  sha256: string;
  size: number;
}

function getDepsManifest(): Record<string, DepInfo> {
  const candidates = [
    path.resolve(__dirname, "../deps/manifest.json"),
    path.resolve(__dirname, "../../server/deps/manifest.json"),
    path.resolve(REPO_ROOT, "server/deps/manifest.json")
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        const raw = JSON.parse(fs.readFileSync(c, "utf-8"));
        return raw.dependencies || {};
      } catch {}
    }
  }
  return {};
}

function computeFileSha256(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const content = fs.readFileSync(filePath);
    return crypto.createHash("sha256").update(content).digest("hex");
  } catch {
    return null;
  }
}

async function downloadFileWithVerification(
  url: string,
  destPath: string,
  expectedSha256: string,
  redirectCount = 0
): Promise<void> {
  if (redirectCount > 5) {
    throw new Error(`Too many redirects while downloading ${url}`);
  }

  const dir = path.dirname(destPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const tempPath = `${destPath}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;

  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const client = parsedUrl.protocol === "http:" ? http : https;

    client.get(url, (response) => {
      // Handle redirects
      if (
        response.statusCode &&
        response.statusCode >= 300 &&
        response.statusCode < 400 &&
        response.headers.location
      ) {
        response.resume(); // consume response data to free memory
        const nextUrl = new URL(response.headers.location, url).toString();
        downloadFileWithVerification(nextUrl, destPath, expectedSha256, redirectCount + 1)
          .then(resolve)
          .catch(reject);
        return;
      }

      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`Failed to download ${url}: HTTP ${response.statusCode}`));
        return;
      }

      const fileStream = fs.createWriteStream(tempPath);
      const hash = crypto.createHash("sha256");

      response.on("data", (chunk) => {
        hash.update(chunk);
      });

      response.pipe(fileStream);

      fileStream.on("finish", () => {
        fileStream.close(() => {
          const actualSha256 = hash.digest("hex");
          if (expectedSha256 && actualSha256.toLowerCase() !== expectedSha256.toLowerCase()) {
            try { fs.unlinkSync(tempPath); } catch {}
            reject(
              new Error(
                `Integrity check failed for ${path.basename(destPath)}!\n` +
                `Expected SHA-256: ${expectedSha256}\n` +
                `Actual SHA-256:   ${actualSha256}`
              )
            );
            return;
          }

          // Atomic rename to final destination
          try {
            fs.renameSync(tempPath, destPath);
            resolve();
          } catch (renameErr) {
            try { fs.unlinkSync(tempPath); } catch {}
            reject(renameErr);
          }
        });
      });

      fileStream.on("error", (err) => {
        try { fs.unlinkSync(tempPath); } catch {}
        reject(err);
      });
    }).on("error", (err) => {
      try { fs.unlinkSync(tempPath); } catch {}
      reject(err);
    });
  });
}

async function ensureCSInterface(): Promise<void> {
  const target = path.join(REPO_ROOT, "cep-panel", "lib", "CSInterface.js");
  const manifest = getDepsManifest();
  const csDep = manifest["CSInterface.js"];
  const expectedHash = csDep ? csDep.sha256 : "d940cbc991553b4885d1b3b04d99c17f448041a738a12cc0b24ce688ace2d263";
  const downloadUrl = csDep ? csDep.url : "https://raw.githubusercontent.com/Adobe-CEP/CEP-Resources/ab5e4e3e53a42fad08e1225a22a991bb1ffe73f6/CEP_11.x/CSInterface.js";

  if (fs.existsSync(target)) {
    const stat = fs.statSync(target);
    if (stat.size > 0) {
      const currentHash = computeFileSha256(target);
      if (currentHash && currentHash.toLowerCase() === expectedHash.toLowerCase()) {
        console.log("  ✓ CSInterface.js verified present and intact in cep-panel/lib/");
        return;
      }
      console.warn("  ! Existing CSInterface.js hash mismatch or corruption; re-fetching...");
    }
  }

  console.log("  Fetching verified CSInterface.js from pinned Adobe CEP Resources...");
  await downloadFileWithVerification(downloadUrl, target, expectedHash);
  console.log("  ✓ CSInterface.js saved and verified at cep-panel/lib/CSInterface.js");
}

function removeJunctionOrLinkSafe(targetPath: string): void {
  const stat = fs.lstatSync(targetPath, { throwIfNoEntry: false });
  if (!stat) return;

  if (stat.isSymbolicLink()) {
    fs.unlinkSync(targetPath);
  } else if (stat.isDirectory()) {
    // On Windows, a directory junction can report as a directory in some node versions
    try {
      fs.unlinkSync(targetPath);
    } catch {
      try {
        fs.rmdirSync(targetPath);
      } catch {
        fs.rmSync(targetPath, { recursive: true, force: true });
      }
    }
  } else {
    fs.unlinkSync(targetPath);
  }
}

export interface UxpInstallResult {
  ok: boolean;
  manifestPath: string;
  stagedDir: string;
  version: string;
  minAeVersion: string;
  protocolMirrorSynced: boolean;
  warnings: string[];
}

export async function installUxpHost(options?: {
  outputDir?: string;
  silent?: boolean;
}): Promise<UxpInstallResult> {
  const log = (...m: any[]) => {
    if (!options?.silent) console.log(...m);
  };
  log("\n📦 Validating & Staging AE Bridge UXP Plugin (Track C)...\n");

  const uxpDir = path.join(REPO_ROOT, "uxp-plugin");
  const manifestPath = path.join(uxpDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`UXP plugin manifest not found at ${manifestPath}`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
  if (manifest.manifestVersion !== 5) {
    throw new Error(`Expected UXP manifestVersion 5, found ${manifest.manifestVersion}`);
  }

  const domains: string[] = manifest.requiredPermissions?.network?.domains ?? [];
  const unsafeDomain = domains.find(
    (d) => !/^((ws|http):\/\/(127\.0\.0\.1|localhost)(:\d+)?)$/i.test(String(d))
  );
  if (unsafeDomain) {
    throw new Error(`UXP manifest contains non-loopback network domain: ${unsafeDomain}`);
  }

  const warnings: string[] = [];
  // Verify shared/protocolClient.js is byte-identical to uxp-plugin/src/protocolClient.js and cep-panel/lib/protocolClient.js
  const sharedProto = path.join(REPO_ROOT, "shared", "protocolClient.js");
  const uxpProto = path.join(uxpDir, "src", "protocolClient.js");
  const cepProto = path.join(REPO_ROOT, "cep-panel", "lib", "protocolClient.js");
  let protocolMirrorSynced = false;
  if (fs.existsSync(sharedProto) && fs.existsSync(uxpProto) && fs.existsSync(cepProto)) {
    const sBuf = fs.readFileSync(sharedProto);
    const uBuf = fs.readFileSync(uxpProto);
    const cBuf = fs.readFileSync(cepProto);
    protocolMirrorSynced = sBuf.equals(uBuf) && sBuf.equals(cBuf);
    if (!protocolMirrorSynced) {
      warnings.push("protocolClient.js mirrors differ; syncing from shared/protocolClient.js");
      fs.copyFileSync(sharedProto, uxpProto);
      fs.copyFileSync(sharedProto, cepProto);
      protocolMirrorSynced = true;
    }
  } else {
    warnings.push("shared/protocolClient.js or panel mirrors missing");
  }

  const stagedDir = options?.outputDir
    ? path.resolve(options.outputDir)
    : path.join(REPO_ROOT, "dist", "uxp-plugin");
  fs.mkdirSync(stagedDir, { recursive: true });
  fs.cpSync(uxpDir, stagedDir, { recursive: true });

  const minAeVersion = manifest.host?.[0]?.minVersion || "27.1.0";
  log(`  ✓ Validated UXP manifest v${manifest.version} (manifestVersion: 5, AE >= ${minAeVersion})`);
  log(`  ✓ Verified loopback-only network permissions (${domains.length} entries)`);
  log(`  ✓ Staged UXP plugin bundle at: ${stagedDir}`);
  log("\nNext steps in Adobe UXP Developer Tools (UDT):");
  log("  1. Open Adobe UXP Developer Tools and ensure After Effects Beta (27.1+) is running.");
  log(`  2. Click 'Add Plugin' -> select ${path.join(stagedDir, "manifest.json")}`);
  log("  3. Click 'Load' (or 'Watch' for live reload) to open the AE Bridge UXP panel.");
  log("  4. Run `ae_pair_host` in your AI client and enter the 6-digit code in the UXP panel.\n");

  return {
    ok: true,
    manifestPath,
    stagedDir,
    version: String(manifest.version || VERSION),
    minAeVersion,
    protocolMirrorSynced,
    warnings
  };
}

async function handleInstall(hostTarget: "cep" | "uxp" | "all" = "cep"): Promise<void> {
  if (hostTarget === "uxp") {
    await installUxpHost();
    return;
  }
  console.log("\n📦 Installing AE Bridge CEP Extension...\n");
  const platform = os.platform();

  await ensureCSInterface();

  const sourcePanel = path.join(REPO_ROOT, "cep-panel");
  if (!fs.existsSync(sourcePanel)) {
    throw new Error(`cep-panel directory not found at ${sourcePanel}`);
  }

  if (platform === "win32") {
    // 1. Windows Registry: Set PlayerDebugMode = 1 for CSXS 10 - 13
    for (const ver of CSXS_VERSIONS) {
      const key = `HKCU\\Software\\Adobe\\CSXS.${ver}`;
      try {
        execFileSync("reg.exe", ["add", key, "/v", "PlayerDebugMode", "/t", "REG_SZ", "/d", "1", "/f"], { stdio: "ignore" });
        console.log(`  ✓ Set PlayerDebugMode = 1 in ${key}`);
      } catch (err) {
        console.warn(`  ! Could not set registry for CSXS.${ver}: ${(err as Error).message}`);
      }
    }

    // 2. Windows Directory Junction
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    const extensionsDir = path.join(appData, "Adobe", "CEP", "extensions");
    if (!fs.existsSync(extensionsDir)) {
      fs.mkdirSync(extensionsDir, { recursive: true });
    }

    // 2a. Migration: Clean up legacy 'ae-bridge' directory/junction if present
    const legacyPath = path.join(extensionsDir, "ae-bridge");
    if (fs.lstatSync(legacyPath, { throwIfNoEntry: false })) {
      try {
        removeJunctionOrLinkSafe(legacyPath);
        console.log(`  ✓ Cleaned up legacy extension folder at: ${legacyPath}`);
      } catch (err) {
        console.warn(`  ! Could not clean legacy extension folder: ${(err as Error).message}`);
      }
    }

    // 2b. Canonical 'com.aebridge' junction
    const junctionPath = path.join(extensionsDir, CANONICAL_EXTENSION_NAME);
    removeJunctionOrLinkSafe(junctionPath);

    try {
      execFileSync("cmd.exe", ["/c", "mklink", "/J", junctionPath, sourcePanel], { stdio: "pipe" });
      console.log(`  ✓ Created junction: ${junctionPath} -> ${sourcePanel}`);
    } catch (eLink: any) {
      const errMsg = eLink.stderr ? eLink.stderr.toString().trim() : (eLink.message || String(eLink));
      console.warn(`  ! Junction creation failed (${errMsg}); falling back to copy...`);
      console.warn(`  ⚠️ Warning: Copied extension files instead of creating a junction. File edits in repo will NOT automatically reflect in After Effects.`);
      fs.cpSync(sourcePanel, junctionPath, { recursive: true });
      console.log(`  ✓ Copied extension to: ${junctionPath}`);
    }
  } else if (platform === "darwin") {
    // 1. macOS: defaults write com.adobe.CSXS.<ver> PlayerDebugMode 1
    for (const ver of CSXS_VERSIONS) {
      try {
        execFileSync("defaults", ["write", `com.adobe.CSXS.${ver}`, "PlayerDebugMode", "1"], { stdio: "ignore" });
        console.log(`  ✓ Set PlayerDebugMode = 1 for com.adobe.CSXS.${ver}`);
      } catch (err) {
        console.warn(`  ! Could not set defaults for CSXS.${ver}: ${(err as Error).message}`);
      }
    }

    // Flush cfprefsd preferences daemon
    try {
      execFileSync("killall", ["cfprefsd"], { stdio: "ignore" });
    } catch {}

    // 2. macOS: Symlink in ~/Library/Application Support/Adobe/CEP/extensions
    const extensionsDir = path.join(os.homedir(), "Library", "Application Support", "Adobe", "CEP", "extensions");
    if (!fs.existsSync(extensionsDir)) {
      fs.mkdirSync(extensionsDir, { recursive: true });
    }

    // Migration: Clean legacy folder
    const legacyPath = path.join(extensionsDir, "ae-bridge");
    if (fs.lstatSync(legacyPath, { throwIfNoEntry: false })) {
      try {
        removeJunctionOrLinkSafe(legacyPath);
        console.log(`  ✓ Cleaned up legacy extension folder at: ${legacyPath}`);
      } catch (err) {
        console.warn(`  ! Could not clean legacy extension folder: ${(err as Error).message}`);
      }
    }

    const symlinkPath = path.join(extensionsDir, CANONICAL_EXTENSION_NAME);
    const linkStat = fs.lstatSync(symlinkPath, { throwIfNoEntry: false });
    if (linkStat) {
      removeJunctionOrLinkSafe(symlinkPath);
    }

    fs.symlinkSync(sourcePanel, symlinkPath, "dir");
    console.log(`  ✓ Created symlink: ${symlinkPath} -> ${sourcePanel}`);
  } else {
    console.log(`  ! Platform '${platform}' is not officially supported for CEP host panels.`);
  }

  console.log("\n🎉 Installation complete! Restart After Effects and open: Window > Extensions > AE Bridge\n");

  if (hostTarget === "all") {
    await installUxpHost();
  }
}

async function isPortInUse(port: number, host = "127.0.0.1"): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer()
      .once("error", (err: any) => {
        if (err.code === "EADDRINUSE") {
          resolve(true);
        } else {
          resolve(false);
        }
      })
      .once("listening", () => {
        tester.once("close", () => resolve(false)).close();
      })
      .listen(port, host);
  });
}

export interface DoctorCheck {
  id: string;
  name: string;
  status: "pass" | "warn" | "fail";
  message: string;
  hint?: string;
}

export interface DoctorReport {
  ok: boolean;
  version: string;
  timestamp: string;
  checks: DoctorCheck[];
}

export async function runDiagnostics(): Promise<DoctorReport> {
  const checks: DoctorCheck[] = [];
  const platform = os.platform();

  // 1. Node.js Version
  const nodeMajor = parseInt(process.versions.node.split(".")[0], 10);
  if (nodeMajor >= 20) {
    checks.push({
      id: "node_version",
      name: "Node.js Runtime",
      status: "pass",
      message: `v${process.versions.node} (>= 20 required)`
    });
  } else {
    checks.push({
      id: "node_version",
      name: "Node.js Runtime",
      status: "fail",
      message: `v${process.versions.node} (Node 20+ required)`,
      hint: "Upgrade Node.js from https://nodejs.org/ to version 20 or higher."
    });
  }

  // 2. Port Check
  const port = Number(process.env.AE_BRIDGE_PORT || 8765);
  const inUse = await isPortInUse(port);
  if (inUse) {
    checks.push({
      id: "port_status",
      name: `Port ${port}`,
      status: "warn",
      message: `Port ${port} is currently in use by an active process`,
      hint: "An AE Bridge server or another local service is listening on this port."
    });
  } else {
    checks.push({
      id: "port_status",
      name: `Port ${port}`,
      status: "pass",
      message: `Port ${port} is free and ready for WebSocket bridge binding`
    });
  }

  // 3. CEP Extension Link
  let extensionsDir = "";
  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    extensionsDir = path.join(appData, "Adobe", "CEP", "extensions");
  } else if (platform === "darwin") {
    extensionsDir = path.join(os.homedir(), "Library", "Application Support", "Adobe", "CEP", "extensions");
  }

  const canonicalPath = extensionsDir ? path.join(extensionsDir, CANONICAL_EXTENSION_NAME) : "";
  const legacyPath = extensionsDir ? path.join(extensionsDir, "ae-bridge") : "";

  const canonicalStat = canonicalPath ? fs.lstatSync(canonicalPath, { throwIfNoEntry: false }) : null;
  const legacyStat = legacyPath ? fs.lstatSync(legacyPath, { throwIfNoEntry: false }) : null;

  if (canonicalStat) {
    checks.push({
      id: "cep_installed",
      name: "CEP Panel Extension",
      status: "pass",
      message: `Installed at ${canonicalPath}`
    });
  } else if (legacyStat) {
    checks.push({
      id: "cep_installed",
      name: "CEP Panel Extension",
      status: "warn",
      message: `Found legacy extension folder at ${legacyPath}`,
      hint: "Run 'ae-bridge install' to migrate to the canonical 'com.aebridge' folder."
    });
  } else {
    checks.push({
      id: "cep_installed",
      name: "CEP Panel Extension",
      status: "fail",
      message: "Not found in Adobe CEP extensions directory",
      hint: "Run 'ae-bridge install' or './scripts/install-windows.ps1' / './scripts/install-macos.sh'."
    });
  }

  // 4. CEP PlayerDebugMode Check
  const configuredVersions: string[] = [];
  const missingVersions: string[] = [];

  for (const ver of CSXS_VERSIONS) {
    let isSet = false;
    if (platform === "win32") {
      try {
        const out = execFileSync("reg.exe", ["query", `HKCU\\Software\\Adobe\\CSXS.${ver}`, "/v", "PlayerDebugMode"], {
          encoding: "utf-8",
          stdio: ["ignore", "pipe", "ignore"]
        });
        const match = out.match(/PlayerDebugMode\s+REG_SZ\s+(\d+)/i);
        if (match && match[1] === "1") {
          isSet = true;
        }
      } catch {}
    } else if (platform === "darwin") {
      try {
        const out = execFileSync("defaults", ["read", `com.adobe.CSXS.${ver}`, "PlayerDebugMode"], {
          encoding: "utf-8",
          stdio: ["ignore", "pipe", "ignore"]
        });
        if (out.trim() === "1") {
          isSet = true;
        }
      } catch {}
    }

    if (isSet) {
      configuredVersions.push(ver);
    } else {
      missingVersions.push(ver);
    }
  }

  if (configuredVersions.length === CSXS_VERSIONS.length) {
    checks.push({
      id: "player_debug_mode",
      name: "CEP PlayerDebugMode",
      status: "pass",
      message: `Configured (1) for all CSXS versions [${configuredVersions.join(", ")}]`
    });
  } else if (configuredVersions.length > 0) {
    checks.push({
      id: "player_debug_mode",
      name: "CEP PlayerDebugMode",
      status: "warn",
      message: `Configured for [${configuredVersions.join(", ")}], missing for [${missingVersions.join(", ")}]`,
      hint: "Run 'ae-bridge install' to configure PlayerDebugMode for all versions."
    });
  } else {
    checks.push({
      id: "player_debug_mode",
      name: "CEP PlayerDebugMode",
      status: "fail",
      message: "Not configured (required for loading unsigned CEP extensions)",
      hint: "Run 'ae-bridge install' to enable PlayerDebugMode."
    });
  }

  // 5. Auth Token Check (Non-destructive check: does NOT create token if missing)
  const tokenPath = getAuthTokenPath();
  if (fs.existsSync(tokenPath)) {
    try {
      const content = fs.readFileSync(tokenPath, "utf-8").trim();
      if (content.length >= 16) {
        checks.push({
          id: "auth_token",
          name: "Auth Token",
          status: "pass",
          message: `Present at ${tokenPath}`
        });
      } else {
        checks.push({
          id: "auth_token",
          name: "Auth Token",
          status: "warn",
          message: `Token file at ${tokenPath} is unusually short`,
          hint: "Will be automatically refreshed when the server starts."
        });
      }
    } catch (err) {
      checks.push({
        id: "auth_token",
        name: "Auth Token",
        status: "warn",
        message: `Cannot read token file: ${(err as Error).message}`
      });
    }
  } else {
    checks.push({
      id: "auth_token",
      name: "Auth Token",
      status: "warn",
      message: `Not found at ${tokenPath}`,
      hint: "Will be created automatically on first server startup."
    });
  }

  // 6. Sharp Library
  try {
    const sharpModule = await import("sharp");
    if (typeof sharpModule.default === "function" || typeof sharpModule === "function") {
      checks.push({
        id: "sharp_library",
        name: "Image Pipeline",
        status: "pass",
        message: "'sharp' native module loaded successfully"
      });
    } else {
      throw new Error("sharp default export is not a function");
    }
  } catch (err) {
    checks.push({
      id: "sharp_library",
      name: "Image Pipeline",
      status: "fail",
      message: `Failed to load 'sharp': ${(err as Error).message}`,
      hint: "Run 'npm install sharp' in the server directory to install platform binaries."
    });
  }

  // 7. CSInterface.js integrity check
  const csInterfacePath = path.join(REPO_ROOT, "cep-panel", "lib", "CSInterface.js");
  const manifest = getDepsManifest();
  const csDep = manifest["CSInterface.js"];
  const expectedHash = csDep ? csDep.sha256 : "d940cbc991553b4885d1b3b04d99c17f448041a738a12cc0b24ce688ace2d263";

  if (fs.existsSync(csInterfacePath)) {
    const currentHash = computeFileSha256(csInterfacePath);
    if (currentHash && currentHash.toLowerCase() === expectedHash.toLowerCase()) {
      checks.push({
        id: "csinterface_integrity",
        name: "CSInterface.js Dependency",
        status: "pass",
        message: "Verified present and cryptographically intact"
      });
    } else {
      checks.push({
        id: "csinterface_integrity",
        name: "CSInterface.js Dependency",
        status: "fail",
        message: "File is present but hash does not match pinned manifest",
        hint: "Run 'ae-bridge install' to re-fetch the verified version."
      });
    }
  } else {
    checks.push({
      id: "csinterface_integrity",
      name: "CSInterface.js Dependency",
      status: "fail",
      message: "Missing in cep-panel/lib/CSInterface.js",
      hint: "Run 'ae-bridge install' to download official CSInterface.js."
    });
  }

  // 8. Live Round-Trip Check (when port is active and token exists)
  if (inUse && fs.existsSync(tokenPath)) {
    try {
      const token = fs.readFileSync(tokenPath, "utf-8").trim();
      const roundTripResult = await new Promise<{ ok?: boolean; connected?: boolean; latencyMs?: number; aeVersion?: string; projectName?: string; error?: string }>((resolve) => {
        let finished = false;
        let ws: any = null;

        const timer = setTimeout(() => {
          if (!finished) {
            finished = true;
            if (ws) {
              try { ws.close(); } catch {}
            }
            resolve({ ok: false, error: "Timed out waiting for doctor response after 2s" });
          }
        }, 2000);

        import("ws").then(({ WebSocket: WsClient }) => {
          try {
            ws = new WsClient(`ws://127.0.0.1:${port}`);
            ws.on("open", () => {
              try {
                ws.send(JSON.stringify({ type: "doctor_ping", token }));
              } catch {}
            });
            ws.on("message", (raw: any) => {
              if (!finished) {
                finished = true;
                clearTimeout(timer);
                try {
                  const res = JSON.parse(raw.toString());
                  resolve(res);
                } catch (parseErr: any) {
                  resolve({ ok: false, error: parseErr.message });
                }
                try { ws.close(); } catch {}
              }
            });
            ws.on("error", (err: any) => {
              if (!finished) {
                finished = true;
                clearTimeout(timer);
                resolve({ ok: false, error: err.message || "WebSocket probe error" });
              }
            });
          } catch (e: any) {
            if (!finished) {
              finished = true;
              clearTimeout(timer);
              resolve({ ok: false, error: e.message });
            }
          }
        }).catch((err) => {
          if (!finished) {
            finished = true;
            clearTimeout(timer);
            resolve({ ok: false, error: err.message });
          }
        });
      });

      if (roundTripResult.connected) {
        checks.push({
          id: "round_trip",
          name: "Live Panel Round-Trip",
          status: "pass",
          message: `Panel responsive (AE: ${roundTripResult.aeVersion || "connected"}, Project: '${roundTripResult.projectName || "Untitled"}', Latency: ${roundTripResult.latencyMs}ms)`
        });
      } else {
        checks.push({
          id: "round_trip",
          name: "Live Panel Round-Trip",
          status: "warn",
          message: "Server is running, but no After Effects panel is connected",
          hint: "Open Window > Extensions > AE Bridge in After Effects."
        });
      }
    } catch {}
  }

  // 9. v3.0 Toolchain: FFmpeg & ffprobe
  const ff = findFfmpegBinaries();
  if (ff.ffmpeg && ff.ffprobe) {
    checks.push({
      id: "ffmpeg_toolchain",
      name: "FFmpeg / ffprobe",
      status: "pass",
      message: `Found ffmpeg${ff.version ? ` (${ff.version})` : ""} and ffprobe`
    });
  } else {
    checks.push({
      id: "ffmpeg_toolchain",
      name: "FFmpeg / ffprobe",
      status: "warn",
      message: `FFmpeg: ${ff.ffmpeg || "missing"}, ffprobe: ${ff.ffprobe || "missing"}`,
      hint: "Install FFmpeg (winget install Gyan.FFmpeg or brew install ffmpeg) for shot/audio analysis."
    });
  }

  // 10. v3.0 Toolchain: whisper.cpp & speech models
  const wh = detectWhisperCppStatus();
  if (wh.binaryPath && wh.availableModels.length > 0) {
    checks.push({
      id: "whisper_toolchain",
      name: "whisper.cpp Speech Engine",
      status: "pass",
      message: `Binary: ${wh.binaryPath} | Models (${wh.availableModels.length}): ${wh.availableModels.slice(0, 3).join(", ")}`
    });
  } else {
    checks.push({
      id: "whisper_toolchain",
      name: "whisper.cpp Speech Engine",
      status: "warn",
      message: `Binary: ${wh.binaryPath || "not installed"} | Models in ${wh.modelsDir}: ${wh.availableModels.length}`,
      hint: "Optional for local speech transcription; SRT/VTT/JSON fallback remains available."
    });
  }

  // 11. Media Index Cache Status
  try {
    const cacheStatus = getMediaCacheStatus();
    const maxMb = Math.round(cacheStatus.maxBytes / (1024 * 1024));
    checks.push({
      id: "media_cache",
      name: "Media Index Cache",
      status: "pass",
      message: `${cacheStatus.cacheRoot} (${cacheStatus.entryCount} entries, ${cacheStatus.totalMb} MB / ${maxMb} MB cap)`
    });
  } catch (err) {
    checks.push({
      id: "media_cache",
      name: "Media Index Cache",
      status: "warn",
      message: `Unable to inspect cache: ${(err as Error).message}`
    });
  }

  // 12. UXP Dual-Host Plugin Scaffold
  const uxpManifestFile = path.join(REPO_ROOT, "uxp-plugin", "manifest.json");
  if (fs.existsSync(uxpManifestFile)) {
    try {
      const m = JSON.parse(fs.readFileSync(uxpManifestFile, "utf-8"));
      checks.push({
        id: "uxp_plugin",
        name: "UXP Dual-Host Plugin",
        status: "pass",
        message: `Scaffold ready v${m.version} (manifestVersion ${m.manifestVersion}, AE >= ${m.host?.[0]?.minVersion || "27.1.0"})`
      });
    } catch (err) {
      checks.push({
        id: "uxp_plugin",
        name: "UXP Dual-Host Plugin",
        status: "warn",
        message: `Invalid uxp-plugin/manifest.json: ${(err as Error).message}`
      });
    }
  } else {
    checks.push({
      id: "uxp_plugin",
      name: "UXP Dual-Host Plugin",
      status: "warn",
      message: "uxp-plugin/manifest.json not found",
      hint: "Run 'ae-bridge install --host uxp' to stage the UXP Control Room panel."
    });
  }

  // 13. Safety & Consent Governance Policy
  checks.push({
    id: "consent_policy",
    name: "Consent & Routing Policy",
    status: "pass",
    message: `Render: ${resolveRenderConsentMode()} | Analysis: ${resolveAnalysisConsentMode()} | Host: ${resolveHostPreference()}`
  });

  const hasFailure = checks.some((c) => c.status === "fail");
  return {
    ok: !hasFailure,
    version: VERSION,
    timestamp: new Date().toISOString(),
    checks
  };
}

async function handleDoctor(isJson = false): Promise<void> {
  const report = await runDiagnostics();

  if (isJson) {
    console.log(JSON.stringify(report, null, 2));
    if (!report.ok) {
      process.exit(1);
    }
    return;
  }

  console.log("\n🔍 Running AE Bridge System Diagnostics...\n");
  for (const check of report.checks) {
    const symbol = check.status === "pass" ? "✓" : check.status === "warn" ? "!" : "✗";
    console.log(`  ${symbol} ${check.name}: ${check.message}`);
    if (check.hint && check.status !== "pass") {
      console.log(`    ↳ Fix: ${check.hint}`);
    }
  }

  console.log(`\nDiagnostics finished: ${report.ok ? "All critical systems operational! ✓" : "Some items need attention (see hints above)."}\n`);

  if (!report.ok) {
    process.exit(1);
  }
}

export interface ConfigOptions {
  client: string;
  write?: boolean;
  workspace?: boolean;
  global?: boolean;
}

export function resolveClientConfigPath(client: string, scope: "global" | "workspace"): string {
  const platform = os.platform();
  const lower = client.toLowerCase();

  if (lower === "antigravity") {
    if (scope === "workspace") {
      return path.resolve(process.cwd(), ".antigravity", "mcp_config.json");
    }
    return path.join(os.homedir(), ".gemini", "antigravity", "mcp_config.json");
  }

  if (lower === "claude" || lower === "claudedesktop") {
    if (platform === "darwin") {
      return path.join(os.homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
    }
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "Claude", "claude_desktop_config.json");
  }

  if (lower === "cursor") {
    if (scope === "global") {
      return path.join(os.homedir(), ".cursor", "mcp.json");
    }
    return path.resolve(process.cwd(), ".cursor", "mcp.json");
  }

  if (lower === "vscode") {
    return path.resolve(process.cwd(), ".vscode", "settings.json");
  }

  throw new Error(`Cannot resolve configuration path for unknown client: '${client}'`);
}

export function handleConfig(options: ConfigOptions): void {
  const client = (options.client || "antigravity").toLowerCase();
  const cliPath = path.resolve(__dirname, "cli.js").replace(/\\/g, "/");

  const supported = ["antigravity", "claude", "claudedesktop", "cursor", "vscode"];
  if (!supported.includes(client)) {
    console.error(`Error: Unknown client '${options.client}'. Supported clients: antigravity, claude, cursor, vscode`);
    process.exit(1);
  }

  let configObj: any = null;

  switch (client) {
    case "claude":
    case "claudedesktop":
    case "cursor":
    case "antigravity":
      configObj = {
        mcpServers: {
          "ae-bridge": {
            command: "node",
            args: [cliPath]
          }
        }
      };
      break;

    case "vscode":
      configObj = {
        mcp: {
          servers: {
            "ae-bridge": {
              command: "node",
              args: [cliPath]
            }
          }
        }
      };
      break;
  }

  if (!options.write) {
    console.log(JSON.stringify(configObj, null, 2));
    return;
  }

  const scope: "global" | "workspace" = options.workspace ? "workspace" : "global";
  const targetPath = resolveClientConfigPath(client, scope);
  const targetDir = path.dirname(targetPath);

  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  let finalConfig: any = {};
  if (fs.existsSync(targetPath)) {
    try {
      const existingRaw = fs.readFileSync(targetPath, "utf-8");
      finalConfig = JSON.parse(existingRaw);

      const backupPath = `${targetPath}.backup.${Date.now()}`;
      fs.writeFileSync(backupPath, existingRaw, "utf-8");
      console.log(`  ✓ Created configuration backup: ${backupPath}`);
    } catch {
      finalConfig = {};
    }
  }

  if (client === "vscode") {
    if (!finalConfig.mcp) finalConfig.mcp = {};
    if (!finalConfig.mcp.servers) finalConfig.mcp.servers = {};
    finalConfig.mcp.servers["ae-bridge"] = { command: "node", args: [cliPath] };
  } else {
    if (!finalConfig.mcpServers) finalConfig.mcpServers = {};
    finalConfig.mcpServers["ae-bridge"] = { command: "node", args: [cliPath] };
  }

  fs.writeFileSync(targetPath, JSON.stringify(finalConfig, null, 2), "utf-8");
  console.log(`  ✓ Successfully updated '${client}' MCP configuration: ${targetPath}`);
}

export interface UninstallResult {
  removedPaths: string[];
  notFoundPaths: string[];
  extensionsDir: string;
}

export async function handleUninstall(options?: {
  extensionsDir?: string;
  silent?: boolean;
}): Promise<UninstallResult> {
  const log = (...m: any[]) => {
    if (!options?.silent) console.log(...m);
  };
  log("\n🗑️  Uninstalling AE Bridge CEP Extension...\n");
  const platform = os.platform();

  let extensionsDir = options?.extensionsDir;
  if (!extensionsDir) {
    if (platform === "win32") {
      const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
      extensionsDir = path.join(appData, "Adobe", "CEP", "extensions");
    } else if (platform === "darwin") {
      extensionsDir = path.join(os.homedir(), "Library", "Application Support", "Adobe", "CEP", "extensions");
    } else {
      extensionsDir = path.join(os.homedir(), ".adobe", "CEP", "extensions");
    }
  }

  const targets = [
    path.join(extensionsDir, CANONICAL_EXTENSION_NAME),
    path.join(extensionsDir, "ae-bridge")
  ];

  const removedPaths: string[] = [];
  const notFoundPaths: string[] = [];

  for (const target of targets) {
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    if (stat) {
      removeJunctionOrLinkSafe(target);
      removedPaths.push(target);
      log(`  ✓ Removed extension link/folder: ${target}`);
    } else {
      notFoundPaths.push(target);
    }
  }

  if (removedPaths.length === 0) {
    log(`  ℹ No installed AE Bridge extension links found in ${extensionsDir}`);
  } else {
    log("\n✅ AE Bridge CEP extension removed. Restart After Effects to complete uninstall.\n");
    log("  Note: User state/tokens in $AE_BRIDGE_HOME (~/.ae-bridge) were preserved.");
  }

  return { removedPaths, notFoundPaths, extensionsDir };
}

function printUsage(): void {
  console.log(`
AE Bridge CLI — The Adobe After Effects MCP Bridge (v${VERSION})

USAGE:
  ae-bridge                           Start the MCP server over stdio
  ae-bridge install [--host cep|uxp|all]  Install the CEP panel and/or stage the UXP plugin bundle
  ae-bridge uninstall                 Remove the installed CEP panel extension link safely
  ae-bridge doctor [--json]           Inspect system dependencies, ports, and panel connectivity
  ae-bridge config --client <name>    Output or install MCP client configuration

OPTIONS:
  --host       Target host for 'install': 'cep' (default), 'uxp', or 'all'
  --client     Target AI client: 'antigravity', 'claude', 'cursor', 'vscode'
  --write      Write configuration directly into the target client's settings file (creates backup)
  --workspace  Write to workspace-local configuration (.antigravity/, .cursor/, .vscode/)
  --global     Write to global user configuration (default)
  --http [p]   Start optional HTTP/SSE server alongside stdio on port (default 8767)
  --json       Output machine-readable JSON (supported by 'doctor')
  --help, -h   Display this help menu
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0] ? args[0].toLowerCase() : "";

  let httpPort: number | undefined;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--http") {
      httpPort = args[i + 1] && !args[i + 1].startsWith("-") ? Number(args[i + 1]) : 8767;
      break;
    }
  }

  if (!command || command === "start" || command === "serve" || command.startsWith("-")) {
    // Dynamic import to avoid loading heavy tool modules if running CLI utilities
    const { runServer } = await import("./index.js");
    await runServer({ httpPort });
    return;
  }

  switch (command) {
    case "install": {
      let hostTarget: "cep" | "uxp" | "all" = "cep";
      for (let i = 1; i < args.length; i++) {
        if (args[i] === "--host" && args[i + 1]) {
          const val = args[i + 1].toLowerCase();
          if (val === "cep" || val === "uxp" || val === "all") {
            hostTarget = val;
          }
        }
      }
      await handleInstall(hostTarget);
      break;
    }

    case "uninstall":
      await handleUninstall();
      break;

    case "doctor": {
      const isJson = args.includes("--json");
      await handleDoctor(isJson);
      break;
    }

    case "config": {
      let client = "antigravity";
      let write = false;
      let workspace = false;
      let isGlobal = false;

      for (let i = 1; i < args.length; i++) {
        if (args[i] === "--client" && args[i + 1]) {
          client = args[i + 1];
        }
        if (args[i] === "--write") {
          write = true;
        }
        if (args[i] === "--workspace") {
          workspace = true;
        }
        if (args[i] === "--global") {
          isGlobal = true;
        }
      }

      handleConfig({ client, write, workspace, global: isGlobal });
      break;
    }

    case "--help":
    case "-h":
    case "help":
      printUsage();
      break;

    default:
      console.error(`Unknown command: '${command}'`);
      printUsage();
      process.exit(1);
  }
}

const invokedDirectly =
  typeof process.argv[1] === "string" &&
  !process.env.VITEST &&
  (path.resolve(process.argv[1]) === path.resolve(__filename) ||
    /ae-bridge/i.test(path.basename(process.argv[1])) ||
    path.basename(process.argv[1]) === "cli.js" ||
    path.basename(process.argv[1]) === "cli.ts");

if (invokedDirectly) {
  main().catch((err) => {
    console.error("CLI error:", err);
    process.exit(1);
  });
}
