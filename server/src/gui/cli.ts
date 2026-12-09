/**
 * Local persistent HTTP bridge + CLI client for Win32GuiDriver.
 *
 * Allows running the exact same Win32GuiDriver that powers the `gui` MCP toolset
 * with a warm persistent Win32 worker across multiple shell invocations (zero cold-start
 * penalty per Observe -> Act -> Verify turn).
 *
 * Usage:
 *   tsx src/gui/cli.ts daemon [--port 8779]
 *   tsx src/gui/cli.ts call <focus|status|capture|mouse|keyboard|reset_failsafe|shutdown> '<json>' [--port 8779]
 */

import http from "http";
import { Win32GuiDriver } from "./win32Driver.js";

const DEFAULT_PORT = 8779;

function parsePort(args: string[]): number {
  const idx = args.indexOf("--port");
  if (idx >= 0 && args[idx + 1]) {
    const n = Number(args[idx + 1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return DEFAULT_PORT;
}

async function runDaemon(port: number): Promise<void> {
  const driver = new Win32GuiDriver();
  const tStart = Date.now();
  await driver.ensureStarted();
  const startupMs = Date.now() - tStart;

  const server = http.createServer(async (req, res) => {
    if (req.method !== "POST") {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "POST only" }));
      return;
    }

    let body = "";
    for await (const chunk of req) {
      body += chunk.toString("utf8");
    }

    try {
      const parsed = body ? JSON.parse(body) : {};
      const cmd = String(parsed.cmd || "");
      const params = parsed.params || {};
      let result: unknown;

      if (cmd === "status") {
        result = await driver.status();
      } else if (cmd === "focus") {
        result = await driver.focusAe();
      } else if (cmd === "capture") {
        const cap = await driver.captureAeWindow(params);
        // Strip base64 from CLI JSON if saved to disk so terminal output stays clean
        if (params.saveToPath) {
          const { imageBase64: _omit, ...rest } = cap;
          result = rest;
        } else {
          result = cap;
        }
      } else if (cmd === "mouse") {
        result = await driver.mouseAction(params);
      } else if (cmd === "keyboard") {
        result = await driver.keyboardAction(params);
      } else if (cmd === "reset_failsafe") {
        result = await driver.resetFailsafe();
      } else if (cmd === "shutdown") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, result: { shutdown: true } }));
        driver.stop();
        server.close(() => process.exit(0));
        return;
      } else {
        throw new Error(`Unknown command: ${cmd}`);
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, result }));
    } catch (err: any) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
    }
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(JSON.stringify({ daemonReady: true, port, startupMs }));
  });

  process.on("SIGINT", () => {
    driver.stop();
    server.close(() => process.exit(0));
  });
}

async function runCall(cmd: string, paramsJson: string | undefined, port: number): Promise<void> {
  const params = paramsJson ? JSON.parse(paramsJson) : {};
  const payload = JSON.stringify({ cmd, params });

  const responseText = await new Promise<string>((resolve, reject) => {
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port,
        method: "POST",
        path: "/",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload)
        }
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => resolve(data));
      }
    );
    req.on("error", reject);
    req.write(payload);
    req.end();
  });

  console.log(responseText);
  const parsed = JSON.parse(responseText);
  if (!parsed.ok) {
    process.exitCode = 1;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mode = args[0];
  const port = parsePort(args);

  if (mode === "daemon") {
    await runDaemon(port);
  } else if (mode === "call") {
    const cmd = args[1];
    const maybeJson = args[2] && !args[2].startsWith("--") ? args[2] : undefined;
    if (!cmd) throw new Error("Missing command for 'call'");
    await runCall(cmd, maybeJson, port);
  } else {
    throw new Error("Usage: cli.ts <daemon|call> ...");
  }
}

main().catch((err) => {
  console.error(err?.message || String(err));
  process.exit(1);
});
