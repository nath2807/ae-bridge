/**
 * Secure 6-Digit Host Pairing & Per-Host Session Tokens (Track C / C3 — v2.6.0).
 *
 * UXP plugins run inside a sandbox and cannot read ~/.ae-bridge/token without fullAccess.
 * Pairing flow:
 *   1. Server generates a crypto-random 6-digit code (2-minute TTL, 3-attempt lockout)
 *      via `ae_pair_host`, broadcasting the code to any connected CEP panel as well.
 *   2. User enters the 6-digit code in the UXP panel (over WebSocket `pair_request` or HTTP `POST /pair`).
 *   3. Server verifies via timing-safe comparison, marks the code consumed (no replay),
 *      and issues a per-host session token persisted in `~/.ae-bridge/paired_hosts.json`.
 */

import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { getAeBridgeHome } from "../utils/paths.js";

export type HostEngine = "CEP" | "UXP";

export interface PairingChallenge {
  pairingId: string;
  code: string;
  engine: HostEngine;
  createdAt: number;
  expiresAt: number;
  attempts: number;
  maxAttempts: number;
  locked: boolean;
  used: boolean;
}

export interface PairedHostRecord {
  tokenId: string;
  token: string;
  engine: HostEngine;
  hostLabel: string;
  issuedAt: number;
  lastUsedAt: number;
}

export type PairingEventKind = "created" | "paired" | "locked" | "expired" | "revoked";
type PairingListener = (event: PairingEventKind, payload: Record<string, unknown>) => void;

const DEFAULT_PAIRING_TTL_MS = 2 * 60 * 1000; // 2 minutes
const DEFAULT_MAX_ATTEMPTS = 3;

let currentChallenge: PairingChallenge | null = null;
const pairedHosts = new Map<string, PairedHostRecord>(); // tokenId -> record
let loadedFromHome: string | null = null;
const pairingListeners = new Set<PairingListener>();

export function timingSafeTokenEqual(received: unknown, expected: string): boolean {
  if (typeof received !== "string" || typeof expected !== "string") return false;
  const a = Buffer.from(received.trim(), "utf-8");
  const b = Buffer.from(expected.trim(), "utf-8");
  if (a.length === 0 || b.length === 0) return false;
  if (a.length !== b.length) {
    // Perform dummy equal-length compare to keep timing behavior consistent
    crypto.timingSafeEqual(b, b);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function getPairedHostsPath(): string {
  return path.join(getAeBridgeHome(), "paired_hosts.json");
}

function ensureLoaded(): void {
  const home = getAeBridgeHome();
  if (loadedFromHome === home) return;
  loadedFromHome = home;
  pairedHosts.clear();
  try {
    const file = getPairedHostsPath();
    if (fs.existsSync(file)) {
      const raw = JSON.parse(fs.readFileSync(file, "utf-8"));
      if (Array.isArray(raw)) {
        for (const rec of raw) {
          if (rec && typeof rec.tokenId === "string" && typeof rec.token === "string") {
            pairedHosts.set(rec.tokenId, rec as PairedHostRecord);
          }
        }
      }
    }
  } catch {
    // ignore corrupt/unreadable file and start empty
  }
}

function persistPairedHosts(): void {
  try {
    const file = getPairedHostsPath();
    const dir = path.dirname(file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const data = JSON.stringify(Array.from(pairedHosts.values()), null, 2);
    fs.writeFileSync(file, data, { encoding: "utf-8", mode: 0o600 });
    if (os.platform() !== "win32") {
      try {
        fs.chmodSync(file, 0o600);
      } catch {}
    }
  } catch {
    // best effort persistence
  }
}

function emitPairingEvent(event: PairingEventKind, payload: Record<string, unknown>): void {
  for (const listener of pairingListeners) {
    try {
      listener(event, payload);
    } catch {}
  }
}

export function onPairingEvent(listener: PairingListener): () => void {
  pairingListeners.add(listener);
  return () => {
    pairingListeners.delete(listener);
  };
}

export function createPairingChallenge(options?: {
  engine?: HostEngine;
  ttlMs?: number;
  maxAttempts?: number;
  now?: number;
}): PairingChallenge {
  ensureLoaded();
  const now = options?.now ?? Date.now();
  const ttlMs = Math.max(5_000, Math.min(10 * 60_000, options?.ttlMs ?? DEFAULT_PAIRING_TTL_MS));
  const maxAttempts = Math.max(1, Math.min(10, options?.maxAttempts ?? DEFAULT_MAX_ATTEMPTS));
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

  currentChallenge = {
    pairingId: `pair_${crypto.randomBytes(6).toString("hex")}`,
    code,
    engine: options?.engine ?? "UXP",
    createdAt: now,
    expiresAt: now + ttlMs,
    attempts: 0,
    maxAttempts,
    locked: false,
    used: false
  };

  emitPairingEvent("created", {
    pairingId: currentChallenge.pairingId,
    code: currentChallenge.code,
    engine: currentChallenge.engine,
    expiresAt: currentChallenge.expiresAt,
    ttlSeconds: Math.round(ttlMs / 1000)
  });

  return { ...currentChallenge };
}

export function getActivePairingChallenge(now = Date.now()): PairingChallenge | null {
  if (!currentChallenge) return null;
  if (currentChallenge.used || currentChallenge.locked || now > currentChallenge.expiresAt) {
    return null;
  }
  return { ...currentChallenge };
}

export type PairExchangeResult =
  | {
      ok: true;
      tokenId: string;
      sessionToken: string;
      engine: HostEngine;
      hostLabel: string;
      issuedAt: number;
    }
  | {
      ok: false;
      errorCode: "NO_ACTIVE_PAIRING" | "PAIRING_EXPIRED" | "PAIRING_LOCKED" | "PAIRING_USED" | "INVALID_CODE";
      error: string;
      remainingAttempts?: number;
    };

export function exchangePairingCode(
  code: string,
  options?: { engine?: HostEngine; hostLabel?: string; now?: number }
): PairExchangeResult {
  ensureLoaded();
  const now = options?.now ?? Date.now();

  if (!currentChallenge) {
    return {
      ok: false,
      errorCode: "NO_ACTIVE_PAIRING",
      error: "No active pairing session. Run ae_pair_host to generate a 6-digit pairing code."
    };
  }

  if (currentChallenge.used) {
    return {
      ok: false,
      errorCode: "PAIRING_USED",
      error: "This pairing code has already been used. Run ae_pair_host to generate a new code."
    };
  }

  if (currentChallenge.locked) {
    return {
      ok: false,
      errorCode: "PAIRING_LOCKED",
      error: "Pairing code is locked after too many failed attempts. Run ae_pair_host to generate a new code.",
      remainingAttempts: 0
    };
  }

  if (now > currentChallenge.expiresAt) {
    emitPairingEvent("expired", { pairingId: currentChallenge.pairingId });
    return {
      ok: false,
      errorCode: "PAIRING_EXPIRED",
      error: "Pairing code has expired (2-minute TTL). Run ae_pair_host to generate a fresh code."
    };
  }

  const normalized = typeof code === "string" ? code.replace(/[\s-]+/g, "").trim() : "";
  const matched = timingSafeTokenEqual(normalized, currentChallenge.code);

  if (!matched) {
    currentChallenge.attempts += 1;
    const remaining = Math.max(0, currentChallenge.maxAttempts - currentChallenge.attempts);
    if (currentChallenge.attempts >= currentChallenge.maxAttempts) {
      currentChallenge.locked = true;
      emitPairingEvent("locked", { pairingId: currentChallenge.pairingId });
      return {
        ok: false,
        errorCode: "PAIRING_LOCKED",
        error: `Invalid pairing code. Maximum attempts (${currentChallenge.maxAttempts}) exceeded; challenge locked.`,
        remainingAttempts: 0
      };
    }
    return {
      ok: false,
      errorCode: "INVALID_CODE",
      error: `Invalid 6-digit pairing code (${remaining} attempt(s) remaining).`,
      remainingAttempts: remaining
    };
  }

  // Success: consume code immediately to prevent replay
  currentChallenge.used = true;
  const engine: HostEngine = options?.engine ?? currentChallenge.engine;
  const tokenId = `host_${crypto.randomBytes(6).toString("hex")}`;
  const prefix = engine === "UXP" ? "uxp_tok_" : "cep_tok_";
  const sessionToken = `${prefix}${crypto.randomBytes(24).toString("hex")}`;
  const record: PairedHostRecord = {
    tokenId,
    token: sessionToken,
    engine,
    hostLabel: options?.hostLabel || `${engine} Control Room`,
    issuedAt: now,
    lastUsedAt: now
  };

  pairedHosts.set(tokenId, record);
  persistPairedHosts();

  emitPairingEvent("paired", {
    pairingId: currentChallenge.pairingId,
    tokenId,
    engine,
    hostLabel: record.hostLabel
  });

  return {
    ok: true,
    tokenId,
    sessionToken,
    engine,
    hostLabel: record.hostLabel,
    issuedAt: now
  };
}

export function verifyAnyBridgeToken(
  received: unknown,
  masterToken: string
): { valid: boolean; kind: "master" | "paired" | "invalid"; pairedHost?: Omit<PairedHostRecord, "token"> } {
  if (typeof received !== "string" || received.trim().length === 0) {
    return { valid: false, kind: "invalid" };
  }

  if (timingSafeTokenEqual(received, masterToken)) {
    return { valid: true, kind: "master" };
  }

  ensureLoaded();
  let matchedRecord: PairedHostRecord | null = null;
  for (const rec of pairedHosts.values()) {
    if (timingSafeTokenEqual(received, rec.token)) {
      matchedRecord = rec;
    }
  }

  if (matchedRecord) {
    matchedRecord.lastUsedAt = Date.now();
    return {
      valid: true,
      kind: "paired",
      pairedHost: {
        tokenId: matchedRecord.tokenId,
        engine: matchedRecord.engine,
        hostLabel: matchedRecord.hostLabel,
        issuedAt: matchedRecord.issuedAt,
        lastUsedAt: matchedRecord.lastUsedAt
      }
    };
  }

  return { valid: false, kind: "invalid" };
}

export function listPairedHosts(): Array<Omit<PairedHostRecord, "token">> {
  ensureLoaded();
  return Array.from(pairedHosts.values()).map((r) => ({
    tokenId: r.tokenId,
    engine: r.engine,
    hostLabel: r.hostLabel,
    issuedAt: r.issuedAt,
    lastUsedAt: r.lastUsedAt
  }));
}

export function revokePairedHost(tokenId: string): boolean {
  ensureLoaded();
  const existed = pairedHosts.delete(tokenId);
  if (existed) {
    persistPairedHosts();
    emitPairingEvent("revoked", { tokenId });
  }
  return existed;
}

export function resetPairingStateForTests(): void {
  currentChallenge = null;
  pairedHosts.clear();
  loadedFromHome = null;
}
