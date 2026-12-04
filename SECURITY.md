# Security Policy

AE Bridge interacts with native software through local process communication. This document describes the security model, configuration safeguards, and vulnerability reporting procedures.

---

## Security Model

### 1. Loopback Binding (`127.0.0.1`)
The WebSocket communication channel between the Node.js MCP server and the Adobe CEP panel binds strictly to `127.0.0.1`. It never listens on external network interfaces (`0.0.0.0`) or accepts remote traffic.

### 2. Token-Based Handshake Authentication
On initial startup, AE Bridge generates a cryptographically secure 32-byte hexadecimal authorization token saved to `$AE_BRIDGE_HOME/token` (default: `~/.ae-bridge/token`) with restricted file permissions (`0600` on POSIX systems).
- Any incoming WebSocket connection must transmit `{ type: "auth", token: "<token>" }` as its first message within 3.0 seconds.
- Token validation is executed using constant-time comparison (`crypto.timingSafeEqual`) to prevent timing side-channel attacks.
- Note on Windows environments: NTFS does not emulate POSIX `0600` octal file modes; token protection relies on the Windows user profile directory ACLs.
- Connections that fail or time out are rejected and closed immediately.

### 3. Origin Header Validation, Loopback CORS & Payload Restrictions
- WebSocket upgrade requests carrying browser origins (`http://` or `https://`) are rejected with HTTP 4003 to protect against Cross-Site WebSocket Hijacking (CSWSH).
- The optional Hub HTTP REST bridge (`127.0.0.1`) enforces strict loopback-only CORS (`isAllowedHttpOrigin`: allows CEP `null`/`file://` and `http://127.0.0.1` / `http://localhost` origins; rejects external cross-origin requests with HTTP 403).
- Incoming WebSocket payloads are capped at 100 MB (`maxPayload: 104857600`) to prevent denial-of-service via memory exhaustion.

### 4. Zero-Eval ExtendScript JSON Parsing & Escaped CEP Dispatch (v2.0.0)
- `cep-panel/jsx/json.jsx` implements a strict zero-`eval` RFC 8259 recursive-descent JSON parser in pure ES3 ExtendScript with explicit prototype-pollution guards (`__proto__`, `constructor`, `prototype`), eliminating `eval()` code-injection vectors when decoding payloads inside After Effects.
- `cep-panel/main.js` strictly validates every incoming RPC method name against `/^[A-Za-z0-9_]+$/` and serializes arguments through `JSON.stringify` before calling `csInterface.evalScript(...)`.

### 5. Disabling Raw ExtendScript Execution
By default, the `ae_execute_extendscript` tool is available as a fallback for advanced ExtendScript operations. In sensitive environments, raw code evaluation can be disabled completely by setting the environment variable:

```bash
export AE_BRIDGE_ALLOW_RAW_SCRIPTS="false"
```

When set to `"false"`, raw script execution is blocked uniformly across **all** entry points: `ae_execute_extendscript`, nested `ae_batch` calls (`executeScript` / `ae_execute_extendscript`), and the Hub HTTP bridge `POST /call` endpoint (HTTP 403). AI agents can only interact with After Effects through predefined, sandboxed `ae_*` tool calls.

### 6. Filesystem Path Containment (`AE_BRIDGE_ALLOWED_DIRS`)
File-importing, file-exporting, audio DSP, HDRI, preset discovery, MOGRT, CSV, and render tools support optional directory sandboxing via `AE_BRIDGE_ALLOWED_DIRS` (colon-separated on POSIX, semicolon-separated on Windows). When configured:
- All target file paths are resolved with symlink traversal protection (`validateAllowedPath` in `server/src/utils/toolSafety.ts`).
- Attempts to read from or write outside the configured directories are rejected before reaching After Effects.

### 7. Official MCP ToolAnnotations & Destructive Confirmation Guards
- Every registered MCP tool automatically emits official MCP `ToolAnnotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) derived from the central registry (`server/src/tools/toolsets.ts`) so MCP hosts can apply least-privilege approval prompts.
- Destructive tools (such as project reduction, cleanup, batch deletion, and queue clearing) enforce an explicit `confirm: true` guard (`requireDestructiveConfirm`).

---

## Reporting a Vulnerability

If you discover a security vulnerability in AE Bridge:
1. Please do **NOT** open a public issue.
2. Email security details privately to the maintainers or report via GitHub Security Advisories.
3. Provide a clear description of the issue, affected versions, and steps to reproduce.
4. We will review and release a patch promptly.
