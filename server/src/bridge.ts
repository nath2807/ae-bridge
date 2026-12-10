import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import http from "http";
import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "node:crypto";
import { getAeBridgeHome, VERSION } from "./utils/paths.js";
import { logger } from "./utils/logger.js";
import { BridgeError } from "./utils/errors.js";
import {
  decidePendingApproval,
  listActivePreviewBudgets,
  listPendingApprovals,
  onPreviewBudgetEvent,
  onRenderApprovalEvent,
  resolveRenderConsentMode,
  type RenderConsentMode
} from "./safety/renderConsent.js";
import {
  exchangePairingCode,
  onPairingEvent,
  verifyAnyBridgeToken,
  type HostEngine
} from "./safety/pairing.js";
import {
  HostRouter,
  resolveHostPreference,
  type HostPreference,
  type HostSession,
  type HostSummary
} from "./hub/router.js";

export type { HostPreference, HostSummary };

export const PROTOCOL_VERSION = 2;
export const SERVER_CAPABILITIES = [
  "priorityQueue",
  "heartbeat",
  "busyHeartbeat",
  "renderApproval",
  "previewBudget",
  "multiHost",
  "pairing",
  "structuredErrors",
  "progress",
  "cancel"
];

export type CallPriority = "system" | "user" | "batch";

export interface CallOptions {
  priority?: CallPriority;
  timeoutMs?: number;
  onProgress?: (percent: number, message?: string) => void;
  signal?: AbortSignal;
  /** Optional busy fail-fast threshold in ms; defaults to AE_BRIDGE_BUSY_THRESHOLD_MS (15000ms). */
  failIfBusyMs?: number;
  /** Optional per-call host routing override ('auto' | 'uxp' | 'cep'). */
  preferredHost?: HostPreference;
}

interface QueueItem {
  id: string;
  method: string;
  params: object;
  priority: CallPriority;
  timeoutMs: number;
  enqueuedAt: number;
  preferredHost?: HostPreference;
  onProgress?: (percent: number, message?: string) => void;
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer?: NodeJS.Timeout;
}

interface ActiveCall {
  item: QueueItem;
  socket: WebSocket;
  engine: HostEngine;
  timer: NodeJS.Timeout;
  startedAt: number;
}

interface AeMessage {
  id?: string;
  type?: string;
  token?: string;
  code?: string;
  engine?: HostEngine;
  hostLabel?: string;
  protocolVersion?: number;
  panelVersion?: string;
  capabilities?: string[];
  supportedMethods?: string[];
  ok?: boolean;
  result?: unknown;
  error?: string;
  errorName?: string;
  line?: number;
  file?: string;
  stack?: string;
  timestamp?: number;
  progress?: number;
  progressMessage?: string;
  aeBusy?: boolean;
  activeMethod?: string;
  busyForMs?: number;
  approvalId?: string;
  decision?: "approved" | "denied";
}

let wss: WebSocketServer | null = null;
const hostRouter = new HostRouter();
let heartbeatInterval: NodeJS.Timeout | null = null;

// Telemetry state
let serverStartTime = Date.now();
let cachedAeVersion: string | null = null;
let cachedActiveProject: string | null = null;
let unsubscribeApprovalEvents: (() => void) | null = null;
let unsubscribeBudgetEvents: (() => void) | null = null;
let unsubscribePairingEvents: (() => void) | null = null;

export function getHostRouter(): HostRouter {
  return hostRouter;
}

export function listConnectedHosts(): HostSummary[] {
  return hostRouter.listSummaries();
}

export function hasPanelCapability(capability: string): boolean {
  return hostRouter.hasAnyCapability(capability);
}

export function broadcastPanelEvent(type: string, data: Record<string, unknown> = {}): boolean {
  const sessions = hostRouter.getAllOpenSessions();
  if (sessions.length === 0) return false;
  const serialized = JSON.stringify({ type, ...data });
  let sentAny = false;
  for (const session of sessions) {
    try {
      session.socket.send(serialized);
      sentAny = true;
    } catch {}
  }
  return sentAny;
}

let customCallDispatcher: ((method: string, params: object, options?: any) => Promise<unknown>) | null = null;

export function setCallDispatcher(fn: ((method: string, params: object, options?: any) => Promise<unknown>) | null): void {
  customCallDispatcher = fn;
}

// Prioritized single-thread queue state
const requestQueue: QueueItem[] = [];
let activeExecution: ActiveCall | null = null;

export function getAuthTokenPath(): string {
  const dir = getAeBridgeHome();
  return path.join(dir, "token");
}

export function getOrCreateAuthToken(): string {
  const tokenFile = getAuthTokenPath();
  try {
    if (fs.existsSync(tokenFile)) {
      const existing = fs.readFileSync(tokenFile, "utf-8").trim();
      if (existing.length >= 16) {
        if (os.platform() !== "win32") {
          try {
            fs.chmodSync(tokenFile, 0o600);
          } catch {}
        }
        return existing;
      }
    }
  } catch (err) {
    logger.error("Error reading existing auth token, regenerating:", err);
  }

  const newToken = crypto.randomBytes(32).toString("hex");
  try {
    fs.writeFileSync(tokenFile, newToken, { encoding: "utf-8", mode: 0o600 });
    if (os.platform() !== "win32") {
      try {
        fs.chmodSync(tokenFile, 0o600);
      } catch {}
    }
  } catch (err) {
    logger.error("Failed to persist auth token:", err);
  }
  return newToken;
}

export function isConnected(): boolean {
  if (customCallDispatcher) return true;
  return hostRouter.hasAnyConnected();
}

const PRIORITY_WEIGHTS: Record<CallPriority, number> = {
  system: 0,
  user: 1,
  batch: 2
};

function enqueueRequest(item: QueueItem): void {
  requestQueue.push(item);
  // Sort queue: lower weight first (system < user < batch), then FIFO by enqueuedAt
  requestQueue.sort((a, b) => {
    const pDiff = PRIORITY_WEIGHTS[a.priority] - PRIORITY_WEIGHTS[b.priority];
    if (pDiff !== 0) return pDiff;
    return a.enqueuedAt - b.enqueuedAt;
  });
  processQueue();
}

function processQueue(): void {
  if (activeExecution !== null) {
    return; // Already executing a call; After Effects main thread cannot run concurrently
  }

  if (requestQueue.length === 0) {
    return;
  }

  if (!hostRouter.hasAnyConnected()) {
    // If not connected, items stay enqueued until connection arrives or they time out
    return;
  }

  const nextItem = requestQueue[0];
  const selection = hostRouter.selectHost(nextItem.method, nextItem.preferredHost);
  if (!selection.ok) {
    if (selection.code === "UNSUPPORTED_ON_HOST") {
      requestQueue.shift();
      nextItem.reject(
        new BridgeError(`${selection.error} Hint: ${selection.hint}`, {
          errorName: "UNSUPPORTED_ON_HOST"
        })
      );
      processQueue();
    }
    return;
  }

  requestQueue.shift();
  const targetSession = selection.session;
  const socket = targetSession.socket;

  const timer = setTimeout(() => {
    if (activeExecution && activeExecution.item.id === nextItem.id) {
      activeExecution = null;
      nextItem.reject(
        new Error(`Call '${nextItem.method}' timed out after ${nextItem.timeoutMs / 1000}s waiting for After Effects response`)
      );
      processQueue();
    }
  }, nextItem.timeoutMs);

  activeExecution = {
    item: nextItem,
    socket,
    engine: targetSession.engine,
    timer,
    startedAt: Date.now()
  };

  const requestPayload = JSON.stringify({
    id: nextItem.id,
    method: nextItem.method,
    params: nextItem.params
  });

  try {
    socket.send(requestPayload);
  } catch (err) {
    clearTimeout(timer);
    activeExecution = null;
    nextItem.reject(new Error(`Failed to dispatch message to After Effects (${targetSession.engine}): ${(err as Error).message}`));
    processQueue();
  }
}

function dropSocketCalls(socket: WebSocket, reason: string): void {
  // Reject currently executing call if bound to this socket
  if (activeExecution && activeExecution.socket === socket) {
    clearTimeout(activeExecution.timer);
    const item = activeExecution.item;
    activeExecution = null;
    item.reject(new Error(`After Effects panel disconnected while executing '${item.method}': ${reason}`));
  }

  // Reject enqueued requests only if NO other authenticated host remains connected
  if (!hostRouter.hasAnyConnected()) {
    while (requestQueue.length > 0) {
      const item = requestQueue.shift()!;
      item.reject(new Error(`After Effects panel disconnected before call '${item.method}' could run: ${reason}`));
    }
  } else {
    processQueue();
  }
}

function startHeartbeat(): void {
  if (heartbeatInterval) return;
  heartbeatInterval = setInterval(() => {
    const sessions = hostRouter.getAllOpenSessions();
    if (sessions.length === 0) {
      stopHeartbeat();
      return;
    }

    const now = Date.now();
    for (const session of sessions) {
      // Check if client missed pong for > 10s
      if (session.lastHeartbeatPing > 0 && session.lastHeartbeatPong > 0 && now - session.lastHeartbeatPong > 10000) {
        logger.warn(`Heartbeat pong timed out (>10s) on ${session.engine} host; dropping stale socket connection`);
        try {
          session.socket.close(4008, "Heartbeat timeout");
        } catch {}
        continue;
      }

      session.lastHeartbeatPing = now;
      try {
        session.socket.send(
          JSON.stringify({
            type: "heartbeat_ping",
            timestamp: now
          })
        );
      } catch {}
    }
  }, 5000);
}

function stopHeartbeat(): void {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
}

export function startBridge(customPort?: number): Promise<void> {
  const port = customPort ?? Number(process.env.AE_BRIDGE_PORT || 8765);
  const host = "127.0.0.1";
  const expectedToken = getOrCreateAuthToken();
  serverStartTime = Date.now();

  if (unsubscribeApprovalEvents) unsubscribeApprovalEvents();
  unsubscribeApprovalEvents = onRenderApprovalEvent((event, approval) => {
    broadcastPanelEvent("render_approval_event", {
      event,
      approval,
      pendingApprovals: listPendingApprovals().filter((a) => a.status === "pending"),
      activeBudgets: listActivePreviewBudgets()
    });
  });

  if (unsubscribeBudgetEvents) unsubscribeBudgetEvents();
  unsubscribeBudgetEvents = onPreviewBudgetEvent((event, budget) => {
    broadcastPanelEvent("preview_budget_event", {
      event,
      budget,
      activeBudgets: listActivePreviewBudgets()
    });
  });

  if (unsubscribePairingEvents) unsubscribePairingEvents();
  unsubscribePairingEvents = onPairingEvent((event, payload) => {
    broadcastPanelEvent("pairing_code_event", {
      event,
      ...payload
    });
  });

  return new Promise((resolve, reject) => {
    wss = new WebSocketServer({
      host,
      port,
      maxPayload: 100 * 1024 * 1024 // 100 MB max payload
    });

    wss.on("listening", () => {
      logger.info(`WebSocket listening on ws://${host}:${port} (bound to 127.0.0.1)`);
      resolve();
    });

    wss.on("connection", (ws: WebSocket, req: http.IncomingMessage) => {
      const origin = req.headers.origin;
      if (origin) {
        const lower = origin.toLowerCase();
        if (lower.startsWith("http://") || lower.startsWith("https://")) {
          logger.error(`Rejecting WebSocket connection from untrusted web browser origin: ${origin}`);
          ws.close(4003, "Forbidden origin");
          return;
        }
      }

      logger.info("After Effects panel opened connection, awaiting protocol v2 handshake...");
      let isAuthenticated = false;

      const authTimeout = setTimeout(() => {
        if (!isAuthenticated) {
          logger.error("WebSocket client authentication timed out (3s)");
          try {
            ws.send(JSON.stringify({ type: "auth_failed", error: "Authentication timeout after 3s" }));
            ws.close(4001, "Auth timeout");
          } catch {}
        }
      }, 3000);

      function activateSession(opts: {
        engine: HostEngine;
        protocolVersion: number;
        panelVersion: string;
        capabilities: string[];
        supportedMethods: string[];
        authKind: "master" | "paired";
        hostLabel?: string;
      }): HostSession {
        const now = Date.now();
        const session: HostSession = {
          sessionId: `${opts.engine.toLowerCase()}_${randomUUID().slice(0, 8)}`,
          engine: opts.engine,
          socket: ws,
          protocolVersion: opts.protocolVersion,
          panelVersion: opts.panelVersion,
          capabilities: opts.capabilities,
          supportedMethods: opts.supportedMethods,
          connectedAt: now,
          lastHeartbeatPing: 0,
          lastHeartbeatPong: now,
          latencyMs: null,
          aeBusy: false,
          activeMethod: null,
          busyForMs: 0,
          aeVersion: null,
          activeProject: null,
          authKind: opts.authKind,
          hostLabel: opts.hostLabel
        };

        const replaced = hostRouter.registerSession(session);
        if (replaced && replaced.socket !== ws) {
          logger.info(`Replacing existing ${opts.engine} connection with newest authenticated panel`);
          replaced.socket.on("error", () => {});
          dropSocketCalls(replaced.socket, `Replaced by newer ${opts.engine} panel connection`);
          try {
            replaced.socket.close(4000, `Replaced by newer ${opts.engine} panel connection`);
          } catch {}
        }

        startHeartbeat();
        return session;
      }

      function sendPendingSync(): void {
        const pending = listPendingApprovals().filter((a) => a.status === "pending");
        const activeBudgets = listActivePreviewBudgets();
        if (pending.length > 0 || activeBudgets.length > 0) {
          try {
            ws.send(
              JSON.stringify({
                type: "render_approval_sync",
                pendingApprovals: pending,
                activeBudgets
              })
            );
          } catch {}
        }
      }

      ws.on("message", (raw: string | Buffer) => {
        try {
          const payload: AeMessage = JSON.parse(raw.toString());

          // 1. Initial Handshake, Doctor Probe, or 6-Digit Host Pairing
          if (!isAuthenticated) {
            // Non-disruptive diagnostic probe from doctor CLI
            if (payload.type === "doctor_ping") {
              clearTimeout(authTimeout);
              if (!verifyAnyBridgeToken(payload.token, expectedToken).valid) {
                try {
                  ws.send(JSON.stringify({ type: "doctor_pong", ok: false, error: "Invalid token" }));
                  ws.close(4003, "Invalid token");
                } catch {}
                return;
              }

              if (isConnected()) {
                const start = Date.now();
                callAE("ping", {}, 2000)
                  .then((res: any) => {
                    const elapsed = Date.now() - start;
                    try {
                      ws.send(
                        JSON.stringify({
                          type: "doctor_pong",
                          ok: true,
                          connected: true,
                          latencyMs: elapsed,
                          hosts: hostRouter.listSummaries(),
                          aeVersion: res?.aeVersion || "unknown",
                          projectName: res?.projectName || "Untitled"
                        })
                      );
                      ws.close(1000, "Doctor probe complete");
                    } catch {}
                  })
                  .catch((err) => {
                    try {
                      ws.send(
                        JSON.stringify({
                          type: "doctor_pong",
                          ok: false,
                          connected: true,
                          error: (err as Error).message
                        })
                      );
                      ws.close(1000, "Doctor probe complete");
                    } catch {}
                  });
              } else {
                try {
                  ws.send(
                    JSON.stringify({
                      type: "doctor_pong",
                      ok: false,
                      connected: false,
                      message: "AE Bridge server is running, but no After Effects panel is connected"
                    })
                  );
                  ws.close(1000, "Doctor probe complete");
                } catch {}
              }
              return;
            }

            // 6-digit pairing exchange (primarily for sandboxed UXP panels)
            if (payload.type === "pair_request") {
              clearTimeout(authTimeout);
              const clientProto = payload.protocolVersion ?? PROTOCOL_VERSION;
              if (clientProto !== PROTOCOL_VERSION) {
                try {
                  ws.send(
                    JSON.stringify({
                      type: "pair_failed",
                      errorCode: "PROTOCOL_MISMATCH",
                      error: `Protocol version mismatch: client reported ${clientProto}, server requires version ${PROTOCOL_VERSION}.`
                    })
                  );
                  ws.close(4002, "Protocol mismatch");
                } catch {}
                return;
              }

              const targetEngine: HostEngine = payload.engine === "CEP" ? "CEP" : "UXP";
              const exchange = exchangePairingCode(String(payload.code || ""), {
                engine: targetEngine,
                hostLabel: payload.hostLabel
              });
              if (!exchange.ok) {
                try {
                  ws.send(
                    JSON.stringify({
                      type: "pair_failed",
                      errorCode: exchange.errorCode,
                      error: exchange.error,
                      remainingAttempts: exchange.remainingAttempts
                    })
                  );
                  ws.close(4003, exchange.errorCode);
                } catch {}
                return;
              }

              isAuthenticated = true;
              const session = activateSession({
                engine: exchange.engine,
                protocolVersion: clientProto,
                panelVersion: payload.panelVersion || "unknown",
                capabilities: Array.isArray(payload.capabilities) ? payload.capabilities : [],
                supportedMethods: Array.isArray(payload.supportedMethods) ? payload.supportedMethods : [],
                authKind: "paired",
                hostLabel: exchange.hostLabel
              });

              try {
                ws.send(
                  JSON.stringify({
                    type: "pair_ok",
                    tokenId: exchange.tokenId,
                    sessionToken: exchange.sessionToken,
                    engine: session.engine,
                    sessionId: session.sessionId,
                    protocolVersion: PROTOCOL_VERSION,
                    serverVersion: VERSION,
                    capabilities: SERVER_CAPABILITIES
                  })
                );
                sendPendingSync();
              } catch {}
              logger.info(
                `After Effects ${session.engine} panel paired & authenticated (panel v${session.panelVersion}, protocol v${session.protocolVersion})`
              );
              processQueue();
              return;
            }

            if (payload.type === "auth") {
              const tokenCheck = verifyAnyBridgeToken(payload.token, expectedToken);
              if (!tokenCheck.valid) {
                clearTimeout(authTimeout);
                logger.error("Authentication failed: invalid token received");
                try {
                  ws.send(JSON.stringify({ type: "auth_failed", error: "Invalid authentication token" }));
                  ws.close(4003, "Authentication failed");
                } catch {}
                return;
              }

              // Check Protocol Version (expect protocolVersion 2)
              const clientProto = payload.protocolVersion ?? 1;
              if (clientProto !== PROTOCOL_VERSION) {
                clearTimeout(authTimeout);
                const errMsg = `Protocol version mismatch: client reported ${clientProto}, server requires version ${PROTOCOL_VERSION}. Please update the CEP panel extension and server.`;
                logger.error(errMsg);
                try {
                  ws.send(
                    JSON.stringify({
                      type: "auth_failed",
                      error: errMsg,
                      expectedProtocolVersion: PROTOCOL_VERSION
                    })
                  );
                  ws.close(4002, "Protocol mismatch");
                } catch {}
                return;
              }

              isAuthenticated = true;
              clearTimeout(authTimeout);

              const engine: HostEngine =
                payload.engine === "UXP"
                  ? "UXP"
                  : payload.engine === "CEP"
                    ? "CEP"
                    : tokenCheck.pairedHost?.engine ?? "CEP";
              const supportedMethods = Array.isArray(payload.supportedMethods)
                ? payload.supportedMethods
                : engine === "CEP"
                  ? ["*"]
                  : [];

              const session = activateSession({
                engine,
                protocolVersion: clientProto,
                panelVersion: payload.panelVersion || "unknown",
                capabilities: Array.isArray(payload.capabilities) ? payload.capabilities : [],
                supportedMethods,
                authKind: tokenCheck.kind === "paired" ? "paired" : "master",
                hostLabel: payload.hostLabel ?? tokenCheck.pairedHost?.hostLabel
              });

              try {
                ws.send(
                  JSON.stringify({
                    type: "auth_ok",
                    engine: session.engine,
                    sessionId: session.sessionId,
                    protocolVersion: PROTOCOL_VERSION,
                    serverVersion: VERSION,
                    capabilities: SERVER_CAPABILITIES
                  })
                );
                sendPendingSync();
              } catch {}
              logger.info(
                `After Effects panel authenticated successfully (panel v${session.panelVersion}, protocol v${session.protocolVersion}, engine ${session.engine})`
              );

              // Resume processing queue
              processQueue();
              return;
            } else {
              clearTimeout(authTimeout);
              try {
                ws.send(JSON.stringify({ type: "auth_failed", error: "First message must be auth handshake" }));
                ws.close(4003, "Auth required");
              } catch {}
              return;
            }
          }

          const session = hostRouter.getSessionBySocket(ws);

          // 2. Heartbeat Ping / Pong Handling (with per-host busy telemetry)
          if (payload.type === "heartbeat_pong") {
            if (session) {
              session.lastHeartbeatPong = Date.now();
              if (payload.timestamp) {
                session.latencyMs = Math.max(0, Date.now() - payload.timestamp);
              }
              if (typeof payload.aeBusy === "boolean") {
                session.aeBusy = payload.aeBusy;
                session.activeMethod = payload.activeMethod || null;
                session.busyForMs = typeof payload.busyForMs === "number" ? payload.busyForMs : 0;
              }
            }
            return;
          }

          if (payload.type === "heartbeat_ping") {
            try {
              ws.send(
                JSON.stringify({
                  type: "heartbeat_pong",
                  timestamp: payload.timestamp || Date.now()
                })
              );
            } catch {}
            return;
          }

          // 2b. Human Render Approval Decision from either CEP or UXP Panel (shared server-side)
          if (payload.type === "render_approval_decision" && payload.approvalId) {
            const dec = payload.decision === "approved" ? "approved" : "denied";
            const actor = session ? `${session.engine.toLowerCase()}_panel_user` : "panel_user";
            try {
              const updated = decidePendingApproval(payload.approvalId, dec, actor);
              ws.send(
                JSON.stringify({
                  type: "render_approval_ack",
                  ok: true,
                  approval: updated,
                  pendingApprovals: listPendingApprovals().filter((a) => a.status === "pending"),
                  activeBudgets: listActivePreviewBudgets()
                })
              );
            } catch (decErr) {
              try {
                ws.send(
                  JSON.stringify({
                    type: "render_approval_ack",
                    ok: false,
                    approvalId: payload.approvalId,
                    error: (decErr as Error).message
                  })
                );
              } catch {}
            }
            return;
          }

          // 3. Progress notifications during long-running tasks
          if (payload.type === "progress" && payload.id) {
            if (activeExecution && activeExecution.item.id === payload.id) {
              if (activeExecution.item.onProgress && typeof payload.progress === "number") {
                activeExecution.item.onProgress(payload.progress, payload.progressMessage);
              }
            }
            return;
          }

          // 4. Dispatch Call Responses
          if (!payload.id) return;

          if (activeExecution && activeExecution.item.id === payload.id) {
            clearTimeout(activeExecution.timer);
            const { resolve, reject, method } = activeExecution.item;
            activeExecution = null;

            if (payload.ok) {
              if (method === "ping" && payload.result && typeof payload.result === "object") {
                const res = payload.result as any;
                if (res.aeVersion) {
                  cachedAeVersion = res.aeVersion;
                  if (session) session.aeVersion = res.aeVersion;
                }
                if (res.projectName) {
                  cachedActiveProject = res.projectName;
                  if (session) session.activeProject = res.projectName;
                }
              }
              resolve(payload.result);
            } else {
              const bridgeErr = new BridgeError(payload.error || "ExtendScript execution failed", {
                errorName: payload.errorName,
                line: payload.line,
                file: payload.file,
                stackTrace: payload.stack
              });
              reject(bridgeErr);
            }

            processQueue();
          }
        } catch (err) {
          logger.error("Error parsing client message:", err);
        }
      });

      ws.on("close", (code, reason) => {
        clearTimeout(authTimeout);
        const reasonStr = reason ? reason.toString() : "normal";
        const removed = hostRouter.removeBySocket(ws);
        dropSocketCalls(ws, `Socket closed (${code}: ${reasonStr})`);
        if (removed) {
          logger.warn(`After Effects ${removed.engine} panel disconnected`);
          if (!hostRouter.hasAnyConnected()) {
            stopHeartbeat();
          }
        }
      });

      ws.on("error", (err) => {
        clearTimeout(authTimeout);
        logger.error("Client socket error:", err);
        hostRouter.removeBySocket(ws);
        dropSocketCalls(ws, `Socket error: ${err.message}`);
        if (!hostRouter.hasAnyConnected()) {
          stopHeartbeat();
        }
      });
    });

    wss.on("error", (err) => {
      logger.error("WebSocket server error:", err);
      reject(err);
    });
  });
}

/**
 * Dispatch an After Effects method call to the selected host (CEP or UXP) over WebSocket.
 * Calls are sequenced through a prioritized single-threaded queue.
 */
export async function callAE(
  method: string,
  params: object = {},
  optionsOrTimeout: number | CallOptions = 60000,
  extraOptions?: CallOptions
): Promise<unknown> {
  let timeoutMs = 60000;
  let priority: CallPriority = "user";
  let onProgress: ((percent: number, message?: string) => void) | undefined;
  let signal: AbortSignal | undefined;
  let preferredHost: HostPreference | undefined;

  if (typeof optionsOrTimeout === "number") {
    timeoutMs = optionsOrTimeout;
    if (extraOptions) {
      if (extraOptions.priority) priority = extraOptions.priority;
      if (extraOptions.onProgress) onProgress = extraOptions.onProgress;
      if (extraOptions.signal) signal = extraOptions.signal;
      if (extraOptions.preferredHost) preferredHost = extraOptions.preferredHost;
    }
  } else if (typeof optionsOrTimeout === "object") {
    if (optionsOrTimeout.timeoutMs !== undefined) timeoutMs = optionsOrTimeout.timeoutMs;
    if (optionsOrTimeout.priority !== undefined) priority = optionsOrTimeout.priority;
    if (optionsOrTimeout.onProgress !== undefined) onProgress = optionsOrTimeout.onProgress;
    if (optionsOrTimeout.signal !== undefined) signal = optionsOrTimeout.signal;
    if (optionsOrTimeout.preferredHost !== undefined) preferredHost = optionsOrTimeout.preferredHost;
  }

  if (signal && signal.aborted) {
    throw new Error(`Call '${method}' was aborted before dispatch`);
  }

  if (customCallDispatcher) {
    return customCallDispatcher(method, params, { timeoutMs, priority, onProgress, preferredHost });
  }

  // Busy fail-fast guard: if AE has been stuck inside a single long-running call beyond threshold,
  // return AE_BUSY immediately instead of piling up commands and hanging the session.
  const envBusyThreshold = Number(process.env.AE_BRIDGE_BUSY_THRESHOLD_MS || 15000);
  const busyThresholdMs =
    typeof optionsOrTimeout === "object" && optionsOrTimeout.failIfBusyMs !== undefined
      ? optionsOrTimeout.failIfBusyMs
      : extraOptions?.failIfBusyMs !== undefined
        ? extraOptions.failIfBusyMs
        : Number.isFinite(envBusyThreshold) && envBusyThreshold > 0
          ? envBusyThreshold
          : 15000;

  if (priority !== "system") {
    if (activeExecution) {
      const elapsed = Date.now() - activeExecution.startedAt;
      if (elapsed >= busyThresholdMs) {
        throw new BridgeError(
          `AE_BUSY: After Effects has been busy executing '${activeExecution.item.method}' for ${elapsed}ms. Wait for it to finish or cancel before dispatching '${method}'.`,
          { errorName: "AE_BUSY" }
        );
      }
    } else {
      const busyHost = hostRouter.getAllOpenSessions().find((s) => s.aeBusy && s.busyForMs >= busyThresholdMs);
      if (busyHost) {
        throw new BridgeError(
          `AE_BUSY: After Effects ${busyHost.engine} panel reports busy (${busyHost.activeMethod || "ExtendScript"}, ${busyHost.busyForMs}ms). Wait before dispatching '${method}'.`,
          { errorName: "AE_BUSY" }
        );
      }
    }
  }

  const id = randomUUID();

  return new Promise<unknown>((resolve, reject) => {
    let itemRef: QueueItem | null = null;

    if (signal) {
      signal.addEventListener("abort", () => {
        if (itemRef) {
          const idx = requestQueue.indexOf(itemRef);
          if (idx !== -1) {
            requestQueue.splice(idx, 1);
            reject(new Error(`Call '${method}' was aborted by caller`));
          }
        }
      });
    }

    itemRef = {
      id,
      method,
      params,
      priority,
      timeoutMs,
      enqueuedAt: Date.now(),
      preferredHost,
      onProgress,
      resolve,
      reject
    };

    enqueueRequest(itemRef);
  });
}

export interface BridgeStatusReport {
  connected: boolean;
  protocolVersion: number | null;
  serverVersion: string;
  panelVersion: string | null;
  panelCapabilities: string[];
  latencyMs: number | null;
  aeVersion: string | null;
  activeProject: string | null;
  queueDepth: number;
  aeBusy: boolean;
  activeMethod: string | null;
  activeCallElapsedMs: number;
  renderConsentMode: RenderConsentMode;
  pendingApprovalsCount: number;
  hostPreference: HostPreference;
  activeHost: HostEngine | null;
  hosts: HostSummary[];
  uptimeSeconds: number;
  memory: {
    rssMb: number;
    heapUsedMb: number;
  };
}

export function getBridgeStatus(): BridgeStatusReport {
  const mem = process.memoryUsage();
  const primary = hostRouter.getPrimarySession();
  const hosts = hostRouter.listSummaries();
  const busyHost = hostRouter.getAllOpenSessions().find((s) => s.aeBusy);
  const activeElapsed = activeExecution
    ? Date.now() - activeExecution.startedAt
    : busyHost
      ? busyHost.busyForMs
      : 0;

  return {
    connected: isConnected(),
    protocolVersion: primary ? primary.protocolVersion : null,
    serverVersion: VERSION,
    panelVersion: primary ? primary.panelVersion : null,
    panelCapabilities: primary ? [...primary.capabilities] : [],
    latencyMs: primary ? primary.latencyMs : null,
    aeVersion: primary?.aeVersion ?? cachedAeVersion,
    activeProject: primary?.activeProject ?? cachedActiveProject,
    queueDepth: requestQueue.length + (activeExecution ? 1 : 0),
    aeBusy: Boolean(activeExecution || busyHost),
    activeMethod: activeExecution
      ? activeExecution.item.method
      : busyHost
        ? busyHost.activeMethod
        : null,
    activeCallElapsedMs: activeElapsed,
    renderConsentMode: resolveRenderConsentMode(),
    pendingApprovalsCount: listPendingApprovals().filter((a) => a.status === "pending").length,
    hostPreference: resolveHostPreference(),
    activeHost: primary ? primary.engine : null,
    hosts,
    uptimeSeconds: Math.floor((Date.now() - serverStartTime) / 1000),
    memory: {
      rssMb: Math.round((mem.rss / (1024 * 1024)) * 100) / 100,
      heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 100) / 100
    }
  };
}

/**
 * Stops the WebSocket server, terminates all connected host sessions, and rejects all pending calls.
 */
export async function stopBridge(): Promise<void> {
  stopHeartbeat();
  if (unsubscribeApprovalEvents) {
    unsubscribeApprovalEvents();
    unsubscribeApprovalEvents = null;
  }
  if (unsubscribeBudgetEvents) {
    unsubscribeBudgetEvents();
    unsubscribeBudgetEvents = null;
  }
  if (unsubscribePairingEvents) {
    unsubscribePairingEvents();
    unsubscribePairingEvents = null;
  }

  if (activeExecution) {
    clearTimeout(activeExecution.timer);
    activeExecution.item.reject(new Error("Server is shutting down"));
    activeExecution = null;
  }

  while (requestQueue.length > 0) {
    const item = requestQueue.shift()!;
    item.reject(new Error("Server is shutting down"));
  }

  for (const session of hostRouter.getAllOpenSessions()) {
    session.socket.on("error", () => {});
    try {
      session.socket.close(1000, "Server shutdown");
    } catch {}
  }
  hostRouter.clear();

  if (wss) {
    await new Promise<void>((resolve) => {
      wss!.close(() => resolve());
    });
    wss = null;
  }
}
