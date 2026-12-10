# AE Bridge

> The Model Context Protocol (MCP) bridge connecting AI coding agents directly to Adobe After Effects for automated motion graphics, visual effects, and video production.

![AE Bridge Hero](docs/media/hero.gif)

AE Bridge turns AI assistants into professional motion design directors. Instead of pasting manual ExtendScript snippets, AI agents inspect live compositions, build multi-scene motion graphics, apply procedural particles and shaders, animate 3D typography, perform automated QA, critique visuals via contact sheets, and batch render deliverables across aspect ratios.

---

## Architecture

AE Bridge consists of a high-performance Node.js MCP server running over stdio that communicates with an authenticated Adobe CEP extension panel inside After Effects over an isolated local WebSocket connection (`127.0.0.1:8765`), with optional headless Blender 4.2+ / 5.x subprocess orchestration for photoreal 3D rendering.

```mermaid
flowchart TD
    subgraph Agent["AI Agent (Antigravity / Claude / Cursor / VS Code)"]
        LLM["AI Director / Motion Agent"]
    end

    subgraph Server["AE Bridge Server (Node.js 20+)"]
        MCP["MCP Server (stdio)"]
        Auth["Token Auth (~/.ae-bridge/token)"]
        Vision["Vision Pipeline (sharp)"]
        DesignEngine["Design Engine (Styles & Motion)"]
        Recipes["Recipe & Storyboard Engine"]
        BlenderJobs["Blender Job Queue & Async Runner"]
        WSClient["WebSocket Server (127.0.0.1:8765)"]
    end

    subgraph Host["Adobe After Effects (2024–2027+)"]
        CEP["CEP Control Room Panel (Chromium/Node)"]
        UXP["UXP Control Room Panel (V8 / AE 27.1+)"]
        Dispatcher["ExtendScript Dispatcher (jsx)"]
        AE["After Effects Engine & Render Queue"]
    end

    subgraph BlenderEngine["Blender 4.2+ / 5.x (Headless 3D)"]
        BlenderRunner["blender/runner.py"]
        CyclesEEVEE["Cycles (OptiX/CUDA) / EEVEE Next"]
        Passes["RGBA Sequence + Z-Depth + camera.json"]
    end

    LLM <-->|Model Context Protocol| MCP
    MCP --> DesignEngine
    MCP --> Recipes
    MCP --> Vision
    MCP <--> WSClient
    MCP <-->|Subprocess Spawn| BlenderJobs
    BlenderJobs --> BlenderRunner
    BlenderRunner --> CyclesEEVEE
    CyclesEEVEE --> Passes
    Passes -->|ae_import_blender_render| Dispatcher
    WSClient <-->|"Secure WebSocket (Token Handshake)"| CEP
    WSClient <-->|"Secure WebSocket (6-Digit Pairing)"| UXP
    CEP <-->|csInterface.evalScript| Dispatcher
    UXP <-->|"UXP DOM (executeAsModal)"| AE
    Dispatcher <-->|DOM & ExtendScript API| AE
```

---

## Core Capabilities

- **AE Bridge v3.0.0 — AI Video Editor, Cinema Design Engine, Dual-Host UXP & Director Mode (291 MCP Tools across 15 Toolsets):**
  - **Director Mode & Persistent Project Memory (`ae_direct`, `ae_get_project_memory`):** Feed a brief plus raw footage/audio to plan multi-deliverable edits (`16:9`, `9:16`, `1:1`, `4:5`) with Track A cinema openers, zero-render Edit QA + Design Rubric scoring, optional chunked AE assembly, and persistent `~/.ae-bridge/projects/<projectId>/project.json` state for conversational revisions (`"make it 15s shorter"`, `"swap opener to indieMinimal"`). Zero unconsented renders.
  - **Cinema Design & Art-Direction Engine (`design` toolset, enabled by default — [docs/design-rules.md](docs/design-rules.md)):** 20 curated parametric JSON title templates (`prestigeDrama`, `indieMinimal`, `neonNoir`, `epicTrailerMetal`, `sciFiClinical`, `documentaryClean`, etc.), Knuth–Plass line balancing, optical kerning pairs, abstract font-role fallback chains, 13 named motion choreography presets with reading-time hold floors, clamped optical lighting stacks, 7-criterion art-direction rubric (`>= 85`, 0 hard fails), local WCAG contrast + spectral-residual saliency pixel metrics, deterministic fix catalog, and consent-gated **Preview Budgets** (`ae_request_preview_budget`).
  - **Auto-Editing Pipeline & NLE Interchange (`edit` toolset, enabled by default — [docs/edit-styles.md](docs/edit-styles.md)):** Safe FFmpeg/ffprobe media workers, content-addressed `~/.ae-bridge/media-index/` LRU cache, scene/sharpness/Lab color/64-bit dHash/saliency analysis, `whisper.cpp` speech transcription + filler/false-start/pause cleanup, Ellis DP beat/downbeat/section tracker (`±10 ms` precision), BS.1770-4 loudness metering, 6 deterministic edit strategies (`talkingHead`, `musicMontage`, `trailer`, `socialShort`, `interviewDoc`, `highlightReel`), 12-rule zero-render Edit QA (`edit_plan_validate`, `ae_edit_audit`), chunked AE assembly with `rebuild-changed`, continuity/mix/captions/reframe polish, and pure-TypeScript writers for **OTIO (`.otio`)**, **Premiere XML (`.xml`)**, **FCPXML (`.fcpxml`)**, **CMX3600 EDL (`.edl`)**, and **SRT/VTT**.
  - **UXP Dual-Host Scaffold, 6-Digit Pairing & Multi-Client Host Router ([docs/uxp-capability-matrix.md](docs/uxp-capability-matrix.md)):** Concurrent **CEP** (AE 2024–27.x) + **UXP** (`uxp-plugin/`, AE Beta 27.1+ / Q2 2027 GA) sessions over shared Protocol v2 (`shared/protocolClient.js`), `AE_BRIDGE_HOST_PREFERENCE=auto|uxp|cep` routing, sandboxed 6-digit pairing (`ae_pair_host`, 2-min TTL, 3-attempt lockout), shared human approvals across both panels, `ae_list_hosts`, `ae_host_selftest`, and `ae-bridge install --host uxp`.
  - **CEP → UXP Migration Timeline:** **2026 (Now):** CEP default, UXP preview (`auto` routes supported methods to UXP and falls back to CEP) · **Q2 2027:** UXP GA, `auto` prefers UXP · **2028:** CEP maintenance only · **Dec 2028:** CEP disabled by default by Adobe.
- **AE Bridge v2.2.0 Consent-Gated Rendering, Accurate Capture & Trustworthy QA (251 MCP Tools across 13 Toolsets):**
  - **Central Render Consent Gate & CEP Panel Approval UI:** Server-enforced consent gate (`AE_BRIDGE_RENDER_CONSENT`: `required` [default] / `previews-allowed` / `off`) covering every AE & Blender output render, preview capture, raw ExtendScript (`ae_execute_extendscript`), `ae_batch`, and HTTP `/call` path; full output renders additionally support human-in-the-loop **Approve Render / Deny** buttons in the AE Bridge panel (10-minute single-use `apr_*` tokens + `~/.ae-bridge/render_consent.log` audit trail).
  - **Accurate Color-Managed Preview Capture (Zero Hidden Renders):** Reports project color settings (`bitsPerChannel`, `workingSpace`, `linearizeWorkingSpace`, `workingGamma`) with every capture, applies 32-bpc HDR headroom & linear-to-sRGB display conversion in Node (`sharp`) so white/mid-grey/black metrics match final output across 8/16/32-bpc, and removes all silent Render Queue fallbacks from `preview.jsx` & `analysis.jsx`.
  - **Verify-After-Write & Read-Only `ae_audit_comp` Linter:** High-risk write handlers (effects, track mattes, expressions, comp settings, color settings) read back AE DOM state and return `verified: { ok, checked, mismatches }`; new zero-render `ae_audit_comp` flags non-Full comp resolution, Draft 3D, unlinked layer-input effects, alpha-keyed glows on opaque footage, disabled/zero-opacity/trimmed layers, missing footage, and expression errors with suggested one-call fixes.
  - **Non-Blocking Bridge & Busy Heartbeat:** Removes synchronous `renderQueue.render()` across all ExtendScript tools (routing approved renders through background `aerender` jobs), adds `cleanupOrphans` render queue maintenance, and adds panel busy-state heartbeats with `AE_BUSY` fail-fast protection.
- **AE Bridge v2.1.0 Scriptable Gap-Closure & Production Suite (245 MCP Tools):**
  - **Layered PSD/AI Import & 2.5D Photo Parallax:** Multi-layer `.psd`/`.ai` composition import (`ae_import_layered`, `importAs` on `ae_import_files`) and mathematically frustum-compensated 2.5D parallax camera rigs (`ae_create_parallax_scene`).
  - **Pro VFX Chroma-Keying, Light Wrap & Color Match:** Multi-stage `Keylight 1.2` + `Advanced Spill Suppressor` + `Simple Choker` (`ae_key_screen`), native per-layer VFX light wrap (`ae_add_light_wrap`), optical shot-to-shot `sharp` -> Lumetri color matching (`ae_match_color`), and native AE audio FX presets (`ae_add_audio_effect`).
  - **Native Zero-Dependency Lottie JSON Export:** Export shapes, fills, strokes, animated trim paths, text, solids, nulls, parenting, and eased keyframes directly to Lottie v5.9.6 JSON (`ae_export_lottie`) with zero third-party plugins.
  - **Complete Vector & Animation Polish:** Full Shape Layer operators (`zigZag`, `puckerBloat`, `twist`, `wiggleTransform` + `trim`/`repeater`/`merge`/`wiggle`/`offset`/`roundCorners`), linear/radial shape gradients (`ae_add_shape_gradient`), 1-node/2-node cameras, layer `autoOrient`, `perCharacter3D` text, and `ae_loop_property` (`loopOut`/`loopIn`).
- **AE Bridge v2.0.0 Ultimate Capabilities:**
  - **Interactive CEP Panel 2.0 Control Room:** 4-tab Adobe-Spectrum panel (`Live` searchable log + 1-click JSX hot-reload, `Jobs` live `aerender`/Blender progress & cancellation via `AE_BRIDGE_HTTP_PORT`, `Checkpoints` manager, and `Controls` Draft/Final toggle & Save Project).
  - **Zero-Eval Security & MCP ToolAnnotations:** RFC 8259 zero-`eval` ExtendScript JSON parser with prototype-pollution protection, escaped CEP dispatch, unified `AE_BRIDGE_ALLOW_RAW_SCRIPTS=false` blocking across `ae_batch` and HTTP `/call`, loopback-only CORS, `ae-bridge uninstall`, and official MCP `ToolAnnotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) on all 236 tools.
  - **Native Audio PCM/FFT & Procedural Cinema SFX:** Zero-dependency WAV decoder (+ FFmpeg fallback), Radix-2 FFT spectral flux beat/drop/BPM analysis (`ae_analyze_audio_pcm`), procedural 48 kHz cinema SFX generator (`ae_generate_sfx`), and automated motion-cue SFX spotting (`ae_spot_sfx`).
  - **Video-Native Motion QA & Auto-Exposure 3D:** Multi-frame motion burst capture, optical freeze/pop detection, horizontal JPEG filmstrip + optional micro-MP4 clip (`ae_preview_motion`), and closed-loop 3D light intensity auto-calibration (`ae_auto_expose_3d`).
  - **One-Click HDRI 3D IBL & Multi-Pass Blender Pipeline:** `ae_setup_hdri_lighting` for After Effects Advanced 3D GPU (`ADBE Calder`) + extended Blender compositor passes (`depth`, `mist`, `shadow`, `vector` 32-bit EXR, `cryptomatte` 32-bit EXR) auto-imported cleanly into After Effects.
  - **Curated Studio Preset Vault & Reusable Component Library:** 6 native broadcast studio presets (`ae_list_presets`, `ae_apply_studio_preset` with `.ffx` override support) and parameterized scene-graph components (`ae_list_components`, `ae_save_component`, `ae_insert_component` with `{{TOKEN}}` substitution).
- **Domain Toolsets & Safety Controls (v1.4.0–v2.1.0):** **245 MCP tools** organized across **12 canonical domain toolsets** (`core`, `project`, `layers`, `text`, `shapes`, `effects`, `animation`, `3D`, `render`, `audio`, `qa`, `blender`) selectable via `AE_BRIDGE_TOOLSETS` with always-on `list_toolsets`, symlink-aware `AE_BRIDGE_ALLOWED_DIRS` path containment, explicit `confirm: true` destructive operation guards, and 7 production workflow skills (`ae-bridge`, `blender-bridge`, `social-reframe`, `lower-third`, `kinetic-text`, `cleanup-project`, `render-deliverables`).
- **Expanded After Effects Coverage (v1.4.0):** Full Bezier masks & shape operators, TextDocument / box text / text-on-path / per-character styling, spatial keyframes & expression linting/autofix, track mattes & layer styles, Essential Graphics / MOGRT export, project hygiene & color management, render queue CRUD, and frame-diff comparison (`ae_compare_frames`).
- **Photoreal Blender 3D Bridge (v1.2.0–v2.0.0):** Headless Blender 4.2+ / 5.x integration with GPU acceleration (Cycles OptiX/CUDA & EEVEE Next), 14 PBR materials (chrome, gold, glass, carbon fiber, holographic thin film), studio cyclorama lighting, physics simulations (rigid bodies, shatter, cloth reveals), procedural Geometry Nodes, procedural turntable camera generator, pre-flight spec validation (`blender_validate_spec`), camera tracking sync (`camera.json`), and multi-pass compositing (Color, Z-Depth, Mist, Shadow, Motion Vectors, Cryptomatte) in After Effects.
- **Reliability & Multi-Client Hub (v1.3.0):** Protocol v2 handshake, bidirectional ping/pong heartbeats, prioritized request queue (`system` > `user` > `batch`), single-instance PID Hub lockfile (`hub.lock`), IPC proxy server (`127.0.0.1:8766`) for multi-agent concurrency, and embedded HTTP bridge (`/health`, `/status`, `/call`).
- **Non-Blocking Background Renders (v1.3.0):** Headless background `aerender` spawner (`ae_render_job_start`) with real-time frame progress parsing, percentage tracking, and abortable cancellation—rendering comps without locking the After Effects UI.
- **Tool Profiles & Atomic Batching (v1.3.0):** Dynamic tool filtering via `AE_BRIDGE_PROFILE` (`minimal`, `standard`, `blender`, `full`), runtime discovery (`ae_search_tools`), and single round-trip atomic execution (`ae_batch`) wrapped in an ExtendScript undo group.
- **Declarative Scene Graph & Vision Metrics (v1.3.0):** Full composition serialization via JSON Scene Graph (`ae_export_scene_graph`, `ae_apply_scene_graph`), quantitative optical metrics (`ae_measure_frame`, `ae_measure_comp` using `sharp` for luminance, RMS contrast, and Laplacian blur score), and data-driven MOGRT / CSV batch replacement (`ae_batch_csv_replace`).
- **Kinetic Typography & Captions (v1.3.0):** Speech-to-text integration with Whisper CLI detection, zero-dependency SRT/VTT parsing (`ae_transcribe_audio`), and word-pop / typewriter / bounce animation (`ae_kinetic_captions`).
- **UXP Future-Proofing (v1.3.0):** Polymorphic `HostAdapter` interface abstracting CEP (WebSocket + JSX) and UXP (modern V8 ECMAScript, `executeAsModal` transactions, and sandboxed domain permissions).
- **High-End Design Engine (v1.1.0):** 12 curated visual style packs (`minimalPremium`, `techFuturistic`, `darkLuxury`, `cinematicNoir`, etc.), named motion curves (`expoOut`, `snap`, `smooth`, `heavy`, `elasticOut`), layer stagger cascading, full broadcast finishing passes (`ae_finish_pass` with bloom, light wrap, film grain, halation, and chromatic aberration), reference image style extraction, and Art Director scored review.
- **Executive Director Layer:** Declarative multi-scene storyboards, 12 pre-built video production recipes (`youtubeIntro`, `productLaunch`, `hypePromo`, `socialAd15s`, etc.), brand kit persistence, and milestone checkpoints.
- **Visual Self-Review & Vision:** Live frame capture, multi-frame contact sheets composited with `sharp`, time-stamped visual progression inspection, and automated composition QA.
- **Motion Graphics & Typography:** Kinetic text presets, text animators, broadcast-quality lower thirds, 3D extruded typography, and animated counters.
- **3D Scenes & Lighting:** Advanced 3D renderer setup, camera rigs with orbital and dolly moves, point/spot/ambient lights, depth of field, and procedural 3D environments.
- **Particle & Shader Effects:** Procedural spark emitters, floating embers, cosmic stars, light sweeps, anamorphic flares, chromatic aberration, and glitch distortions.
- **Cinematic Color & Looks:** One-click film grain, vignette, bleach bypass, cinema bars, LUT application, and adjustment grades.
- **Editing & Timeline:** Multi-track footage assembly, slip editing, speed ramping, time remapping, and audio volume ducking.
- **Export & Social Distribution:** Smart auto-reframe for 9:16 vertical (Reels/TikTok/Shorts), 1:1 square, and 4:5 portrait formats; background rendering via headless `aerender` (`mode: "aerender"`), Adobe Media Encoder (`mode: "ame"`), or direct in-AE rendering with bitrate-aware template lookup (`AE Bridge H264 High`).

---

## System Requirements

- **Adobe After Effects:** 2024 or higher (v24.0+ / v25.0+ / v27.0+)
- **Node.js:** v20.0.0 or higher
- **Blender (Optional):** v4.2.0 or higher (supports 4.2, 5.0, 5.3+; required only for photoreal 3D rendering and physics simulations)
- **Operating System:** Windows 10/11, macOS 12+ (Apple Silicon or Intel), or Linux (Blender headless)
- **AI Client:** Antigravity, Claude Desktop, Cursor, VS Code (Cline / Roo Code), or any MCP-compliant client

---

## Blender 3D Configuration (Optional)

AE Bridge automatically searches standard installation locations across Windows, macOS, and Linux for Blender 4.2+ and 5.x.

To manually specify or override the Blender binary:
1. **Environment Variable:** Set `BLENDER_PATH` to the absolute path of `blender.exe` (Windows) or `blender` (macOS/Linux).
2. **Via MCP Tool:** Run `blender_set_path` with `{ "path": "<path-to-blender>" }` to persist it in `~/.ae-bridge/state.json`.
3. **Verify:** Run `blender_status` to inspect GPU hardware detection, active engine, and Poly Haven HDRI directory.

---

## Quick Start (5 Steps)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/nath2807/ae-bridge.git
cd ae-bridge
npm --prefix server install
npm --prefix server run build
```

### 2. Install (or Uninstall) the CEP Panel
Run the cross-platform CLI installer to set debug flags and register the panel in After Effects:
```bash
# Install on Windows / macOS
node server/dist/cli.js install

# Cleanly uninstall the CEP extension link without touching your repo or user data
node server/dist/cli.js uninstall
```

### 3. Launch the Extension in After Effects
1. Restart Adobe After Effects.
2. Open **Window > Extensions > AE Bridge**.
3. The panel will display `Connected` as soon as the bridge server starts.

### 4. Verify System Health
Run diagnostics to ensure ports, registry keys, and image libraries are ready:
```bash
node server/dist/cli.js doctor
```

### 5. Configure Your MCP Client
Generate and copy your client's configuration:
```bash
node server/dist/cli.js config --client antigravity
```

---

## MCP Client Configuration

Add the AE Bridge server to your client's configuration file:

### Antigravity (`~/.gemini/antigravity/mcp_config.json`)
```json
{
  "mcpServers": {
    "ae-bridge": {
      "command": "node",
      "args": ["<path-to-ae-bridge>/server/dist/cli.js"]
    }
  }
}
```

### Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "ae-bridge": {
      "command": "node",
      "args": ["<path-to-ae-bridge>/server/dist/cli.js"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "ae-bridge": {
      "command": "node",
      "args": ["<path-to-ae-bridge>/server/dist/cli.js"]
    }
  }
}
```

### VS Code (`settings.json`)
```json
{
  "mcp": {
    "servers": {
      "ae-bridge": {
        "command": "node",
        "args": ["<path-to-ae-bridge>/server/dist/cli.js"]
      }
    }
  }
}
```

---

## 14 Example Prompts

1. **Brand Setup:**
   > "Set my brand kit: name 'Nova Labs', primary #00E5FF, secondary #FF148C, accent #D4AF37, background #05060A, text #F5F5F7, style 'tech'."
2. **Channel Opener (Recipe):**
   > "Run the youtubeIntro recipe for a channel called 'CODE & PIXELS' with tagline 'AUTOMATED MOTION'."
3. **Product Launch Intro:**
   > "Create a 10s dark futuristic comp for 'APEX X1'. Add 3D extruded metallic text, dramatic lighting, golden embers particles, and an anamorphic light sweep."
4. **End-to-End Director Workflow:**
   > "Act as director: make a 15-second promo video for our mobile app launch. Plan the storyboard first, build the scenes, run self-review, and export."
5. **Editing & Montage:**
   > "Import all clips from './footage', assemble a sequence with 3-second cuts, add cross dissolves, and color grade with the warmFilmic look."
6. **Title Presets & Typography:**
   > "In a 1920x1080 comp, add a title card 'DISRUPTION' using the dramaticRise preset, and add a lower third for 'Alex Rivera • Principal Architect'."
7. **Social Media Multi-Pack:**
   > "Adapt the 'Summer Campaign' comp into 9:16 vertical and 1:1 square social variants with smart reframing."
8. **Visual Self-Review:**
   > "Generate an 8-frame contact sheet of the master comp and run ae_qa_check to detect any spacing or pacing issues."
9. **Audio Ducking & Beat Sync:**
   > "Detect beats on the soundtrack layer, place comp markers on every beat, and add an animated bounce rig that scales to the rhythm."
10. **Automated Polish:**
    > "Review and polish composition 'Main Title': check visual hierarchy, add camera shake to the climax, and render an mp4High deliverable."
11. **Style + Finish Pass (v1.1):**
    > "Apply the darkLuxury style pack to comp 'Hero Title', stagger child text layers by 4 frames with center order, and apply a rich finishing pass with bloom, film grain, and halation."
12. **Reference Image Matching (v1.1):**
    > "Analyze the color palette and contrast of 'reference.png' with ae_analyze_reference, generate a custom style profile using ae_create_style_from_reference, and apply it to our product showcase comp."
13. **Photoreal 3D Title (v1.2):**
    > "Render a 2-second 3D title for 'NOVA X' in Blender using gold PBR material, studioDramatic lighting, orbit camera move, and import it into After Effects with camera tracking."
14. **3D Physics Simulation (v1.2):**
    > "Create a 3D dropAndBounce physics simulation with brushedAluminum spheres, export the Z-depth pass, and composite it into After Effects with ae_depth_effects optical lens blur."

---

## Known Limitations

- **After Effects Scripting Surface:** ExtendScript controls the native AE Object Model. Some legacy third-party plug-in modal dialogs cannot be dismissed via script.
- **In-AE Blocking Renders:** When rendering directly inside After Effects (`mode: "ae"`), the After Effects UI thread is blocked until rendering completes. For non-blocking export, use `mode: "aerender"` (via background aerender spawner) or `mode: "ame"` with Adobe Media Encoder.
- **Fonts:** Text tools attempt to apply specified fonts; if a specific font family is not installed on the host machine, After Effects falls back to the system default sans-serif font.

---

## Documentation

- [Antigravity Native Integration Guide](docs/antigravity.md)
- [UXP Future-Proofing & Migration Guide](docs/uxp-migration.md)
- [Extension Packaging & Signing Guide](docs/packaging.md)
- [Installation Guide (Windows & macOS)](docs/installation.md)
- [System Architecture](docs/architecture.md)
- [Blender 3D Bridge Guide](docs/blender.md)
- [Design Engine & Styles Guide](docs/styles.md)
- [Video Production Recipes](docs/recipes.md)
- [Storyboard Specification](docs/storyboard.md)
- [Complete Tools Reference (245 Tools)](docs/tools.md)
- [Capability Gap Analysis](docs/GAP_ANALYSIS.md)
- [After Effects Scripting Limitations](docs/LIMITATIONS.md)
- [Troubleshooting & FAQ](docs/troubleshooting.md)
- [Contributing Tools](docs/contributing-tools.md)

---

## Roadmap

- [x] v1.0.0 Core Bridge, 3D Scenes, Vision Pipeline, Director Layer, Recipes, Social Multi-Pack
- [x] v1.1.0 Design Engine, Style Packs, Broadcast Finish Pass, Reference Matching
- [x] v1.2.0 Blender 3D Bridge, PBR Materials, Physics, Z-Depth Pass, Camera Sync
- [x] v1.3.0 Protocol v2, Multi-Client Hub, Non-Blocking aerender, Scene Graph, Vision Metrics, UXP Adapter, Antigravity Packaging
- [x] v1.4.0 225 Tools across 12 Domain Toolsets, Masks/Shapes/Text/Project/Render/QA Expansion, 5 Workflow Skills, Exhaustive 321-Test Suite
- [x] v2.0.0 236 Tools, Zero-Eval JSON & MCP ToolAnnotations, Native Audio PCM/FFT & Procedural SFX, Motion QA & Auto-Expose 3D, Auto-HDRI IBL & Multi-Pass Blender, Studio Preset Vault & Components, CEP Panel 2.0 Control Room
- [x] v2.1.0 245 Tools: Layered PSD/AI Import, 2.5D Photo Parallax, Complete Shape Operators & Gradients, Chroma Keying & Light Wrap, Shot-to-Shot Color Match, Audio FX Presets, 1-Node Camera / Layer Auto-Orient / Per-Char 3D / Loop Helper, Native Zero-Dep Lottie JSON Exporter
- [ ] Live WebRTC / GPU-accelerated viewport streaming for conversational live review

---

## Contributing

We welcome community contributions! Please review [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md) before submitting pull requests.

---

## License & Disclaimer

The core AE Bridge repository, Node.js MCP server, tools, and CEP panel are licensed under the [MIT License](LICENSE).

The `/blender` directory contains Python modules that link directly with the Blender Python API (`bpy`) and is licensed under the **GNU General Public License v3.0 or later (GPL-3.0-or-later)** in accordance with Blender's licensing requirements. See [blender/LICENSE](blender/LICENSE) for details.

**Disclaimer:** This project is an independent open-source developer tool. It is not affiliated with, endorsed by, or sponsored by Adobe Inc. or the Blender Foundation. Adobe and After Effects are registered trademarks of Adobe Inc. Blender is a registered trademark of the Blender Foundation.
