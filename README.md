<div align="center">

<img src="docs/media/hero-banner.svg" alt="AE Bridge v3.0 — AI Video Editor, Cinema Title Engine, and Adobe After Effects MCP Bridge" width="100%" />

<br/>

[![Release](https://img.shields.io/badge/release-v3.0.0-378ef0?style=for-the-badge)](CHANGELOG.md)
[![MCP Tools](https://img.shields.io/badge/MCP%20Tools-291%20Tools%20%7C%2015%20Toolsets-2d9d78?style=for-the-badge)](docs/tools.md)
[![Tests](https://img.shields.io/badge/Tests-400%20Passing-2d9d78?style=for-the-badge)](.github/workflows/ci.yml)
[![After Effects](https://img.shields.io/badge/After%20Effects-2024%E2%80%932027%2B-9999ff?style=for-the-badge)](#system-requirements)
[![Blender](https://img.shields.io/badge/Blender-4.2%2B%20%2F%205.x-EA7600?style=for-the-badge)](docs/blender.md)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20GPL--3.0-64748b?style=for-the-badge)](#license--disclaimer)

<br/>

[**Bento Highlights**](#-what-ae-bridge-v30-does) · [**Cinema Gallery**](#-cinema-design-engine) · [**Workstation**](#-end-to-end-video-workstation) · [**Architecture**](#-system-architecture) · [**Quick Start**](#-quick-start) · [**15 Toolsets**](#-15-domain-toolsets) · [**Docs**](#-documentation)

</div>

---

**AE Bridge** is an open-source **Model Context Protocol (MCP)** server and dual-host Control Room (**CEP + UXP**) that turns AI agents into full-stack **Adobe After Effects** video editors, broadcast title designers, and **Blender 3D** VFX compositors.

> [!IMPORTANT]
> **Zero Unconsented Renders by Design:** Every output render (`aerender`, AME, Render Queue, Blender) requires `confirm: true` **and** a human click on **Approve Render** inside the After Effects Control Room (`apr_*` single-use tokens). Visual inspections run inside explicit frame-capped **Preview Budgets** (`ae_request_preview_budget`), and every decision is audited in `~/.ae-bridge/render_consent.log`.

---

## ✨ What AE Bridge v3.0 Does

<table>
<tr>
<td width="33%" valign="top">

### 🎥 Director Mode & Memory
Feed a brief + raw footage folder to build multi-aspect cuts (`16:9`, `9:16`, `1:1`, `4:5`) persisted in `~/.ae-bridge/projects/<id>/project.json`. Resume later with *"make it 15s shorter"* or *"swap opener to indieMinimal"*.

`ae_direct` · `ae_get_project_memory`

</td>
<td width="33%" valign="top">

### 🎨 Cinema Design Engine
20 curated parametric JSON title templates, Knuth–Plass line balancing, optical kerning, EBU R 95 & 9:16 safe zones, clamped optics (`protectText`), and a **7-criterion rubric** (`>= 85`, 0 hard fails).

`ae_title_variants` · `ae_typeset` · `ae_design_audit`

</td>
<td width="33%" valign="top">

### ✂️ Beat-Locked Auto-Editor
Local FFmpeg/`ffprobe`/`whisper.cpp` workers, `±10 ms` sample-onset beat tracking, ITU-R BS.1770-4 loudness, 6 deterministic edit strategies, and **12-rule zero-render Edit QA**.

`media_ingest` · `edit_plan_create` · `ae_assemble_edit`

</td>
</tr>
<tr>
<td width="33%" valign="top">

### 🔄 Pure-TS NLE Interchange
Export directly from any `CutPlan` with zero Python dependencies: **DaVinci Resolve `.otio`**, **Premiere Pro `xmeml` `.xml`**, **Final Cut `.fcpxml`**, **CMX3600 `.edl`**, and remapped **`.srt`/`.vtt`**.

`edit_export_interchange` · `edit_export_captions`

</td>
<td width="33%" valign="top">

### 🛡️ Dual-Host CEP + UXP
Run **CEP** (`AE 2024–27.x`) and **UXP** (`AE Beta 27.1+`) side by side over shared Protocol v2 with **6-digit pairing** (2-min TTL, 3-attempt lockout), `auto|uxp|cep` routing, and synced approvals.

`ae_pair_host` · `ae_list_hosts` · `ae_host_selftest`

</td>
<td width="33%" valign="top">

### 🧊 Blender 3D & Pro VFX
Headless Cycles/EEVEE Next scenes, 14 PBR materials, shatter physics, Poly Haven HDRIs, camera tracking sync, multi-pass EXR compositing, Keylight chroma key, light wrap, and native **Lottie JSON**.

`blender_render` · `ae_import_blender_render` · `ae_export_lottie`

</td>
</tr>
</table>

---

## 🎨 Cinema Design Engine

Every template compiles through `server/src/design/` with balanced typography, reading-time hold floors, clamped bloom/halation/grain, and zero-render DOM + budgeted pixel art-direction scoring:

<div align="center">
  <img src="docs/media/cinema-gallery.svg" alt="AE Bridge Cinema Design Engine — epicTrailerMetal, neonNoir, prestigeDrama, and sciFiClinical Showcase" width="100%" />
</div>

<details>
<summary><b>Browse All 20 Curated Templates &amp; 7-Criterion Rubric Weights</b></summary>

- **20 Parametric Templates** ([docs/design-rules.md](docs/design-rules.md)): `prestigeDrama` · `epicTrailerMetal` · `neonNoir` · `indieMinimal` · `sciFiClinical` · `documentaryClean` · `lowerThirdPro` · `endCardSocial` · `chapterCard` · `countdownTimer` · `creditsRoll` · `horrorFlicker` · `logoSting` · `luxuryBrand` · `quoteKinetic` · `seriesOpener` · `sportsHype` · `techKeynote` · `thrillerFracture` · `youtubeIntro`
- **7-Criterion Rubric (Pass ≥ 85, Every Criterion ≥ 60, 0 Hard Fails):** Legibility & Contrast (`20`), Hierarchy (`15`), Layout & Safe Area (`15`), Typography Craft (`15`), Motion & Pacing (`15`), Colour & Palette Harmony (`10`), Optical Restraint (`10`).

</details>

---

## 🖥️ End-to-End Video Workstation

<div align="center">
  <img src="docs/media/product-showcase.svg" alt="AE Bridge v3.0 Animated Workstation — Director Mode, Multi-Track CutPlan, and Dual-Host Control Room" width="100%" />
</div>

### ⚡ Raw ExtendScript vs. AE Bridge v3.0

| Dimension | Raw LLM ExtendScript Snippets | **AE Bridge v3.0** |
|---|---|---|
| **Typography & Framing** | Guessed font sizes, clipped edges, generic glow/shadow stacks | **20 curated templates**, Knuth–Plass balancing, EBU R 95 & 9:16 safe zones, clamped optics, **7-criterion rubric** |
| **Video Editing** | Manual timing math, off-beat cuts, jump-cut artifacts | **6 edit strategies**, `±10 ms` beat lock, filler/pause cleanup, **12-rule zero-render QA**, **OTIO / Premiere XML / FCPXML / EDL** |
| **Reliability & Verification** | Silent ExtendScript failures, frozen AE UI, broken expressions | **Verify-after-write** readbacks, zero-render `ae_audit_comp` linter, busy heartbeat (`AE_BUSY`), non-blocking `aerender` |
| **Render Safety** | Accidental blocking renders or surprise overwrites | **3-tier consent gate**, in-panel **Approve Render** & **Preview Budgets**, `AE_BRIDGE_ALLOWED_DIRS` containment |
| **Security & Longevity** | `eval()` JSON parsing, CEP-only dead end (Dec 2028) | **Zero-eval RFC 8259 parser**, loopback-only WS/HTTP, **dual-host CEP + UXP** with 6-digit pairing |

---

## 🏗️ System Architecture

<div align="center">
  <img src="docs/media/architecture-blueprint.svg" alt="AE Bridge v3.0 System Architecture Blueprint — AI Clients, MCP Server Hub, CEP & UXP Dual-Host, After Effects & Blender" width="100%" />
</div>

<details>
<summary><b>View Copyable Mermaid Source Diagram &amp; CEP → UXP Migration Timeline</b></summary>

```mermaid
flowchart TD
    subgraph Agent["AI Client (Antigravity / Claude / Cursor / VS Code)"]
        LLM["AI Director / Editor Agent"]
    end

    subgraph Server["AE Bridge Server (Node.js 20+ · 291 Tools)"]
        MCP["MCP Server (stdio / HTTP)"]
        Director["Director Mode & Project Memory"]
        DesignEngine["Cinema Design Engine (20 Templates + Rubric)"]
        AutoEdit["Media Workers & 6 Edit Strategies"]
        Consent["3-Tier Consent Gate & 6-Digit Pairing"]
        WSClient["Multi-Host Router (127.0.0.1:8765)"]
    end

    subgraph Host["Adobe After Effects (2024–2027+)"]
        CEP["CEP Control Room (AE 2024–27.x)"]
        UXP["UXP Control Room (AE 27.1+ Beta)"]
        Dispatcher["Zero-Eval ExtendScript Dispatcher"]
        AE["After Effects Engine & aerender"]
    end

    subgraph BlenderEngine["Blender 4.2+ / 5.x (Optional 3D)"]
        BlenderRunner["Headless Cycles / EEVEE Next"]
        Passes["RGBA + Z-Depth + EXR + camera.json"]
    end

    LLM <-->|Model Context Protocol| MCP
    MCP --> Director
    Director --> DesignEngine
    Director --> AutoEdit
    MCP --> Consent
    MCP <--> WSClient
    MCP <-->|"Subprocess Spawn"| BlenderRunner
    BlenderRunner --> Passes
    Passes -->|ae_import_blender_render| Dispatcher
    WSClient <-->|"Secure WebSocket (Token Handshake)"| CEP
    WSClient <-->|"Secure WebSocket (6-Digit Pairing)"| UXP
    CEP <-->|csInterface.evalScript| Dispatcher
    UXP <-->|"UXP DOM (executeAsModal)"| AE
    Dispatcher <-->|DOM & ExtendScript API| AE
```

| Window | Default Host | Status |
|---|---|---|
| **2026 (Now — v3.0)** | **CEP default**, UXP preview | Both connect concurrently; `auto` uses UXP for supported methods and falls back seamlessly to CEP. |
| **Q2 2027** | **UXP GA** | Adobe ships UXP GA for After Effects; `auto` prefers UXP natively. |
| **2028 / Dec 2028** | **UXP primary → required** | CEP enters maintenance-only mode before Adobe disables CEP panels by default. |

</details>

---

## 🚀 Quick Start

<div align="center">
  <img src="docs/media/terminal-demo.svg" alt="AE Bridge v3.0 CLI Doctor and Director Mode Session" width="100%" />
</div>

<br/>

```bash
# 1. Clone, install dependencies, and compile TypeScript
git clone https://github.com/nath2807/ae-bridge.git
cd ae-bridge
npm --prefix server install
npm --prefix server run build

# 2. Install the CEP panel (pass --host uxp or --host all to stage the UXP bundle too)
node server/dist/cli.js install

# 3. Verify toolchain & live After Effects connection
node server/dist/cli.js doctor

# 4. Generate MCP config for your AI client
node server/dist/cli.js config --client antigravity
```

Restart After Effects and open **Window → Extensions → AE Bridge** (`v3.0.0`).

<details>
<summary><b>MCP Client Configurations (Antigravity, Claude Desktop, Cursor, VS Code)</b></summary>

**Antigravity** (`~/.gemini/antigravity/mcp_config.json`), **Claude Desktop**, or **Cursor** (`.cursor/mcp.json`):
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

**VS Code** (`settings.json`):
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

> [!TIP]
> Add `"env": { "AE_BRIDGE_TOOLSETS": "all" }` if you also want `3D`, `audio`, `blender`, and `gui` enabled alongside the 11 default toolsets.

</details>

---

## 🧰 15 Domain Toolsets

AE Bridge organizes **291 MCP tools** into **15 canonical toolsets** (`AE_BRIDGE_TOOLSETS` or `AE_BRIDGE_PROFILE=minimal|standard|blender|full`). Eleven core toolsets load automatically by default; four specialized domains are opt-in.

| Toolset | Mode | Highlights |
|---|---|---|
| `core` | **Default** | Bridge health, `ae_batch`, `ae_undo`, `list_toolsets`, `ae_pair_host`, `ae_list_hosts`, `ae_host_selftest` |
| `project` | **Default** | Director Mode (`ae_direct`), project memory, comps, checkpoints, footage, PSD/AI import, recipes, styles, brand kits |
| `design` | **Default** | 20 cinema title templates, `ae_typeset`, lighting rigs, clamped optics, choreography, 7-criterion rubric, preview budgets |
| `edit` | **Default** | Local media ingest/analysis, speech/music/loudness, 6 edit strategies, 12-rule QA, chunked assembly, 5 NLE exporters |
| `layers` | **Default** | Solids, nulls, transforms, track mattes, layer styles, trim/split/sequence/ripple edit |
| `text` | **Default** | TextDocument CRUD, box text, text-on-path, animators, per-character 3D, `whisper.cpp` kinetic captions |
| `shapes` | **Default** | Parametric & Bezier paths, masks, all 10 native shape operators, linear/radial gradients |
| `effects` | **Default** | Effects CRUD, `Keylight 1.2` chroma keying, light wrap, `sharp` → Lumetri color match, looks, particles, finish pass |
| `animation` | **Default** | Eased keyframes, named motion curves, stagger, spatial curves, `ae_loop_property`, expression linting/autofix |
| `qa` | **Default** | Zero-render `ae_audit_comp`, `ae_qa_check`, color-managed 8/16/32-bpc previews, contact sheets, motion QA, frame diff |
| `render` | **Default** | Non-blocking `aerender` jobs, AME batching, Render Queue CRUD, MOGRT, GIF, zero-dep Lottie JSON |
| `3D` | *Opt-In* | Advanced 3D (`ADBE Calder`), cameras, lights, HDRI IBL, 2.5D frustum-compensated photo parallax, auto-exposure |
| `audio` | *Opt-In* | Native WAV/FFT beat & drop DSP, procedural 48 kHz cinema SFX synthesis, auto-ducking, audio FX presets |
| `blender` | *Opt-In* | Headless Cycles/EEVEE Next, 14 PBR materials, physics shatter, camera sync, multi-pass EXR compositing |
| `gui` | *Opt-In* | Windows Win32 DPI-aware capture & mouse/keyboard operator strictly locked to `AfterFX.exe` with failsafes |

---

## 💬 Prompt Showcase

<table>
<tr>
<td width="50%" valign="top">

**🎥 Director Mode (Brief → Multi-Aspect Cut)**
> *"Direct a 30s 16:9 launch montage and a 15s 9:16 Reels cut from `./footage` and `./score.wav` using an `epicTrailerMetal` opener for 'NATH', verify QA ≥ 85, and export Premiere XML."*

**Conversational Resume:**
> *"Resume my NATH project — make the 16:9 cut 15s shorter and swap the opener to `indieMinimal`."*

</td>
<td width="50%" valign="top">

**🎨 Cinema Titles & Art-Direction**
> *"Build 4 cinema title variants for 'NATH' (`prestigeDrama`, `epicTrailerMetal`, `neonNoir`, `indieMinimal`), run the 7-criterion DOM rubric and `ae_audit_comp`, and request a 12-frame preview budget before capturing frames."*

**✂️ Talking-Head Cleanup**
> *"Analyze `./interview.mp4`, strip fillers and pauses > 0.6s with 2-frame handles, punch-in 112% on jump cuts, add B-roll cutaways on V2, and export `.srt` captions."*

</td>
</tr>
</table>

---

## 💻 System Requirements

- **Adobe After Effects:** 2024 or higher (`v24.0+` / `v25.0+` / `v27.0+`; AE Beta `27.1+` for live UXP)
- **Node.js:** `v20.0.0` or higher
- **FFmpeg / ffprobe:** Recommended for shot, beat & loudness analysis (`winget install Gyan.FFmpeg` or `brew install ffmpeg`)
- **Blender (Optional):** `v4.2.0+` / `5.x` for headless photoreal 3D rendering
- **whisper.cpp (Optional):** Offline GPU speech-to-text (SRT/VTT fallback works out of the box)

---

## 📚 Documentation

| Guide | What It Covers |
|---|---|
| [Complete Tools Reference (291 Tools)](docs/tools.md) | Auto-generated registry reference for every tool, schema, toolset & access mode |
| [Cinema Design Rules & Rubric](docs/design-rules.md) | Typography hierarchy, safe zones, clamped optics & 7-criterion scoring |
| [Auto-Edit Strategies & Interchange](docs/edit-styles.md) | 6 strategies, BS.1770 loudness, 12 QA rules & OTIO/XML/FCPXML/EDL writers |
| [UXP Capability Matrix & Pairing](docs/uxp-capability-matrix.md) | L0–L5 parity ladder, 6-digit pairing & 2026–2028 migration timeline |
| [Blender 3D Bridge Guide](docs/blender.md) | Headless Cycles/EEVEE Next, PBR materials, physics & multi-pass EXR sync |
| [System Architecture](docs/architecture.md) | Multi-client Hub IPC, Protocol v2, zero-eval parser & security design |
| [Installation & Packaging](docs/installation.md) | Windows/macOS install, signing & [Troubleshooting](docs/troubleshooting.md) |
| [Limitations](docs/LIMITATIONS.md) | Known After Effects ExtendScript & modal constraints |

---

## 🗺️ Roadmap

- [x] **v1.0 – v1.4:** Core Bridge, 3D Scenes, Design Engine, Blender 3D Bridge, Protocol v2, Multi-Client Hub, Non-Blocking `aerender`, 12 Domain Toolsets
- [x] **v2.0 – v2.1:** Zero-Eval JSON, MCP ToolAnnotations, Native Audio PCM/FFT & SFX, Motion QA & Auto-Expose 3D, Auto-HDRI IBL, Preset Vault, CEP Control Room, Layered PSD/AI, 2.5D Parallax, Keylight + Light Wrap, Native Lottie Export
- [x] **v2.2.0:** 3-Tier Render Consent Gate + Panel Approve UI, Linear-to-sRGB Capture Calibration, Verify-After-Write & `ae_audit_comp`
- [x] **v2.3.0:** Cinema Design & Art-Direction Engine (20 Parametric Templates, Knuth–Plass Typesetter, 7-Criterion Rubric, Preview Budgets)
- [x] **v2.5.0:** Auto-Editing Pipeline (FFmpeg/`whisper.cpp`/Beat Tracker, 6 Strategies, 12-Rule Zero-Render QA, Chunked Assembly, 5 Pure-TS NLE Exporters)
- [x] **v2.6.0:** UXP Dual-Host Scaffold, Shared Protocol v2 Client, 6-Digit Pairing & Multi-Client Host Router
- [x] **v3.0.0:** Director Mode (`ae_direct`), Persistent Project Memory, Default-Enabled `design` & `edit` Toolsets, Full Toolchain `doctor`
- [ ] **Next:** Live AE Beta `27.1+` UXP L2–L5 parity expansion & real-time viewport preview streaming

---

## 🤝 Contributing & License

Contributions are welcome — please review [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

- **Core Server, Tools, CEP & UXP Panels:** [MIT License](LICENSE)
- **`/blender` Python Modules:** [GPL-3.0-or-later](blender/LICENSE) (links with Blender `bpy`)

<p align="center">
  <sub>Independent open-source developer tool. Not affiliated with, endorsed by, or sponsored by Adobe Inc. or the Blender Foundation.</sub>
</p>
