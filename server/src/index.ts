import fs from "fs";
import { fileURLToPath } from "url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { startBridge, stopBridge, setCallDispatcher, getOrCreateAuthToken } from "./bridge.js";
import { killAllBlenderJobs } from "./blender/jobs.js";
import { killAllRenderJobs } from "./render/jobs.js";
import { stopSharedGuiDriver } from "./gui/win32Driver.js";
import { VERSION } from "./utils/paths.js";
import { acquireHubOrProxy, removeLockFile } from "./hub/lock.js";
import { startHubIpcServer, stopHubIpcServer, startProxyClient, stopProxyClient, callHubProxy } from "./hub/ipc.js";
import { startHttpBridge } from "./hub/http.js";

import { TOOL_MODULES } from "./tools/registry.js";
import { getActiveProfile, createProfileFilter, ProfileName } from "./tools/profiles.js";
import {
  resolveToolSurface,
  createToolSurfaceFilter,
  isToolAllowedInSurface,
  listToolsetsInfo,
  TOOLSET_NAMES,
  TOOLSET_DEFINITIONS,
  DEFAULT_TOOLSETS,
  type ToolsetName
} from "./tools/toolsets.js";
import { cleanOldPreviews } from "./tools/preview.js";
import { registerPrompts } from "./prompts.js";

export { stopBridge } from "./bridge.js";
export { getActiveProfile, createProfileFilter, isToolAllowedInProfile } from "./tools/profiles.js";
export { TOOL_MODULES, getToolCatalog } from "./tools/registry.js";
export {
  resolveToolSurface,
  createToolSurfaceFilter,
  isToolAllowedInSurface,
  listToolsetsInfo,
  TOOLSET_NAMES,
  TOOLSET_DEFINITIONS,
  DEFAULT_TOOLSETS,
  type ToolsetName
};

export interface ServerRunOptions {
    httpPort?: number;
    skipHubLock?: boolean;
    profile?: ProfileName;
    toolsets?: string | ToolsetName[];
}

export async function runServer(options?: ServerRunOptions): Promise<void> {
    console.error(`[ae-bridge] Starting server v${VERSION}...`);

    await cleanOldPreviews();

    const server = new McpServer({
        name: "ae-bridge",
        version: VERSION
    });

    const port = Number(process.env.AE_BRIDGE_PORT || 8765);
    const ipcPort = Number(process.env.AE_BRIDGE_IPC_PORT || port + 1);

    if (options?.skipHubLock) {
        await startBridge(port);
    } else {
        const { isHub, hubInfo } = await acquireHubOrProxy(port, ipcPort);
        if (isHub) {
            await startBridge(port);
            try {
                await startHubIpcServer(ipcPort);
            } catch (ipcErr) {
                console.error("[ae-bridge] Warning: Could not start Hub IPC server:", ipcErr);
            }

            const envHttpPort = process.env.AE_BRIDGE_HTTP_PORT
                ? Number(process.env.AE_BRIDGE_HTTP_PORT)
                : undefined;
            const resolvedHttpPort = options?.httpPort ?? (Number.isFinite(envHttpPort) && (envHttpPort as number) > 0 ? envHttpPort : undefined);
            if (resolvedHttpPort) {
                const token = getOrCreateAuthToken();
                await startHttpBridge(resolvedHttpPort, token);
            }
        } else {
            const token = getOrCreateAuthToken();
            await startProxyClient(hubInfo.ipcPort, token);
            setCallDispatcher(callHubProxy);
            console.error(`[ae-bridge] Operating as Proxy client (connected to Hub PID ${hubInfo.pid} on IPC port ${hubInfo.ipcPort})`);
        }
    }

    const surface = resolveToolSurface(process.env, {
        profile: options?.profile,
        toolsets: options?.toolsets
    });
    if (surface.mode === "profile") {
        console.error(`[ae-bridge] Active legacy tool profile: '${surface.activeProfile}' (source: ${surface.source})`);
    } else {
        console.error(
            `[ae-bridge] Active toolsets (${surface.source}): ${surface.enabledToolsets.join(", ")}`
        );
    }
    const filteredServer = createToolSurfaceFilter(server, surface);

    for (const mod of TOOL_MODULES) {
        mod.register(filteredServer);
    }
    registerPrompts(server);

    const transport = new StdioServerTransport();
    await server.connect(transport);

    console.error("[ae-bridge] Server ready and connected via stdio transport.");
}

// Graceful shutdown handling
let shuttingDown = false;
async function handleShutdown(signal: string): Promise<void> {
    if (shuttingDown) return;
    shuttingDown = true;
    console.error(`[ae-bridge] Received ${signal}, shutting down gracefully...`);
    try {
        killAllBlenderJobs();
        killAllRenderJobs();
        stopSharedGuiDriver();
        setCallDispatcher(null);
        stopProxyClient();
        await stopHubIpcServer();
        removeLockFile();
        await stopBridge();
    } catch (err) {
        console.error("[ae-bridge] Error during shutdown:", err);
    }
    process.exit(0);
}

process.on("SIGINT", () => handleShutdown("SIGINT"));
process.on("SIGTERM", () => handleShutdown("SIGTERM"));
if (process.stdin.isTTY === false) {
    process.stdin.on("close", () => handleShutdown("stdin close"));
}

// Auto-run if executed directly as entrypoint (safely handling spaces in paths)
if (process.argv[1]) {
    try {
        const entryFile = fs.realpathSync(process.argv[1]);
        const currentFile = fs.realpathSync(fileURLToPath(import.meta.url));
        if (entryFile === currentFile) {
            runServer().catch((err) => {
                console.error("[ae-bridge] Fatal startup error:", err);
                process.exit(1);
            });
        }
    } catch {}
}
