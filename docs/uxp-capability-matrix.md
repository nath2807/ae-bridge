# AE Bridge — UXP Capability Matrix & Dual-Host Architecture (v2.6.0)

`ae-bridge` supports **dual-host side-by-side operation**: the existing **CEP Control Room** (`cep-panel/`, AE 2024–27.x) and the modern **UXP Control Room** (`uxp-plugin/`, AE Beta 27.1+ / Q2 2027 GA) connect simultaneously to the exact same `server/` over Protocol v2 WebSockets.

## 1. Host Routing Policy (`AE_BRIDGE_HOST_PREFERENCE`)

| Value | Behavior |
|---|---|
| `auto` *(default)* | Prefers **UXP** whenever a UXP host is connected and its `supportedMethods[]` declares support for the method; seamlessly falls back to **CEP** for methods not yet implemented natively in UXP. |
| `uxp` | Strictly routes calls to **UXP**; returns structured `UNSUPPORTED_ON_HOST` with hint if UXP is absent or lacks the method. |
| `cep` | Strictly routes calls to **CEP** (full ExtendScript parity). |

Human render approvals (`render_approval_event`) and preview budgets (`preview_budget_event`) broadcast to **both** connected panels simultaneously. Approving or denying in *either* CEP or UXP resolves the shared server-side consent store immediately.

---

## 2. Handler Parity Ladder (L0–L5)

| Level | Scope | UXP Runtime Strategy | Parity Status | Exit Check |
|---|---|---|---|---|
| **L0** | `ping`, `getProjectInfo`, bridge telemetry, 6-digit pairing, Approvals UI, Preview Budget chip | Native UXP JS + `Protocol v2` (`shared/protocolClient.js`) | **Ready** | `ae_list_hosts` shows both CEP & UXP connected; approval click from UXP resolves shared consent |
| **L1** | Read-only inspection: `ae_list_comps`, `ae_get_comp`, `ae_list_layers`, `ae_list_fonts`, `ae_audit_comp` snapshot | Native `require("aftereffects").app.project` traversal | **Ready (API-gated on AE 27.1+)** | `ae_host_selftest({ targetHost: "both" })` reports zero L0/L1 parity diffs |
| **L2** | Create/update: comps, solids, text, shapes, transforms, keyframes, markers | `executeAsModal` transaction wrapper | **Scaffolded** | Scratch comp round-trip passes in `ae_host_selftest({ mutateScratchComp: true })` |
| **L3** | Effects, expressions, track mattes, text animators, Design Engine builds (`ae_design_title`) | Native UXP DOM or ExtendScript bridge (`evalExtendScript`) | **Auto-fallback to CEP** | `ae_design_title` produces identical layer graph on both hosts |
| **L4** | Consent-gated preview captures (`ae_preview_frame`, `ae_contact_sheet`), Render Queue handoff | Native UXP export or CEP handoff | **Auto-fallback to CEP** | Captured frame luminance/contrast metrics match CEP within ± 2 |
| **L5** | Full 289+ tool catalog | ExtendScript bridge when exposed by AE UXP, else incremental native UXP | **Auto-fallback to CEP** | Full matrix green |

---

## 3. Discovery Spike Checklist (AE Beta 27.1+ & UDT)

When After Effects Beta 27.1+ is installed alongside Adobe UXP Developer Tools (UDT):

1. Stage the plugin via `npx ae-bridge install --host uxp` (or load `uxp-plugin/manifest.json` directly in UDT).
2. Click **Probe API** in the UXP Control Room Live tab to verify:
   - `require("aftereffects")` object surface (`app`, `project`, `items`, `compositions`, `layers`, `properties`, `keyframes`, `effects`, `textDocuments`, `renderQueue`, `markers`, `undoGroup`).
   - Presence of `executeAsModal` transaction wrapper for state mutations.
   - Whether `evalExtendScript` (or equivalent JSX bridge) is exposed — if present, `uxp-plugin/src/main.js` automatically advertises `supportedMethods: ["*"]` (L5 JSX Bridge).
3. Run `ae_pair_host` in your AI client and enter the 6-digit code in the UXP panel (2-minute TTL, 3-attempt lockout, timing-safe validation).
4. Run `ae_host_selftest({ targetHost: "both" })` to confirm zero-render L0–L2 parity alongside CEP.

---

## 4. Security & Permissions Model

- **Manifest version:** `5` (`uxp-plugin/manifest.json`).
- **Loopback-only network:** Restricted strictly to `ws://127.0.0.1:8765`, `http://127.0.0.1:8767`, `ws://localhost:8765`, `http://localhost:8767`.
- **Sandboxed authentication:** UXP defaults to `localFileSystem: "request"` and never requires full disk access to read `~/.ae-bridge/token`. Instead, it authenticates using a **6-digit pairing challenge** (`ae_pair_host` -> `pair_request` / `POST /pair`) that issues a revocable per-host session token (`uxp_tok_...`) stored in UXP panel storage.
- **Zero `.innerHTML`:** `shared/protocolClient.js`, `cep-panel/main.js`, and `uxp-plugin/src/main.js` use strictly safe DOM APIs (`createElement` + `textContent`) and enforce `/^[A-Za-z0-9_]+$/` method validation.

---

## 5. CEP → UXP Migration Timeline (2026–2028)

| Window | Default Host | Status |
|---|---|---|
| **2026 (Now — v2.6 / v3.0)** | **CEP default**, UXP preview | Both connect side by side; `auto` uses UXP for supported methods and CEP for everything else. |
| **Q2 2027** | **UXP GA**, `auto` prefers UXP | Adobe ships UXP generally available for After Effects; native handlers expand L2→L5. |
| **2028** | **UXP primary** | CEP enters maintenance-only mode. |
| **December 2028** | **UXP required** | Adobe disables CEP panels by default. |
