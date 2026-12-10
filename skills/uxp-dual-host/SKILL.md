---
name: uxp-dual-host
description: Pair, inspect, route, and parity-test Adobe After Effects CEP and UXP Control Room panels running side by side on ae-bridge using 6-digit pairing, multi-client host routing, shared render approvals, and zero-render conformance checks.
---

# UXP Dual-Host Operations (`ae-bridge` v2.6+)

Use this skill when connecting an Adobe UXP Control Room panel (`uxp-plugin/`) alongside or in place of the CEP panel (`cep-panel/`), managing host routing policies, or verifying host parity.

## Workflow

1. **Inspect Connected Hosts (`ae_list_hosts`):**
   - Call `ae_list_hosts` to see connected engines (`CEP`, `UXP`), Protocol v2 capabilities, supported methods count, latency, `AE_BRIDGE_HOST_PREFERENCE`, and previously paired tokens.
2. **Pair a UXP Panel (`ae_pair_host`):**
   - UXP panels run sandboxed without reading `~/.ae-bridge/token`.
   - Call `ae_pair_host({ engine: "UXP", ttlSeconds: 120 })` to generate a single-use 6-digit pairing code (2-minute TTL, 3-attempt lockout, timing-safe check).
   - If the CEP panel is connected, the server also displays the 6-digit code in the CEP panel's pairing banner.
   - Enter the code in the UXP Control Room panel (`Pair` button) to exchange it for a revocable per-host session token (`uxp_tok_...`).
   - To revoke an old paired session, call `ae_pair_host({ revokeTokenId: "<tokenId>" })`.
3. **Host Routing (`AE_BRIDGE_HOST_PREFERENCE`):**
   - `auto` (default): Routes to UXP whenever UXP is connected and advertises support for the method; seamlessly falls back to CEP otherwise.
   - `uxp`: Forces UXP routing; returns `UNSUPPORTED_ON_HOST` if UXP does not support the requested method.
   - `cep`: Forces CEP routing (full ExtendScript coverage).
4. **Shared Consent Across Panels:**
   - Render approvals (`render_approval_event`) and preview budgets (`preview_budget_event`) broadcast to **all** connected panels simultaneously.
   - Clicking **Approve** or **Deny** in *either* CEP or UXP resolves the shared server-side consent decision immediately.
5. **Run Zero-Render Conformance Self-Test (`ae_host_selftest`):**
   - Call `ae_host_selftest({ targetHost: "both", mutateScratchComp: false })` to compare L0–L1 read parity between CEP and UXP without triggering any renders or frame captures.
   - Pass `mutateScratchComp: true` only when testing L2 create/delete parity on an open project.
6. **Stage UXP Bundle for UDT:**
   - Run `npx ae-bridge install --host uxp` (or `--host all`) to validate `uxp-plugin/manifest.json`, verify `protocolClient.js` mirror sync, and stage the UXP bundle for Adobe UXP Developer Tools (**Add Plugin → Load / Watch**).

## Guardrails

- Never weaken `uxp-plugin/manifest.json` network permissions beyond loopback (`127.0.0.1` / `localhost`).
- Keep `shared/protocolClient.js`, `cep-panel/lib/protocolClient.js`, and `uxp-plugin/src/protocolClient.js` byte-identical.
- Never trigger renders or frame captures during host discovery or `ae_host_selftest`.
