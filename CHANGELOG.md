# Changelog

All notable changes to the AE Bridge project are documented in this file.

---

## [3.0.0] - 2026-12-10

### Added
- **Director Mode & Persistent Project Memory (`server/src/director/{projectMemory,directMode}.ts`):**
  - Added `ae_direct` and `ae_get_project_memory` orchestrating brief-to-deliverable planning across multiple aspect ratios (`16:9`, `9:16`, `1:1`, `4:5`), Track A cinema opener compilation + zero-render DOM rubric scoring, zero-render Edit QA, optional chunked AE assembly, and strict Tier A render consent enforcement.
  - Persists `~/.ae-bridge/projects/<projectId>/project.json` (brief, assets, deliverables, plan IDs by aspect, scores, revision history) enabling conversational follow-ups (`deltaDurationSec`, `openerTemplate`, `style`).
- **v3.0 Defaults, Toolchain Diagnostics & Documentation:**
  - Enabled `design` and `edit` in `DEFAULT_TOOLSETS` and added v3 entry tools to `STANDARD_TOOLS`.
  - Upgraded `ae-bridge doctor` to audit FFmpeg/ffprobe binaries, `whisper.cpp` + models, `~/.ae-bridge/media-index/` cache size, UXP plugin scaffold status, and active Render/Analysis consent & host routing policies.
  - Added `docs/design-rules.md`, `docs/edit-styles.md`, and updated `skills/ae-bridge`, `skills/render-deliverables`, and `README.md`.
- Reached **291 MCP tools** across **15 canonical domain toolsets**.

---

## [2.6.0] - 2026-12-10

### Added
- **UXP Dual-Host Scaffold, Shared Protocol v2 Client, 6-Digit Pairing & Multi-Client Host Router (Track C):**
  - Extracted transport-independent `shared/protocolClient.js` mirrored byte-identically to `cep-panel/lib/protocolClient.js` and `uxp-plugin/src/protocolClient.js`.
  - Added `uxp-plugin/` (`manifestVersion: 5`, loopback-only network permissions, Spectrum dark 4-tab Control Room, 6-digit Pair UI, runtime `require("aftereffects")` L0–L5 capability probe, `executeAsModal` wrapper, zero `.innerHTML`).
  - Added 6-digit secure pairing (`server/src/safety/pairing.ts`: 2-minute TTL, 3-attempt lockout, timing-safe comparison, replay protection, revocable per-host session tokens, WebSocket `pair_request` + HTTP `POST /pair`, CEP pairing banner).
  - Upgraded `server/src/bridge.ts` with `HostRouter` (`server/src/hub/router.ts`) maintaining concurrent CEP + UXP sessions, routing via `AE_BRIDGE_HOST_PREFERENCE=auto|uxp|cep`, returning structured `UNSUPPORTED_ON_HOST` hints, and synchronizing render approvals & preview budgets across both panels.
  - Added `ae_pair_host`, `ae_list_hosts`, `ae_host_selftest`, CLI `install --host cep|uxp|all`, `docs/uxp-capability-matrix.md`, and `skills/uxp-dual-host/SKILL.md`.

---

## [2.5.0] - 2026-12-10

### Added
- **Auto-Editing Pipeline, Media Intelligence & Pure-TS NLE Interchange (Track B — 23 new tools):**
  - Built safe FFmpeg/ffprobe media workers (`server/src/media/ffmpeg.ts`: `shell: false`, WinGet auto-detection, concurrency cap 2, cancellation, Jobs tab visibility) and content-addressed `~/.ae-bridge/media-index/` 5 GB LRU cache (`cache.ts`).
  - Added local visual/audio intelligence: `probe.ts`, `phash.ts` (64-bit dHash), `saliency.ts` (spectral-residual + spring smoother), `visual.ts` (scene/black/freeze detection, sharpness, Lab color, 24-shot contact sheets), `whisper.ts` (`whisper.cpp` CLI + SRT/VTT/JSON fallback), `speech.ts` (fillers/false-starts/pauses with 2-frame handles), `music.ts` (Ellis DP beat/downbeat/section tracker with sample-onset peak alignment), and `loudness.ts` (ITU-R BS.1770-4 LUFS/LRA/true-peak).
  - Added versioned `CutPlan` schema, `planOps.ts` (trim/slip/slide/ripple/swap/lock + diff), `musicFit.ts` (downbeat-aligned cutdown/extend), 6 deterministic strategies (`talkingHead`, `musicMontage`, `trailer`, `socialShort`, `interviewDoc`, `highlightReel`), 12-rule zero-render Edit QA (`edit_plan_validate`, `ae_edit_audit`), pure-ES3 chunked assembly (`cep-panel/jsx/tools/assembly.jsx`), polish tools (`ae_edit_color_continuity`, `ae_edit_audio_mix`, `ae_edit_captions`, `ae_edit_reframe`), and pure-TS interchange exporters (`otio`, `xmeml`, `fcpxml`, `edl`, `srt`/`vtt`).
  - Added mirrored workflow skills `skills/auto-edit/SKILL.md` and `skills/edit-qa/SKILL.md`.

---

## [2.3.0] - 2026-12-10

### Added
- **Cinema Design & Art-Direction Engine (Track A — 12 new tools + 20 curated templates):**
  - Added 3-tier Consent Governance extensions (`PreviewBudget` scoped frame budgets, `AnalysisConsentMode`, Control Room `#budget-bar` chip & tailored approval buttons).
  - Implemented `server/src/design/{rules,titleSpec,templateEngine,typesetter,choreography,pixelMetrics,rubric,fixCatalog}.ts`, 20 parametric templates in `server/templates/titles/*.json`, pure-ES3 `cep-panel/jsx/tools/design.jsx`, and `server/src/tools/design.ts`.
  - Added mirrored workflow skills `skills/cinema-titles/SKILL.md` and `skills/art-director-review/SKILL.md`.

---

## [2.2.0] - 2026-12-10

### Added
- **Consent-Gated Rendering, Accurate Color-Managed Capture & Trustworthy QA:**
  - Enforced centralized `renderConsent.ts` across AE/Blender renders, previews, raw scripts, `ae_batch`, and HTTP `/call` with CEP panel Approve/Deny UI (`apr_*` tokens + `render_consent.log`).
  - Fixed 8/16/32-bpc linear-to-sRGB display conversion in preview metrics, removed silent Render Queue fallbacks, added verify-after-write DOM readbacks, zero-render `ae_audit_comp`, and busy-state heartbeats (`AE_BUSY` fail-fast).

---

## [2.1.0] - 2026-12-05

### Added
- **Complete Shape Operators & Shape Gradients (`shapes`):**
  - Expanded `ae_add_shape_operator` with 4 remaining native AE vector operators: `zigZag` (`ADBE Vector Filter - Zigzag`), `puckerBloat` (`ADBE Vector Filter - PB`), `twist` (`ADBE Vector Filter - Twist`), and `wiggleTransform` (`ADBE Vector Filter - Wiggler`) alongside existing `trim`, `repeater`, `merge`, `wiggle`, `offset`, and `roundCorners`.
  - Added `ae_add_shape_gradient` supporting linear and radial `ADBE Vector Graphic - G-Fill` and `ADBE Vector Graphic - G-Stroke`.
- **1-Node Camera, Layer Auto-Orient, Per-Character 3D Text & Loop Expressions:**
  - Added `cameraType: "twoNode" | "oneNode"` to `ae_add_camera`.
  - Added `autoOrient: "off" | "alongPath" | "towardsCamera"` to `ae_update_layer`.
  - Added `perCharacter3D` (`layer.threeDPerChar`) to `ae_add_text`, `ae_update_text`, and `ae_get_text_document`.
  - Added `ae_loop_property` generating verified `loopOut()` / `loopIn()` (`cycle`, `pingpong`, `offset`, `continue`) expressions.
- **Layered PSD/AI Import & 2.5D Photo Parallax Builder:**
  - Upgraded `ae_import_files` with `importAs: "footage" | "comp" | "compCroppedLayers"` and added dedicated `ae_import_layered` for importing multi-layer Photoshop (`.psd`) and Illustrator (`.ai`) files directly as editable compositions.
  - Added `ae_create_parallax_scene`: distributes layered 2D cutouts across Z-space with exact optical camera-frustum scale compensation so initial framing stays pixel-identical, plus animated parallax camera moves (`pushIn`, `pullOut`, `panRight`, `panLeft`, `orbit`, `craneUp`, `subtleFloat`) and optional Depth of Field.
- **VFX Chroma-Keying, Light Wrap, Shot-to-Shot Color Matching & Audio FX:**
  - Added `ae_key_screen`: multi-stage chroma-keying rig (`Keylight 1.2` with `Linear Color Key` / `Color Key` fallback, `Advanced Spill Suppressor`, and optional `Simple Choker`).
  - Added `ae_add_light_wrap`: native per-layer VFX light wrap compositing background illumination around keyed foreground silhouette edges using `Screen` blend, `Gaussian Blur`, and `Set Matte` (zero third-party plugins).
  - Added `ae_match_color`: optical shot-to-shot color matcher using `sharp` RGB/luminance/chroma statistics to apply calibrated `ADBE Lumetri` exposure, contrast, temperature, tint, and saturation offsets (supports `dryRun`).
  - Added `ae_add_audio_effect`: wrapper for native AE audio effects (`parametricEq`, `reverb`, `highLowPass`, `delay`, `bassTreble`, `flangeChorus`, `stereoMixer`, `tone`) with curated presets (`voiceBroadcast`, `cinematicRoom`, `underwaterMuffle`, `telephoneRadio`, `subBoost`, `wideEcho`).
- **Native Zero-Dependency Lottie JSON Exporter (`ae_export_lottie`):**
  - Enhanced `ae_export_scene_graph` with optional `includeKeyframes` and `includeShapes` serialization.
  - Built pure-TypeScript Lottie v5.9.6 compiler (`server/src/lottie/exporter.ts`) exporting shapes (rect, ellipse, polystar, custom Bezier paths, fills, strokes, animated trim paths), text, solids, nulls, parenting, and eased transform keyframes directly to `.json` without requiring Bodymovin or external plugins—reporting transparent compatibility warnings for AE-only 3D/raster constructs.
- Reached **245 MCP tools** across 12 canonical domain toolsets.

---

## [2.0.0] - 2026-12-04

### Added
- **Phase A — Zero-Eval Security Hardening, MCP ToolAnnotations & CLI Uninstall:**
  - Replaced `eval()` in `cep-panel/jsx/json.jsx` with a strict zero-`eval` RFC 8259 recursive-descent ES3 JSON parser with prototype-pollution protection.
  - Hardened `cep-panel/main.js` with strict `/^[A-Za-z0-9_]+$/` method validation, `JSON.stringify` argument escaping, and full `dispatcher.jsx` hot-reload when `ae_reload_tools` executes.
  - Closed raw-script execution bypasses in `ae_batch` and Hub HTTP `POST /call` when `AE_BRIDGE_ALLOW_RAW_SCRIPTS=false`.
  - Replaced wildcard CORS on the Hub HTTP bridge (`server/src/hub/http.ts`) with strict loopback/CEP origin enforcement and added `GET /jobs` + `POST /jobs/cancel` endpoints for live job telemetry.
  - Automatically injected official MCP `ToolAnnotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) across all 236 tools via `createToolSurfaceFilter`.
  - Added `ae-bridge uninstall` CLI command safely removing canonical and legacy extension links/folders without touching source repos or user data.
- **Phase B — Native Audio PCM/FFT Engine & Procedural Cinema SFX Spotting:**
  - Built zero-dependency RIFF/WAVE PCM decoder (`8/16/24-bit PCM` + `32-bit float`) with feature-detected FFmpeg fallback for MP3/M4A/AAC/MP4, Radix-2 Cooley-Tukey FFT, spectral flux onset detection, IOI BPM estimation, bass-drop detection, and sub-bass/mid/high band energy curves (`server/src/audio/dsp.ts`).
  - Built procedural 48 kHz stereo 16-bit WAV cinema SFX synthesizer (`subDrop`, `whoosh`, `riser`, `hit`, `click`, `shimmer`) with peak-aligned impact timing (`server/src/audio/sfx.ts`).
  - Added `ae_analyze_audio_pcm`, `ae_generate_sfx`, and `ae_spot_sfx` (auto-detecting motion/keyframe/layer impact cues via `ae_detect_comp_impact_cues` and spotting synced WAV layers onto the timeline).
- **Phase C — Video-Native Motion Preview & Auto-Exposure 3D Calibrator:**
  - Added `ae_preview_motion`: captures multi-frame motion bursts, computes frame-to-frame optical motion deltas to flag frozen segments and abrupt pops, returns an inline horizontal JPEG filmstrip via `sharp`, and optionally encodes an FFmpeg micro-MP4 clip with graceful fallback.
  - Added `ae_auto_expose_3d`: closed-loop visual exposure calibrator measuring frame luminance and highlight clipping against target lighting profiles (`darkCinematic`, `balanced`, `brightStudio`) and scaling active 3D scene lights (supports `dryRun`).
- **Phase D — Auto-HDRI Studio Lighting & Hybrid Blender Multi-Pass Pipeline:**
  - Added `ae_setup_hdri_lighting`: one-click Image-Based Lighting (IBL) for After Effects Advanced 3D GPU (`ADBE Calder`) with studio aliases (`studioSoft`, `studioDramatic`, `darkStudio`, `workshop`, `cityGlass`, `goldenSunset`), local `.hdr`/`.exr` support, and atomic Poly Haven CC0 download/caching (`server/src/blender/hdri.ts`).
  - Upgraded Blender compositor multi-pass export (`blender/render.py`, `server/src/blender/spec.ts`) to support `depth`, `mist`, `shadow` (Shadow Catcher 16-bit RGBA PNG), `vector` (32-bit OpenEXR motion vectors), and `cryptomatte` (32-bit OpenEXR object mattes).
  - Upgraded `ae_import_blender_render` (`server/src/tools/blenderAE.ts`, `cep-panel/jsx/tools/blenderImport.jsx`) to auto-discover and organize Shadow (Multiply blend), Motion Vector, and Cryptomatte passes alongside Color, Z-Depth, Camera, and 3D Nulls.
- **Phase E — Curated Studio Preset Vault & Reusable Component Library:**
  - Shipped `presets/catalog.json` with 6 native broadcast-ready studio presets (`glassmorphismCard`, `neonTubeGlow`, `kodak2383Film`, `vhsCrtRetro`, `liquidChromeText`, `editorialCleanPolish`) and 4 parameterized reusable scene-graph components (`hudCallout`, `cinematicTitleLockup`, `animatedStatCounter`, `glassCardOverlay`).
  - Added 5 new tools (`server/src/tools/vault.ts`): `ae_list_presets`, `ae_apply_studio_preset` (prefers matching `.ffx` overrides or applies scaled native AE stacks), `ae_list_components`, `ae_save_component`, and `ae_insert_component` (with `{{TOKEN}}` override substitution).
  - Enhanced `ae_apply_scene_graph` (`cep-panel/jsx/tools/sceneGraph.jsx`) to restore `adjustment` layers, text fill color/font, and effect property stacks.
- **Phase F — Interactive CEP Panel 2.0 Control Room:**
  - Redesigned the Adobe After Effects CEP panel (`cep-panel/index.html`, `cep-panel/main.js`) with a dark Adobe-Spectrum 4-tab Control Room (**Live** searchable activity log + one-click JSX Hot-Reload, **Jobs** live `aerender`/Blender progress bars with Cancel buttons via optional `AE_BRIDGE_HTTP_PORT`, **Checkpoints** create/list/restore manager, and **Controls** Draft/Final quality toggle + Save Project + security runtime status).
  - Reached **236 MCP tools** across 12 canonical domain toolsets with exhaustive automated test coverage across Vitest and Python `bpy` stubs.

### Fixed
- **After Effects Post-Render Crash `(25 :: 8) internal structure inconsistency (seq)`:**
  - Eliminated nested `app.beginUndoGroup()` corruption in `ae_batch` and made `withUndo` re-entrant via an active depth counter (`cep-panel/jsx/dispatcher.jsx`, `cep-panel/jsx/lib/helpers.jsx`).
  - Fixed invalid ES3 `.trim()` call in `cep-panel/jsx/lib/motion.jsx`.
  - Replaced invalid 8-vertex vignette mask shape and deprecated `ADBE Fast Blur` in `cep-panel/jsx/tools/finishing.jsx` with a valid 4-point cubic Bezier oval mask and `ADBE Gaussian Blur 2`.
  - Removed unsafe post-render `rqItem.remove()` mutation in `cep-panel/jsx/tools/render.jsx` that triggered AE internal sequence corruption after `app.project.renderQueue.render()`.
  - Updated 3D renderer selection in `quality.jsx` and `scene3d.jsx` to prefer `ADBE Calder` (Advanced 3D GPU) and default final quality mode to `16bpc`.
  - Fixed `ae_import_3d_asset` `ae_native` mode passing `paths` (instead of `files`) to `ae_import_files`, and upgraded `blender_hdri_fetch` to atomic `fetch` downloads without leaving 0-byte partial files on HTTP errors.

---

## [1.4.0] - 2026-12-04

### Added
- **Phase 0 — Audit, Gap Analysis & Limitations:**
  - Completed full codebase, ExtendScript ES3 safety, and tool surface audit documenting capability gaps, AE scripting API constraints, and non-scriptable boundaries (`docs/GAP_ANALYSIS.md`, `docs/LIMITATIONS.md`).
- **Phase 1 — Domain Toolsets, Safety Helpers & Registry-Generated Docs:**
  - Introduced 12 canonical domain toolsets (`core`, `project`, `layers`, `text`, `shapes`, `effects`, `animation`, `3D`, `render`, `audio`, `qa`, `blender`) selectable via `AE_BRIDGE_TOOLSETS` (with `all` support, case-insensitive normalization, and full backwards compatibility with `AE_BRIDGE_PROFILE`).
  - Added always-enabled `list_toolsets` meta-tool reporting active toolsets, per-toolset descriptions, tool counts, and environment/profile mode.
  - Enforced explicit per-tool metadata (`TOOL_METADATA`: `toolset`, `readOnly`, `access`, `destructive`) across every registered tool in the central registry (`server/src/tools/toolsets.ts`, `server/src/tools/registry.ts`).
  - Added shared safety helpers (`server/src/utils/toolSafety.ts`): symlink-aware `AE_BRIDGE_ALLOWED_DIRS` path containment (`validateAllowedPath`), destructive confirmation guard (`requireDestructiveConfirm`), version mismatch formatter (`formatUnsupportedVersionError`), and standardized undo group naming (`undoGroupName`).
  - Upgraded `docs/tools.md` generation (`npm --prefix server run docs:tools`) to emit complete toolset groupings, read-only/mutating/destructive classifications, and parameter tables directly from the registry.
- **Phase 2 — Domain Capability Expansion (Multi-PR Upgrade Track):**
  - Expanded After Effects domain coverage across **Project & Media**, **Layers & Compositing**, **Shapes & Masks**, **Text & Typography**, **Animation & Keyframes**, **Effects & Color**, **3D, Cameras & Lighting**, **Audio & Markers**, **Render & Export**, **Templates & Essential Graphics**, and **QA & Vision** — preserving all existing tool names and schemas for full backwards compatibility.
- **Phase 3 — Agent Workflow Skills:**
  - Added 5 structured multi-step workflow skills (`social-reframe`, `lower-third`, `kinetic-text`, `cleanup-project`, `render-deliverables`) under `skills/` and `.agents/skills/` (registered in `plugin.json`) guiding AI agents through end-to-end After Effects production, visual QA loops, and toolset-aware execution.
- **Phase 4 — Exhaustive Quality Tests & CI Hardening:**
  - Added dynamic mocked dispatcher test suite (`server/test/all-tools-dispatch.test.ts`) enumerating and invoking **every registered MCP tool** through the real `McpServer` + `InMemoryTransport` callback pipeline with hermetic mocks (no network access, no external process spawning, isolated temp home/state) and verifying fixed method-name dispatch, plain JSON-serializable payloads, and `AE_BRIDGE_ALLOW_RAW_SCRIPTS` gating on `ae_execute_extendscript`.
  - Added exhaustive schema, metadata, docs freshness, and safety test suite (`server/test/all-tools-schema.test.ts`) verifying Zod-to-JSON-Schema conversion, valid minimal fixtures, malformed/wrong-type rejection across every parameterized tool, complete `TOOL_METADATA` coverage, `docs/tools.md` drift detection, and `toolSafety.ts` invariants.
  - Added shared dynamic Zod fixture harness (`server/test/harness/zod-fixtures.ts`) so newly merged domain tools are automatically covered without manual test registration.
  - Hardened `.github/workflows/ci.yml` to run on `push` (`main`, `release`, `feat/*`, `upgrade/*`) and all `pull_request` events across Node.js `20` and `22` (`ubuntu-latest`, `macos-latest`, `windows-latest`) using `npm --prefix server ci`, `typecheck`, `build`, `test`, `docs:tools` + `git diff --exit-code docs/tools.md` drift check, and Python `bpy` stub tests.

---

## [1.3.0] - 2026-11-26

### Added
- **Protocol v2 Handshake & Self-Healing Reliability:**
  - Upgraded loopback WebSocket wire protocol to Protocol v2 with structured authentication, capabilities negotiation, and version enforcement.
  - Bidirectional ping/pong heartbeats detecting unresponsive panel crashes and auto-healing stale connections.
  - Prioritized single-thread request queue (`system` > `user` > `batch`) with abort controller cancellation and timeout tracking.
  - Structured ExtendScript error propagation capturing exception names, error messages, filenames, and line numbers.
  - Live system status tool `ae_bridge_status` reporting connection health, latency, queue depth, memory consumption, and AE project telemetry.
  - Rotating file logger (`$AE_BRIDGE_HOME/logs/bridge.log`) with size-bounded rotation.
  - Honest CLI doctor (`ae-bridge doctor`) supporting true pass/fail/warn diagnostics, CSXS versions 10–13 registry inspection, non-disruptive `doctor_ping`, and `--json` machine output.
- **Multi-Client Hub & IPC Proxy Architecture:**
  - Single-instance Hub role acquisition using atomic PID lockfiles (`$AE_BRIDGE_HOME/hub.lock`).
  - WebSocket IPC proxy server (`127.0.0.1:8766`) allowing multiple Antigravity agent instances to multiplex through a single After Effects CEP connection.
  - Embedded HTTP REST bridge (`http://127.0.0.1:8766`) exposing `/health`, `/status`, and `/call` endpoints for external scripting and health probes.
- **Dynamic Tool Profiles:**
  - Runtime tool filtering via `AE_BRIDGE_PROFILE` environment variable: `minimal` (~24 tools), `standard` (~85 tools, default), `blender` (~38 tools), and `full` (185 tools).
  - Runtime meta-tools: `ae_search_tools`, `ae_list_profiles`, and `ae_batch` (executing multiple commands in a single network round-trip wrapped in an atomic ExtendScript undo group).
  - Visual QA checks: `ae_qa_check` with optional `includePreview` returning base64 JPEG previews directly in the MCP tool response.
- **Non-Blocking Background Render Engine:**
  - Headless `aerender` spawner running independently of the CEP panel without blocking the After Effects UI.
  - Persistent disk tracker (`$AE_BRIDGE_HOME/render_jobs.json`) with frame-by-frame progress streaming, estimated time remaining, and abortable cancellation.
  - New render tools: `ae_render_job_start`, `ae_render_job_status`, `ae_render_job_cancel`, and `ae_render_job_list`.
  - Updated `ae_render` to support `mode: "aerender"` alongside `"ae"` and `"ame"`.
- **Major Capability Leap (20 New Tools, 185 Total):**
  - Recursive property hierarchy introspection via `ae_describe_property_tree` (ExtendScript + TypeScript).
  - Undo command `ae_undo` (`app.executeCommand(16)`).
  - Declarative JSON Scene Graph interchange: `ae_export_scene_graph` and `ae_apply_scene_graph`.
  - Data-driven versioning and MOGRT automation: `ae_render_mogrt` and `ae_batch_csv_replace` with zero-dependency CSV parsing.
  - Sharp-powered computer vision metrics: `ae_measure_frame` and `ae_measure_comp` computing mean luminance, RMS contrast, Laplacian variance blur detection, clipping analysis, and temporal stability.
  - Kinetic typography and transcription: `ae_transcribe_audio` with Whisper CLI detection and zero-dependency SRT/VTT parsing, and `ae_kinetic_captions` generating word-pop, bounce, and typewriter kinetic typography.
  - Blender engine enhancements: `denoiser` option (`OPENIMAGEDENOISE` / `OPTIX`), procedural `turntable` camera animation, pre-flight schema validator `blender_validate_spec`, and 3D asset import pipeline `ae_import_3d_asset`.
- **UXP Future-Proofing & HostAdapter Abstraction:**
  - Polymorphic `HostAdapter` interface abstracting host execution across CEP and UXP.
  - `CepHostAdapter` wrapping WebSocket lifecycle and ExtendScript ES3 dispatcher.
  - `UxpHostAdapter` modeling Adobe's modern UXP environment: V8 ECMAScript direct execution, `executeAsModal` transaction locking, and manifest network domain permissions.
  - Architectural migration guide `docs/uxp-migration.md`.
- **Antigravity-Native Packaging:**
  - Root plugin manifest `plugin.json` declaring bundled skills, rules, and suggested prompts.
  - First-class Antigravity skills `ae-bridge` and `blender-bridge`.
  - Strict agent execution rules `rules/ae-best-practices.md`.
  - Quick-start guide `docs/antigravity.md` with Mermaid architecture diagrams and slash command recommendations.
- **Mock-AE Test Harness & CI:**
  - In-memory `MockAEPanel` WebSocket client simulating the After Effects CEP runtime.
  - End-to-end integration test suite (`test/mock-integration.test.ts`) enabling fast CI verification without requiring physical After Effects GUI.
  - Headless `bpy` stub testing for Blender Python scripts.
  - Cross-platform packaging scripts `scripts/build-zxp.sh` and `scripts/build-zxp.ps1` with signing documentation in `docs/packaging.md`.

### Fixed
- **B1–B15 Defect Fixes:**
  - Resolved fresh install crash in macOS CLI symlinking (`throwIfNoEntry: false`).
  - Implemented atomic dependency downloads with SHA-256 verification and retry fallback.
  - Replaced dishonest doctor checks with true registry validation across CSXS 10–13 and non-disruptive `doctor_ping`.
  - Fixed hanging requests on socket disconnection or replacement by tracking socket ownership per call.
  - Fixed uncaught WebSocket error crashes during listener teardown.
  - Unified extension folder name canonically as `com.aebridge` across all CLI commands, installation scripts, manifests, and documentation.
  - Fixed Windows junction removal safety to prevent accidental recursive repository deletion.
  - Updated macOS PlayerDebugMode setting to flush `cfprefsd`.
  - Lazy-loaded MCP tool handlers to prevent CLI crashes when optional packages are missing.
  - Fixed direct-run script detection on paths with spaces using `realpathSync(argv[1])`.
  - Added clean shutdown handlers for SIGINT, SIGTERM, and stdin closure with child process termination and lock cleanup.
  - Single source of truth for version metadata read dynamically from `package.json`.
  - Timing-safe authentication token comparison using `crypto.timingSafeEqual`.
  - Restricted WebSocket upgrade origins to local CEP extension origins.
  - Fixed memory leak in preview frame caching via periodic timestamp cleanup.

---

## [1.2.0] - 2026-11-24

### Added
- **Blender 3D Bridge (Step 12):**
  - Headless Blender integration supporting Blender 4.2 through 5.x with automatic GPU compute device selection (Cycles OptiX/CUDA/HIP/Metal & EEVEE Next).
  - Robust compatibility layer (`blender/compat.py`) handling Blender 5.0+ Slotted Action channelbags architecture, dynamic EEVEE engine identifiers, and Principled BSDF socket name differences.
  - Background asynchronous job queue (`startBlenderJob`, `blender_render`, `blender_job_status`, `blender_cancel_job`) with progress streaming (`AEB_PROGRESS`) and disk persistence.
  - 14 procedural PBR material presets (`chrome`, `gold`, `brushedAluminum`, `glass`, `frostedGlass`, `glossyPlastic`, `matteClay`, `ceramic`, `rubber`, `carbonFiber`, `holographic`, `neonEmission`, `liquidMetal`, `marble`).
  - 7 studio cyclorama lighting rigs (`studioSoft`, `studioDramatic`, `rimNeon`, `sunset`, `productWhite`, `darkLuxury`, `volumetricBeams`) and Poly Haven CC0 HDRI caching (`blender_hdri_fetch`).
  - 9 physical camera moves (`orbit`, `orbitHalf`, `pushIn`, `pullOut`, `craneUp`, `flyThrough`, `turntable`, `heroReveal`, `dollyZoom`) with F-curve easing.
  - 3D typography generator with per-character staggered cascade animation and SVG vector logo 3D extrusion (`blender_3d_title`, `blender_logo_reveal`).
  - Physics simulations (`dropAndBounce`, `shatter`, `clothReveal`, `windFlag`, `scatterFall`) and procedural Geometry Node networks (`cubeGridWave`, `scatterOnSurface`, `particleField`, `rings`).
  - Camera tracking matrix and FOV export (`camera.json`) syncing directly into After Effects 3D cameras and tracking null anchors (`ae_import_blender_render`).
  - Normalized Z-depth pass compositing and depth effects (`ae_depth_effects`: camera lens blur, atmospheric fog, color depth mapping).
  - New scene type `"blender3d"` integrated into declarative storyboards (`ae_build_storyboard`).
  - Human handoff tool `blender_save_blend` for saving inspectable `.blend` files.

### Fixed
- **Render Preset Hierarchy & High-Bitrate Template Resolution:**
  - Upgraded template matching order in `ae_render`:
    1. Dedicated templates starting with `"AE Bridge"` matching the preset (`"AE Bridge H264 High"`, `"AE Bridge H264 Web"`).
    2. Bitrate-aware keyword fallback, selecting the highest Mbps for `mp4High` and lowest Mbps for `mp4Web`.
  - Added advisory warning for `mp4High` when falling back to templates under 20 Mbps with guidance to create `"AE Bridge H264 High"`.
  - Output payloads now explicitly include `templateName` and `matchedTemplate`.
  - Fixed JSX script folder path resolution in `ae_reload_tools`.

---

## [1.1.0] - 2026-11-24

### Added
- **High-End Design Engine (Step 11):**
  - Global render quality modes (`ae_set_quality_mode`): `draft` (8bpc, half res) vs `final` (16/32bpc linear, 16-sample motion blur, Advanced 3D renderer).
  - Motion curve language (`ae_apply_motion_curve`): `expoOut`, `expoInOut`, `quintOut`, `backOut` (overshoot), `snap`, `smooth`, `heavy`, `elasticOut`, `linear`.
  - Layer stagger cascade engine (`ae_stagger`) supporting `forward`, `reverse`, `center`, and `random` ordering.
  - 12 comprehensive style packs (`minimalPremium`, `techFuturistic`, `editorialSerif`, `boldPunchy`, `warmEditorial`, `darkLuxury`, `vaporwaveRetro`, `cinematicNoir`, `playfulPop`, `documentaryRaw`, `neonCyber`, `brutalistMonochrome`) controlling fonts, palettes, motion curves, and light wraps.
  - Broadcast compositing finishing pass (`ae_finish_pass` / `ae_remove_finish_pass`) with toggleable FINISH stack: depth haze, light wrap, bloom & glow, halation, chromatic aberration, film grain, and color grading.
  - Image reference extraction and matching (`ae_analyze_reference`, `ae_compare_to_reference`, `ae_create_style_from_reference`) using color quantization and luminance analysis.
  - Automated Art Director review rubric scoring composition hierarchy, rhythm, typography, and finishing on a 0–100 scale.

---

## [1.0.0] - 2026-11-23

### Release Highlights (Steps 1–10)
AE Bridge v1.0.0 delivers a complete, professional-grade Model Context Protocol (MCP) bridge for Adobe After Effects, transforming AI agents into full motion design directors.

### Added
- **Core Bridge Architecture (Steps 1–3):**
  - Stdio MCP server with WebSocket loopback connection to Adobe CEP extension.
  - ExtendScript dispatching layer with safe JSON parameter encoding.
  - Composition management, layers, keyframing, property animation, and basic effects.
- **Typography & Motion Graphics (Step 4):**
  - Kinetic title presets (`blurReveal`, `stomp`, `dramaticRise`, `cinematicGlitch`, `typewriter`, etc.).
  - Broadcast-ready lower third generators with modular styling.
  - Text animators and character-level tracking controls.
- **Footage, Audio & Video Editing (Step 5):**
  - Multi-track media import, automated comp creation, and clip sequence arrangement.
  - Video transitions (cross dissolves, whip pans, glitch cuts, push, zoom, and wipes).
  - Audio keyframe conversion, volume ducking, and fade-in/fade-out envelopes.
- **3D World & Cinematic Looks (Step 6):**
  - Advanced 3D renderer switching (Cinema 4D / Advanced 3D).
  - 3D extruded metallic typography, material properties, and procedural 3D motion graphic scenes.
  - Camera rigs (orbital, dolly, pan) and directional/point lighting presets.
  - Particle emitters (golden embers, sparkles, digital sparks, smoke) and cinematic color grades (vignette, film grain, cinema bars, bleach bypass).
- **Vision Pipeline & Visual Self-Review (Step 7):**
  - High-speed frame capture (`saveFrameToPng` with Render Queue fallback).
  - Multi-frame contact sheets composited with `sharp` and annotated with SVG timestamp overlays.
  - Automated composition QA checks (`ae_qa_check`) detecting bounding collisions, layer clipping, dead space, and static openings.
- **Rendering & Social Formats (Step 8):**
  - Background rendering via Adobe Media Encoder (AME) and direct in-AE export.
  - Social media smart reframe producing 9:16 vertical, 1:1 square, and 4:5 portrait formats.
  - Project management, item organization, reduction, and runtime ExtendScript hot-reloading (`ae_reload_tools`).
- **Director Layer & Recipes (Step 9):**
  - Declarative multi-scene `Storyboard` schema with automatic scene precomp isolation.
  - 12 production-ready video recipes (`youtubeIntro`, `productLaunch`, `hypePromo`, `socialAd15s`, `kineticTypography`, etc.).
  - Master brand kit management (`~/.ae-bridge/brand.json`) and project milestone checkpoints (`ae_checkpoint`).
  - Audio volume peak detection with adaptive standard-deviation thresholding.
- **Release Readiness & Security (Step 10):**
  - Token-based WebSocket authentication (`~/.ae-bridge/token`) with 3-second rejection timeout.
  - Cross-platform CLI (`ae-bridge install`, `ae-bridge doctor`, `ae-bridge config`).
  - 16 automated Vitest unit tests covering schemas, beat detection, and storyboards.
  - Auto-generated complete tools documentation (`docs/tools.md`) documenting all 139 tools.
  - CI/CD release workflows and issue templates.
