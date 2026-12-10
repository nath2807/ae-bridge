/**
 * Multi-Client Host Router (Track C / C4 — v2.6.0).
 *
 * Maintains concurrent authenticated host sessions per engine (`CEP`, `UXP`) so
 * the CEP Control Room panel (AE 2024–27.x) and the UXP Control Room panel
 * (AE Beta 27.1+ / Q2 2027 GA) can operate side by side on the exact same server.
 *
 * Routing policy via `AE_BRIDGE_HOST_PREFERENCE=auto|uxp|cep`:
 *   - `auto` (default): prefers UXP when connected AND supporting `method`, else CEP.
 *   - `uxp`: strictly routes to UXP (returns UNSUPPORTED_ON_HOST if unsupported or unavailable).
 *   - `cep`: strictly routes to CEP (returns UNSUPPORTED_ON_HOST if unsupported or unavailable).
 */

import { WebSocket } from "ws";
import type { HostEngine } from "../safety/pairing.js";

export type HostPreference = "auto" | "uxp" | "cep";

export interface HostSession {
  sessionId: string;
  engine: HostEngine;
  socket: WebSocket;
  protocolVersion: number;
  panelVersion: string;
  capabilities: string[];
  supportedMethods: string[];
  connectedAt: number;
  lastHeartbeatPing: number;
  lastHeartbeatPong: number;
  latencyMs: number | null;
  aeBusy: boolean;
  activeMethod: string | null;
  busyForMs: number;
  aeVersion: string | null;
  activeProject: string | null;
  authKind: "master" | "paired";
  hostLabel?: string;
}

export interface HostSummary {
  sessionId: string;
  engine: HostEngine;
  connected: boolean;
  protocolVersion: number;
  panelVersion: string;
  capabilities: string[];
  supportedMethodsCount: number;
  supportsAllMethods: boolean;
  latencyMs: number | null;
  aeBusy: boolean;
  activeMethod: string | null;
  busyForMs: number;
  aeVersion: string | null;
  activeProject: string | null;
  authKind: "master" | "paired";
  hostLabel?: string;
  connectedAt: number;
}

export type HostSelectionResult =
  | { ok: true; session: HostSession }
  | {
      ok: false;
      code: "NOT_CONNECTED" | "UNSUPPORTED_ON_HOST";
      error: string;
      hint: string;
    };

export function resolveHostPreference(override?: HostPreference): HostPreference {
  if (override === "auto" || override === "uxp" || override === "cep") {
    return override;
  }
  const raw = String(process.env.AE_BRIDGE_HOST_PREFERENCE || "auto").trim().toLowerCase();
  if (raw === "uxp" || raw === "cep" || raw === "auto") {
    return raw;
  }
  return "auto";
}

export function sessionSupportsMethod(session: HostSession, method: string): boolean {
  const list = session.supportedMethods;
  if (!list || list.length === 0 || list.includes("*")) {
    return true;
  }
  const trimmed = String(method || "").trim();
  if (!trimmed) return false;
  if (list.includes(trimmed)) return true;
  if (trimmed.startsWith("ae_") && list.includes(trimmed.slice(3))) return true;
  if (!trimmed.startsWith("ae_") && list.includes(`ae_${trimmed}`)) return true;
  return false;
}

export class HostRouter {
  private sessions = new Map<HostEngine, HostSession>();

  registerSession(session: HostSession): HostSession | null {
    const existing = this.sessions.get(session.engine) ?? null;
    this.sessions.set(session.engine, session);
    return existing && existing.socket !== session.socket ? existing : null;
  }

  removeBySocket(socket: WebSocket): HostSession | null {
    for (const [engine, session] of this.sessions.entries()) {
      if (session.socket === socket) {
        this.sessions.delete(engine);
        return session;
      }
    }
    return null;
  }

  getSessionBySocket(socket: WebSocket): HostSession | null {
    for (const session of this.sessions.values()) {
      if (session.socket === socket) return session;
    }
    return null;
  }

  getSession(engine: HostEngine): HostSession | null {
    const s = this.sessions.get(engine);
    if (!s || s.socket.readyState !== WebSocket.OPEN) return null;
    return s;
  }

  getAllOpenSessions(): HostSession[] {
    const result: HostSession[] = [];
    for (const session of this.sessions.values()) {
      if (session.socket.readyState === WebSocket.OPEN) {
        result.push(session);
      }
    }
    return result;
  }

  hasAnyConnected(): boolean {
    return this.getAllOpenSessions().length > 0;
  }

  hasAnyCapability(capability: string): boolean {
    return this.getAllOpenSessions().some((s) => s.capabilities.includes(capability));
  }

  getPrimarySession(overridePreference?: HostPreference): HostSession | null {
    const pref = resolveHostPreference(overridePreference);
    const uxp = this.getSession("UXP");
    const cep = this.getSession("CEP");
    if (pref === "uxp") return uxp ?? cep;
    if (pref === "cep") return cep ?? uxp;
    // auto: prefer UXP if connected, else CEP
    return uxp ?? cep;
  }

  selectHost(method: string, overridePreference?: HostPreference): HostSelectionResult {
    const pref = resolveHostPreference(overridePreference);
    const uxp = this.getSession("UXP");
    const cep = this.getSession("CEP");

    if (!uxp && !cep) {
      return {
        ok: false,
        code: "NOT_CONNECTED",
        error: `No After Effects host panel is connected to execute '${method}'.`,
        hint: "Open Window > Extensions > AE Bridge (CEP) or load the AE Bridge UXP panel via UDT."
      };
    }

    if (pref === "uxp") {
      if (uxp && sessionSupportsMethod(uxp, method)) {
        return { ok: true, session: uxp };
      }
      const connectedEngines = this.getAllOpenSessions().map((s) => s.engine).join(", ");
      return {
        ok: false,
        code: "UNSUPPORTED_ON_HOST",
        error: `UNSUPPORTED_ON_HOST: Method '${method}' is not supported on preferred host 'uxp' (connected: ${connectedEngines}).`,
        hint: cep
          ? "Set AE_BRIDGE_HOST_PREFERENCE=auto or cep to fall back to the connected CEP panel."
          : "Connect the AE Bridge UXP panel (or CEP panel with AE_BRIDGE_HOST_PREFERENCE=auto)."
      };
    }

    if (pref === "cep") {
      if (cep && sessionSupportsMethod(cep, method)) {
        return { ok: true, session: cep };
      }
      const connectedEngines = this.getAllOpenSessions().map((s) => s.engine).join(", ");
      return {
        ok: false,
        code: "UNSUPPORTED_ON_HOST",
        error: `UNSUPPORTED_ON_HOST: Method '${method}' is not supported on preferred host 'cep' (connected: ${connectedEngines}).`,
        hint: uxp
          ? "Set AE_BRIDGE_HOST_PREFERENCE=auto or uxp to route to the connected UXP panel."
          : "Open the AE Bridge CEP panel in After Effects (Window > Extensions > AE Bridge)."
      };
    }

    // auto: prefer UXP when connected & supports method, otherwise CEP
    if (uxp && sessionSupportsMethod(uxp, method)) {
      return { ok: true, session: uxp };
    }
    if (cep && sessionSupportsMethod(cep, method)) {
      return { ok: true, session: cep };
    }

    const connectedEngines = this.getAllOpenSessions().map((s) => s.engine).join(", ");
    return {
      ok: false,
      code: "UNSUPPORTED_ON_HOST",
      error: `UNSUPPORTED_ON_HOST: None of the connected hosts (${connectedEngines}) declare support for '${method}'.`,
      hint: "Connect the CEP panel (full ExtendScript parity) or update the UXP plugin handler parity table."
    };
  }

  listSummaries(): HostSummary[] {
    return this.getAllOpenSessions().map((s) => ({
      sessionId: s.sessionId,
      engine: s.engine,
      connected: s.socket.readyState === WebSocket.OPEN,
      protocolVersion: s.protocolVersion,
      panelVersion: s.panelVersion,
      capabilities: [...s.capabilities],
      supportedMethodsCount: s.supportedMethods.includes("*") ? -1 : s.supportedMethods.length,
      supportsAllMethods: s.supportedMethods.length === 0 || s.supportedMethods.includes("*"),
      latencyMs: s.latencyMs,
      aeBusy: s.aeBusy,
      activeMethod: s.activeMethod,
      busyForMs: s.busyForMs,
      aeVersion: s.aeVersion,
      activeProject: s.activeProject,
      authKind: s.authKind,
      hostLabel: s.hostLabel,
      connectedAt: s.connectedAt
    }));
  }

  clear(): void {
    this.sessions.clear();
  }
}
