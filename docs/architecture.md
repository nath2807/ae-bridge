# System Architecture

AE Bridge uses a hybrid decoupled architecture that bridges modern asynchronous TypeScript/Node.js environments with Adobe's synchronous ExtendScript engine.

---

## Component Overview

```mermaid
sequenceDiagram
    participant LLM as AI Agent (MCP Client)
    participant Server as MCP Server (Node.js)
    participant WS as WebSocket Bridge (127.0.0.1:8765)
    participant Panel as CEP Panel (Chromium/Node)
    participant JSX as ExtendScript Dispatcher
    participant AE as After Effects Core

    Note over Server,Panel: 1. Startup & Handshake
    Server->>Server: Generate Auth Token (~/.ae-bridge/token)
    WS-->>WS: Bind to 127.0.0.1:8765
    Panel->>Panel: Read Token via Node.js require('fs')
    Panel->>WS: Connect WebSocket
    Panel->>Server: {"type": "auth", "token": "<secret>"}
    Server-->>Panel: {"type": "auth_ok"}

    Note over LLM,AE: 2. Tool Execution Flow
    LLM->>Server: call_tool("ae_create_title_card", params)
    Server->>WS: {"id": "req_1", "method": "ae_create_title_card", "params": {...}}
    WS->>Panel: Forward JSON payload
    Panel->>JSX: aeBridge.dispatch("ae_create_title_card", encodedParams)
    JSX->>AE: app.project.items.addComp(...) / app.beginUndoGroup(...)
    AE-->>JSX: Return result object
    JSX-->>Panel: JSON string response
    Panel->>WS: {"id": "req_1", "ok": true, "result": {...}}
    WS->>Server: Resolve pending Promise
    Server-->>LLM: MCP Tool Result { content: [...] }
```

---

## Communication Protocols

### 1. Model Context Protocol (MCP) over Stdio
The AI client spawns `node server/dist/cli.js` as a subprocess. Standard input and output carry JSON-RPC messages conforming to the open Model Context Protocol specification. All **225 tools** across **12 domain toolsets** (selectable via `AE_BRIDGE_TOOLSETS` or legacy `AE_BRIDGE_PROFILE`), resources, and director prompts are served across this channel.

### 2. Authenticated Local WebSocket (`127.0.0.1:8765`) & Multi-Client Hub (`127.0.0.1:8766`)
Communication between the Node.js MCP server and the After Effects CEP extension is conducted exclusively over a local loopback WebSocket server:
- **Port:** Defaults to `8765` (customizable via `AE_BRIDGE_PORT`).
- **Interface:** Bound strictly to `127.0.0.1` (no remote external listening).
- **Protocol v2 Handshake:** Upon connection, the client must present `{ type: "auth", token: "<token>", protocolVersion: 2, panelVersion, capabilities }` matching the token stored in `$AE_BRIDGE_HOME/token` (default `~/.ae-bridge/token`) within 3.0 seconds using timing-safe comparison. Unauthenticated or browser-origin connections are rejected immediately.
- **Heartbeat & Priority Queue:** Bidirectional ping/pong heartbeats detect dead panels, and a single-thread prioritized queue (`system` > `user` > `batch`) prevents ExtendScript race conditions.
- **Multi-Client Hub & IPC Proxy:** The first server instance acquires `$AE_BRIDGE_HOME/hub.lock` and listens on IPC/HTTP port `8766` (`AE_BRIDGE_IPC_PORT`) so additional MCP clients can share the live After Effects connection concurrently.

### 3. ExtendScript Dispatcher (`cep-panel/jsx/dispatcher.jsx`)
The CEP browser runtime evaluates ExtendScript code through Adobe's `csInterface.evalScript` API. To prevent string escaping bugs, all tool invocations are serialized into URL-encoded JSON parameters and routed through `aeBridge.dispatch(method, encodedParams)`. Atomic multi-call workflows execute via `ae_batch` inside a single undo group.

### 4. Non-Blocking Renders & Headless Blender
Long After Effects renders can be offloaded to background `aerender` subprocesses (`ae_render_job_start` / `mode: "aerender"`), while photoreal 3D shots run via headless Blender 4.2+/5.x subprocesses (`blender/runner.py`) with persistent job state under `$AE_BRIDGE_HOME`.

---

## Memory & Vision Pipeline

For visual self-review, After Effects renders frames directly to a sandboxed temporary directory (`<tmp>/ae-bridge-previews/`). The Node.js server observes file generation, verifies file write completion via byte stability polling, loads the binary image buffer, performs optional compositing and labeling with `sharp`, and encodes the result as standard base64 MCP visual content.
