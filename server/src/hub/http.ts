import http from "http";
import crypto from "crypto";
import { callAE, getBridgeStatus, hasPanelCapability, CallPriority } from "../bridge.js";
import { listRenderJobs, cancelRenderJob } from "../render/jobs.js";
import { listBlenderJobs, cancelBlenderJob } from "../blender/jobs.js";
import { listMediaJobs, cancelMediaJob } from "../media/ffmpeg.js";
import { exchangePairingCode, verifyAnyBridgeToken } from "../safety/pairing.js";
import {
  checkRenderConsent,
  decidePendingApproval,
  listActivePreviewBudgets,
  listPendingApprovals
} from "../safety/renderConsent.js";
import { logger } from "../utils/logger.js";

const RAW_SCRIPT_METHODS = new Set([
  "executeScript",
  "ae_execute_extendscript",
  "ae_eval_script"
]);

function timingSafeTokenCompare(received: unknown, expected: string): boolean {
  if (typeof received !== "string") return false;
  const receivedBuf = Buffer.from(received.trim(), "utf-8");
  const expectedBuf = Buffer.from(expected.trim(), "utf-8");
  if (receivedBuf.length !== expectedBuf.length || receivedBuf.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(receivedBuf, expectedBuf);
}

/**
 * Validates HTTP Origin headers to prevent cross-site requests from arbitrary websites
 * while permitting local loopback clients and Adobe CEP panels (`file://` / `"null"`).
 */
export function isAllowedHttpOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const trimmed = origin.trim();
  if (trimmed === "null" || trimmed.startsWith("file://")) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

/**
 * Starts an optional lightweight HTTP bridge server allowing authorized local clients
 * and the CEP Panel 2.0 Control Room to query status, monitor jobs, and dispatch calls.
 */
export function startHttpBridge(port: number, expectedToken: string): Promise<http.Server> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const origin = req.headers.origin;
      if (!isAllowedHttpOrigin(origin)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Forbidden: Cross-origin requests from non-loopback origins are blocked." }));
        return;
      }

      if (origin) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
      }
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-AE-Bridge-Token");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);

      // Endpoint: POST /pair — exchange a 6-digit pairing code for a per-host session token (loopback-only, 3-attempt locked)
      if (req.method === "POST" && url.pathname === "/pair") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });
        req.on("end", () => {
          try {
            const payload = JSON.parse(body || "{}");
            const code = typeof payload.code === "string" ? payload.code : "";
            const engine = payload.engine === "CEP" ? "CEP" : "UXP";
            const hostLabel = typeof payload.hostLabel === "string" ? payload.hostLabel : undefined;
            const exchanged = exchangePairingCode(code, { engine, hostLabel });
            if (!exchanged.ok) {
              const statusCode =
                exchanged.errorCode === "PAIRING_LOCKED"
                  ? 429
                  : exchanged.errorCode === "PAIRING_EXPIRED" || exchanged.errorCode === "PAIRING_USED"
                    ? 410
                    : 401;
              res.writeHead(statusCode, { "Content-Type": "application/json" });
              res.end(JSON.stringify(exchanged));
              return;
            }
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify(exchanged));
          } catch (err: any) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: err.message || String(err) }));
          }
        });
        return;
      }

      // Authenticate via Authorization header or query token (accepts master token or paired UXP/CEP session token)
      const authHeader = req.headers.authorization || (req.headers["x-ae-bridge-token"] as string) || "";
      const bearerToken = authHeader.replace(/^Bearer\s+/i, "").trim();
      const queryToken = url.searchParams.get("token") || "";
      const providedToken = bearerToken || queryToken;

      if (!verifyAnyBridgeToken(providedToken, expectedToken).valid && !timingSafeTokenCompare(providedToken, expectedToken)) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Unauthorized: Invalid or missing token" }));
        return;
      }

      // Endpoint: GET /status or GET /health
      if (req.method === "GET" && (url.pathname === "/status" || url.pathname === "/health")) {
        const status = getBridgeStatus();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(status, null, 2));
        return;
      }

      // Endpoint: GET /jobs — lists active & recent aerender + Blender + media analysis background jobs + pending approvals + preview budgets
      if (req.method === "GET" && url.pathname === "/jobs") {
        const renderJobs = listRenderJobs();
        const blenderJobs = listBlenderJobs();
        const mediaJobs = listMediaJobs();
        const pendingApprovals = listPendingApprovals().filter((a) => a.status === "pending");
        const activeBudgets = listActivePreviewBudgets();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify(
            {
              ok: true,
              renderJobs,
              blenderJobs,
              mediaJobs,
              pendingApprovals,
              activeBudgets
            },
            null,
            2
          )
        );
        return;
      }

      // Endpoint: GET /approvals — lists pending and recent human render approval requests & preview budgets
      if (req.method === "GET" && url.pathname === "/approvals") {
        const approvals = listPendingApprovals();
        const activeBudgets = listActivePreviewBudgets();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, approvals, activeBudgets }, null, 2));
        return;
      }

      // Endpoint: POST /approvals/decide — approve or deny a pending render request from CEP Panel
      if (req.method === "POST" && url.pathname === "/approvals/decide") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });
        req.on("end", () => {
          try {
            const payload = JSON.parse(body || "{}");
            const { approvalId, decision } = payload;
            if (!approvalId || typeof approvalId !== "string") {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false, error: "Missing required 'approvalId' parameter" }));
              return;
            }
            if (decision !== "approved" && decision !== "denied") {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false, error: "Parameter 'decision' must be 'approved' or 'denied'" }));
              return;
            }
            const updated = decidePendingApproval(approvalId, decision, "panel_user");
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, approval: updated }, null, 2));
          } catch (err: any) {
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: err.message || String(err) }));
          }
        });
        return;
      }

      // Endpoint: POST /jobs/cancel — cancel an active aerender or Blender job
      if (req.method === "POST" && url.pathname === "/jobs/cancel") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });
        req.on("end", () => {
          try {
            const payload = JSON.parse(body || "{}");
            const { jobId, type = "render" } = payload;
            if (!jobId || typeof jobId !== "string") {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false, error: "Missing required 'jobId' parameter" }));
              return;
            }
            const jobKind = payload.kind || payload.type || "render";
            const cancelled =
              jobKind === "blender"
                ? Boolean(cancelBlenderJob(jobId))
                : jobKind === "media"
                  ? Boolean(cancelMediaJob(jobId))
                  : Boolean(cancelRenderJob(jobId));
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, jobId, type: jobKind, cancelled }));
          } catch (err: any) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: err.message || String(err) }));
          }
        });
        return;
      }

      // Endpoint: POST /call
      if (req.method === "POST" && url.pathname === "/call") {
        let body = "";
        req.on("data", (chunk) => {
          body += chunk.toString();
        });

        req.on("end", async () => {
          try {
            const payload = JSON.parse(body || "{}");
            const { method, params = {}, priority = "user", timeoutMs = 60000 } = payload;

            if (!method || typeof method !== "string") {
              res.writeHead(400, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false, error: "Missing required 'method' parameter" }));
              return;
            }

            if (process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS === "false") {
              if (RAW_SCRIPT_METHODS.has(method)) {
                res.writeHead(403, { "Content-Type": "application/json" });
                res.end(
                  JSON.stringify({
                    ok: false,
                    error: `Method '${method}' is disabled by configuration (AE_BRIDGE_ALLOW_RAW_SCRIPTS=false).`
                  })
                );
                return;
              }
              if ((method === "batch" || method === "ae_batch") && Array.isArray(params?.calls)) {
                const blocked = params.calls.find(
                  (c: any) => c && RAW_SCRIPT_METHODS.has(String(c.tool || c.method || ""))
                );
                if (blocked) {
                  res.writeHead(403, { "Content-Type": "application/json" });
                  res.end(
                    JSON.stringify({
                      ok: false,
                      error: "Batch rejected: raw ExtendScript execution is disabled (AE_BRIDGE_ALLOW_RAW_SCRIPTS=false)."
                    })
                  );
                  return;
                }
              }
            }

            // Enforce render consent gate on HTTP /call as well (closes hidden-path bypasses)
            const consent = checkRenderConsent(method, params, {
              panelApprovalConnected: hasPanelCapability("renderApproval")
            });
            if (!consent.allowed) {
              if (consent.kind === "awaiting_user_approval") {
                res.writeHead(202, { "Content-Type": "application/json" });
                res.end(
                  JSON.stringify({
                    ok: false,
                    status: "awaiting_user_approval",
                    approval: consent.approval,
                    message: consent.message
                  })
                );
                return;
              }
              res.writeHead(403, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: false, error: consent.error }));
              return;
            }

            const result = await callAE(method, params, {
              priority: priority as CallPriority,
              timeoutMs
            });

            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: true, result }));
          } catch (err: any) {
            res.writeHead(500, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ ok: false, error: err.message || String(err) }));
          }
        });
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "Not Found" }));
    });

    server.listen(port, "127.0.0.1", () => {
      logger.info(`Streamable HTTP Bridge listening on http://127.0.0.1:${port}`);
      resolve(server);
    });

    server.on("error", (err) => {
      logger.error("HTTP Bridge error:", err);
      reject(err);
    });
  });
}
