import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  callAE,
  getBridgeStatus,
  listConnectedHosts,
  type HostPreference
} from "../bridge.js";
import {
  createPairingChallenge,
  getActivePairingChallenge,
  listPairedHosts,
  revokePairedHost
} from "../safety/pairing.js";
import { resolveHostPreference } from "../hub/router.js";
import { searchToolsInCatalog, listProfilesInfo } from "./profiles.js";
import { listToolsetsInfo } from "./toolsets.js";

function formatResult(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2);
}

export function registerCoreTools(server: McpServer): void {
  // 1. ae_ping
  server.tool(
    "ae_ping",
    "Ping After Effects to check connection, version, and active project.",
    {},
    async () => {
      try {
        const result = await callAE("ping", {});
        return {
          content: [{ type: "text", text: formatResult(result) }]
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: (err as Error).message }],
          isError: true
        };
      }
    }
  );

  // 2. ae_get_project_info
  server.tool(
    "ae_get_project_info",
    "Get information about the open project and compositions in After Effects.",
    {},
    async () => {
      try {
        const result = await callAE("getProjectInfo", {});
        return {
          content: [{ type: "text", text: formatResult(result) }]
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: (err as Error).message }],
          isError: true
        };
      }
    }
  );

  // 3. ae_execute_extendscript
  server.tool(
    "ae_execute_extendscript",
    "LAST RESORT: run raw ExtendScript only when no dedicated ae_ tool can do the job.",
    {
      code: z.string().describe("ExtendScript code to execute in After Effects")
    },
    async ({ code }) => {
      if (process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS === "false") {
        return {
          content: [
            {
              type: "text",
              text: "ae_execute_extendscript is disabled by configuration (AE_BRIDGE_ALLOW_RAW_SCRIPTS=false). Use dedicated ae_* tools instead."
            }
          ],
          isError: true
        };
      }
      try {
        const result = await callAE("executeScript", { code });
        return {
          content: [{ type: "text", text: formatResult(result) }]
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: (err as Error).message }],
          isError: true
        };
      }
    }
  );

  // 4. ae_bridge_status
  server.tool(
    "ae_bridge_status",
    "Inspect the health, connection status, round-trip latency, queue depth, and memory telemetry of the AE Bridge connection.",
    {},
    async () => {
      const status = getBridgeStatus();
      return {
        content: [{ type: "text", text: formatResult(status) }]
      };
    }
  );

  // 5. ae_batch
  server.tool(
    "ae_batch",
    "Execute multiple AE Bridge tool calls sequentially in a single round trip wrapped inside an undo group. Reduces latency and network overhead for multi-step operations.",
    {
      calls: z.array(
        z.object({
          tool: z.string().describe("Tool name to execute (e.g. 'ae_create_comp', 'ae_add_text')"),
          args: z.record(z.any()).optional().describe("Tool arguments/parameters")
        })
      ).min(1).describe("Ordered array of tool calls to execute sequentially")
    },
    async ({ calls }) => {
      if (process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS === "false") {
        const blockedMethods = new Set(["executeScript", "ae_execute_extendscript", "ae_eval_script"]);
        const forbidden = calls.find((c) => blockedMethods.has(c.tool));
        if (forbidden) {
          return {
            content: [
              {
                type: "text",
                text: `Batch rejected: '${forbidden.tool}' is disabled by configuration (AE_BRIDGE_ALLOW_RAW_SCRIPTS=false).`
              }
            ],
            isError: true
          };
        }
      }
      try {
        const result = await callAE("batch", { calls });
        return {
          content: [{ type: "text", text: formatResult(result) }]
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: (err as Error).message }],
          isError: true
        };
      }
    }
  );

  // 6. ae_search_tools
  server.tool(
    "ae_search_tools",
    "Search all available AE Bridge tools by keyword, tag, or category to discover tool capabilities, parameters, and profile assignments.",
    {
      query: z.string().optional().describe("Keyword to search in tool name and description"),
      tag: z.string().optional().describe("Optional tag filter (e.g. 'comps', 'layers', 'animation', 'render', 'blender', 'qa')"),
      category: z.string().optional().describe("Optional category name filter"),
      limit: z.number().int().min(1).max(100).optional().default(20).describe("Maximum number of results to return (default 20)")
    },
    async (params) => {
      const results = searchToolsInCatalog(params);
      return {
        content: [{ type: "text", text: formatResult(results) }]
      };
    }
  );

  // 7. ae_list_profiles
  server.tool(
    "ae_list_profiles",
    "List active and available tool profiles ('minimal', 'standard', 'blender', 'full') with their descriptions, active status, and tool counts. Profiles reduce token overhead by exposing only the tools relevant to the current task.",
    {},
    async () => {
      const info = listProfilesInfo();
      return {
        content: [{ type: "text", text: formatResult(info) }]
      };
    }
  );

  // 8. list_toolsets (always enabled regardless of active toolsets or profile)
  server.tool(
    "list_toolsets",
    "List all available AE Bridge toolsets, whether each is currently enabled, descriptions, tool counts, tool names, and active AE_BRIDGE_TOOLSETS / AE_BRIDGE_PROFILE mode.",
    {},
    async () => {
      const info = listToolsetsInfo();
      return {
        content: [{ type: "text", text: formatResult(info) }]
      };
    }
  );

  // 9. ae_undo
  server.tool(
    "ae_undo",
    "Undo the last action (or multiple actions) in After Effects.",
    {
      steps: z.number().int().min(1).max(20).optional().default(1).describe("Number of undo steps to execute (default 1)")
    },
    async ({ steps }) => {
      try {
        const result = await callAE("undo", { steps });
        return {
          content: [{ type: "text", text: formatResult(result) }]
        };
      } catch (err) {
        return {
          content: [{ type: "text", text: (err as Error).message }],
          isError: true
        };
      }
    }
  );

  // 10. ae_pair_host
  server.tool(
    "ae_pair_host",
    "Generate a short-lived 6-digit pairing code (2-minute TTL, 3-attempt lockout) to securely pair a sandboxed UXP Control Room panel (or secondary host) without granting full filesystem access. Automatically broadcasts the code to any connected CEP panel.",
    {
      engine: z.enum(["UXP", "CEP"]).optional().default("UXP").describe("Target host engine to pair (default 'UXP')"),
      ttlSeconds: z
        .number()
        .int()
        .min(15)
        .max(600)
        .optional()
        .default(120)
        .describe("Code expiration window in seconds (default 120s / 2 minutes)"),
      revokeTokenId: z
        .string()
        .optional()
        .describe("Optional paired host tokenId to revoke instead of creating a new pairing challenge")
    },
    async ({ engine, ttlSeconds, revokeTokenId }) => {
      if (revokeTokenId) {
        const revoked = revokePairedHost(revokeTokenId);
        return {
          content: [
            {
              type: "text",
              text: formatResult({
                ok: revoked,
                action: "revoke",
                tokenId: revokeTokenId,
                remainingPairedHosts: listPairedHosts().length
              })
            }
          ]
        };
      }
      const challenge = createPairingChallenge({
        engine,
        ttlMs: ttlSeconds * 1000
      });
      return {
        content: [
          {
            type: "text",
            text: formatResult({
              ok: true,
              pairingId: challenge.pairingId,
              code: challenge.code,
              engine: challenge.engine,
              expiresAt: new Date(challenge.expiresAt).toISOString(),
              ttlSeconds,
              maxAttempts: challenge.maxAttempts,
              instructions:
                `Enter code '${challenge.code}' inside the AE Bridge ${challenge.engine} panel within ${ttlSeconds}s. ` +
                "If the CEP panel is connected, the code is also shown in its pairing banner."
            })
          }
        ]
      };
    }
  );

  // 11. ae_list_hosts
  server.tool(
    "ae_list_hosts",
    "List all concurrently connected After Effects host panels (CEP and UXP), their Protocol v2 capabilities, supported methods, latency, busy telemetry, active routing policy (AE_BRIDGE_HOST_PREFERENCE), and paired session tokens.",
    {},
    async () => {
      const status = getBridgeStatus();
      const activePairing = getActivePairingChallenge();
      return {
        content: [
          {
            type: "text",
            text: formatResult({
              hostPreference: resolveHostPreference(),
              activeHost: status.activeHost,
              connectedHosts: listConnectedHosts(),
              pairedHosts: listPairedHosts(),
              activePairing: activePairing
                ? {
                    pairingId: activePairing.pairingId,
                    engine: activePairing.engine,
                    expiresAt: new Date(activePairing.expiresAt).toISOString(),
                    attemptsRemaining: Math.max(0, activePairing.maxAttempts - activePairing.attempts)
                  }
                : null
            })
          }
        ]
      };
    }
  );

  // 12. ae_host_selftest
  server.tool(
    "ae_host_selftest",
    "Run a safe, zero-render conformance self-test suite (L0-L2 read/inspect checks and optional scratch comp round-trip) across one or both connected hosts (CEP and UXP) and diff their results for parity.",
    {
      targetHost: z
        .enum(["auto", "uxp", "cep", "both"])
        .optional()
        .default("auto")
        .describe("Host target to probe ('auto', 'uxp', 'cep', or 'both' to run parity diff across CEP & UXP)"),
      mutateScratchComp: z
        .boolean()
        .optional()
        .default(false)
        .describe("When true, also creates and deletes a temporary scratch comp to test L2 mutation parity (still zero renders)")
    },
    async ({ targetHost, mutateScratchComp }) => {
      const safeReadChecks: Array<{ id: string; level: string; method: string; params: Record<string, unknown> }> = [
        { id: "l0_ping", level: "L0", method: "ping", params: {} },
        { id: "l0_project_info", level: "L0", method: "getProjectInfo", params: {} },
        { id: "l1_list_comps", level: "L1", method: "ae_list_comps", params: {} },
        { id: "l1_list_fonts", level: "L1", method: "ae_list_fonts", params: {} }
      ];

      const connected = listConnectedHosts();
      const targets: HostPreference[] =
        targetHost === "both"
          ? connected.length > 0
            ? (connected.map((h) => h.engine.toLowerCase()) as HostPreference[])
            : ["auto"]
          : [targetHost as HostPreference];

      const hostReports: Record<
        string,
        {
          passed: number;
          failed: number;
          highestParityLevel: string;
          checks: Array<{ id: string; level: string; method: string; ok: boolean; latencyMs: number; error?: string; summary?: unknown }>;
        }
      > = {};

      for (const hostTarget of targets) {
        const checksOut: Array<{ id: string; level: string; method: string; ok: boolean; latencyMs: number; error?: string; summary?: unknown }> = [];
        let passed = 0;
        let failed = 0;
        let l0Ok = true;
        let l1Ok = true;
        let l2Ok = false;

        for (const chk of safeReadChecks) {
          const t0 = Date.now();
          try {
            const res = await callAE(chk.method, chk.params, { timeoutMs: 8000, preferredHost: hostTarget });
            passed++;
            checksOut.push({
              id: chk.id,
              level: chk.level,
              method: chk.method,
              ok: true,
              latencyMs: Date.now() - t0,
              summary: res && typeof res === "object" ? Object.keys(res as Record<string, unknown>).slice(0, 6) : typeof res
            });
          } catch (err) {
            failed++;
            if (chk.level === "L0") l0Ok = false;
            if (chk.level === "L1") l1Ok = false;
            checksOut.push({
              id: chk.id,
              level: chk.level,
              method: chk.method,
              ok: false,
              latencyMs: Date.now() - t0,
              error: (err as Error).message
            });
          }
        }

        if (mutateScratchComp) {
          const scratchName = `__AE_BRIDGE_SELFTEST_${hostTarget.toUpperCase()}_${Date.now()}`;
          const t0 = Date.now();
          try {
            const created = await callAE(
              "ae_create_comp",
              { name: scratchName, width: 1280, height: 720, duration: 2, frameRate: 24 },
              { timeoutMs: 10000, preferredHost: hostTarget }
            );
            await callAE("ae_delete_item", { name: scratchName }, { timeoutMs: 10000, preferredHost: hostTarget }).catch(() => {});
            passed++;
            l2Ok = true;
            checksOut.push({
              id: "l2_scratch_comp_roundtrip",
              level: "L2",
              method: "ae_create_comp",
              ok: true,
              latencyMs: Date.now() - t0,
              summary: created ? "created+cleaned" : "ok"
            });
          } catch (err) {
            failed++;
            checksOut.push({
              id: "l2_scratch_comp_roundtrip",
              level: "L2",
              method: "ae_create_comp",
              ok: false,
              latencyMs: Date.now() - t0,
              error: (err as Error).message
            });
          }
        }

        const highestParityLevel = l2Ok ? "L2" : l0Ok && l1Ok ? "L1" : l0Ok ? "L0" : "NONE";
        hostReports[hostTarget] = { passed, failed, highestParityLevel, checks: checksOut };
      }

      // Build cross-host parity diff when both cep & uxp were tested
      const parityDiffs: Array<{ checkId: string; cepOk: boolean; uxpOk: boolean; note: string }> = [];
      if (hostReports.cep && hostReports.uxp) {
        for (const c of hostReports.cep.checks) {
          const u = hostReports.uxp.checks.find((x) => x.id === c.id);
          if (u && c.ok !== u.ok) {
            parityDiffs.push({
              checkId: c.id,
              cepOk: c.ok,
              uxpOk: u.ok,
              note: u.ok ? "UXP passed while CEP failed" : `UXP missing/failed (${u.error || "unsupported"})`
            });
          }
        }
      }

      const anyPassed = Object.values(hostReports).some((r) => r.passed > 0);
      return {
        content: [
          {
            type: "text",
            text: formatResult({
              ok: anyPassed,
              zeroRendersExecuted: true,
              hostPreference: resolveHostPreference(),
              testedHosts: targets,
              reports: hostReports,
              parityDiffs
            })
          }
        ],
        isError: !anyPassed
      };
    }
  );
}
