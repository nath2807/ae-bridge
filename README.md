<div align="center">

<img src="docs/media/hero-banner.svg" alt="AE Bridge v3.0 — AI Video Editor, Cinema Title Engine, and Adobe After Effects MCP Bridge" width="100%" />

<br/>

[![Version](https://img.shields.io/badge/release-v3.0.0-378ef0?style=for-the-badge)](CHANGELOG.md)
[![MCP Tools](https://img.shields.io/badge/MCP%20Tools-291%20Tools%20%7C%2015%20Toolsets-2d9d78?style=for-the-badge)](docs/tools.md)
[![Tests](https://img.shields.io/badge/Tests-400%20Passing-2d9d78?style=for-the-badge)](.github/workflows/ci.yml)
[![After Effects](https://img.shields.io/badge/After%20Effects-2024%E2%80%932027%2B-9999ff?style=for-the-badge)](#system-requirements)
[![Blender](https://img.shields.io/badge/Blender-4.2%2B%20%2F%205.x-EA7600?style=for-the-badge)](docs/blender.md)
[![License](https://img.shields.io/badge/License-MIT%20%2F%20GPL--3.0-64748b?style=for-the-badge)](#license--disclaimer)

<br/>

[**Workstation**](#-workstation-overview) · [**Why AE Bridge**](#-why-ae-bridge) · [**15 Toolsets**](#-15-domain-toolsets) · [**Architecture**](#-architecture) · [**Quick Start**](#-quick-start) · [**Prompts**](#-prompt-showcase) · [**Docs**](#-documentation)

</div>

---

**AE Bridge** is an open-source Model Context Protocol (MCP) server and dual-host Control Room (**CEP + UXP**) that transforms AI coding agents into full-stack **Adobe After Effects** video editors, broadcast title designers, and **Blender 3D** VFX compositors.

Give an agent a brief and a folder of raw footage: AE Bridge analyzes shots, speech, and beats locally, designs rubric-scored cinema typography, assembles beat-locked timelines, exports native **Premiere Pro / DaVinci Resolve / Final Cut Pro** projects, and guards every render behind human-in-the-loop panel approvals.

> [!IMPORTANT]
> **Zero Unconsented Renders by Design:** Every output render (`aerender`, AME, Render Queue, Blender) requires `confirm: true` **and** a live human click on **Approve Render** inside the After Effects Control Room (`apr_*` single-use tokens). Visual inspections run inside explicit, frame-capped **Preview Budgets** (`ae_request_preview_budget`), and every decision is audited in `~/.ae-bridge/render_consent.log`.

---

## 🖥️ Workstation Overview

<div align="center">
  <img src="docs/media/product-showcase.svg" alt="AE Bridge v3.0 Workstation Overview — Director Mode, Multi-Track CutPlan, and Dual-Host Control Room" width="100%" />
</div>

<br/>

| Pillar | What You Get Out of the Box | Entry Tools |
|---|---|---|
| 🎥 **Director Mode & Memory** | Brief + footage folder → multi-aspect deliverables (`16:9`, `9:16`, `1:1`, `4:5`) persisted in `~/.ae-bridge/projects/<id>/project.json` so you can iterate conversationally (*"15s shorter"*, *"swap opener to indieMinimal"*). | `ae_direct`, `ae_get_project_memory` |
| 🎨 **Cinema Design Engine** | 20 curated parametric JSON templates, Knuth–Plass balanced line wrapping, optical pair kerning, 3D lighting rigs, clamped optics (`protectText: true`), and a 7-criterion art-direction rubric (`>= 85`, 0 hard fails). | `ae_title_variants`, `ae_typeset`, `ae_design_audit`, `ae_art_direct_iterate` |
| ✂️ **Auto-Editing Pipeline** | Local FFmpeg/`ffprobe`/`whisper.cpp` workers, `±10 ms` sample-onset beat tracking, ITU-R BS.1770-4 loudness, 6 deterministic edit strategies, 12-rule zero-render Edit QA, chunked AE assembly, and **OTIO / Premiere XML / FCPXML / EDL / SRT** export. | `media_ingest`, `edit_plan_create`, `ae_assemble_edit`, `edit_export_interchange` |
| 🛡️ **Dual-Host CEP + UXP** | Concurrent **CEP** (`AE 2024–27.x`) + **UXP** (`AE Beta 27.1+`) panels over shared Protocol v2, 6-digit secure pairing (2-min TTL, 3-attempt lockout), `AE_BRIDGE_HOST_PREFERENCE=auto\|uxp\|cep`, and shared cross-panel approvals. | `ae_pair_host`, `ae_list_hosts`, `ae_host_selftest` |
| 🧊 **Blender 3D & Pro VFX** | Headless Cycles/EEVEE Next 3D scenes, 14 PBR materials, rigid-body physics, Poly Haven HDRIs, camera tracking sync, multi-pass EXR compositing, Keylight chroma key, light wrap, and zero-dependency Lottie JSON export. | `blender_render`, `ae_import_blender_render`, `ae_key_screen`, `ae_export_lottie` |

---

## ⚡ Why AE Bridge?

| Dimension | Raw LLM ExtendScript Snippets | **AE Bridge v3.0** |
|---|---|---|
| **Typography & Framing** | Guessed font sizes, clipped edges, generic glow/shadow stacks | **20 curated templates**, Knuth–Plass balancing, EBU R 95 & 9:16 safe zones, clamped optics, **7-criterion rubric** |
| **Video Editing** | Manual layer timing math, off-beat cuts, jump-cut artifacts | **6 edit strategies**, `±10 ms` beat lock, filler/pause cleanup, **12-rule zero-render QA**, native **OTIO / Premiere XML / FCPXML / EDL** |
| **Reliability & Verification** | Silent ExtendScript failures, frozen AE UI, broken expressions | **Verify-after-write** DOM readbacks, zero-render `ae_audit_comp` linter, busy heartbeat (`AE_BUSY`), non-blocking `aerender` |
| **Render Safety** | Accidental blocking renders or surprise overwrites | **3-tier consent gate**, in-panel **Approve Render** & **Preview Budgets**, `AE_BRIDGE_ALLOWED_DIRS` containment |
| **Security & Future-Proofing** | `eval()` JSON parsing, CEP-only dead end (Dec 2028) | **Zero-eval RFC 8259 parser**, loopback-only WS/HTTP, **dual-host CEP + UXP** with 6-digit pairing |

---

## 🧰 15 Domain Toolsets

AE Bridge organizes **291 MCP tools** across **15 canonical toolsets** (`AE_BRIDGE_TOOLSETS=all` or comma-separated list, plus `AE_BRIDGE_PROFILE=minimal|standard|blender|full`). Eleven core toolsets load automatically by default; four specialized domains are opt-in to keep agent context lean.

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

<details>
<summary><b>Browse All 20 Curated Cinema Title Templates (<code>server/templates/titles/</code>)</b></summary>

`prestigeDrama` · `epicTrailerMetal` · `neonNoir` · `indieMinimal` · `sciFiClinical` · `documentaryClean` · `lowerThirdPro` · `endCardSocial` · `chapterCard` · `countdownTimer` · `creditsRoll` · `horrorFlicker` · `logoSting` · `luxuryBrand` · `quoteKinetic` · `seriesOpener` · `sportsHype` · `techKeynote` · `thrillerFracture` · `youtubeIntro`

See [docs/design-rules.md](docs/design-rules.md) for the typography hierarchy, safe-area profiles, optical caps, and 7-criterion scoring rubric.

</details>

<details>
<summary><b>Browse All 6 Auto-Edit Strategies &amp; 12 Zero-Render QA Rules</b></summary>

- **Strategies:** `talkingHead` (filler/false-start/pause cleanup + 100%/112% punch-ins + B-roll + J-cuts + room tone), `musicMontage` (beat-locked energy-curve pacing), `trailer` (3-act accelerating curve), `socialShort` (9:16 hook + pattern interrupts), `interviewDoc` (L-cuts + documentary lower thirds), `highlightReel` (quality + `dHash` uniqueness).
- **12 Zero-Render QA Checks:** Flash frames (`< 4f`), unintended jump cuts, A1 dialogue gaps (`> 0.25s`), off-downbeat music ends, `< 20s` shot reuse, ASL bounds, caption CPS/lines/duration, V3 TitleSpec rubric, black/frozen clips, low-score clips (`< 40`), target duration `±5%`, and invalid transition overlaps.

See [docs/edit-styles.md](docs/edit-styles.md) for loudness targets (`-14` YouTube / `-23` Broadcast / `-16` Podcast / `-24` Cinema) and interchange specs.

</details>

<details>
<summary><b>CEP → UXP Dual-Host Migration Timeline (2026–2028)</b></summary>

| Window | Default Host | Status |
|---|---|---|
| **2026 (Now — v3.0)** | **CEP default**, UXP preview | Both connect concurrently; `auto` uses UXP for supported methods and falls back seamlessly to CEP. |
| **Q2 2027** | **UXP GA** | Adobe ships UXP GA for After Effects; `auto` prefers UXP natively. |
| **2028** | **UXP primary** | CEP enters maintenance-only mode. |
| **December 2028** | **UXP required** | Adobe disables CEP panels by default. |

See [docs/uxp-capability-matrix.md](docs/uxp-capability-matrix.md) for the L0–L5 parity ladder and UDT setup.

</details>

---

## 🏗️ Architecture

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

---

## 💻 System Requirements

- **Adobe After Effects:** 2024 or higher (`v24.0+` / `v25.0+` / `v27.0+`; AE Beta `27.1+` for live UXP)
- **Node.js:** `v20.0.0` or higher
- **FFmpeg / ffprobe:** Recommended for local shot, beat & loudness analysis (`winget install Gyan.FFmpeg` or `brew install ffmpeg`)
- **Blender (Optional):** `v4.2.0+` / `5.x` for headless photoreal 3D rendering
- **whisper.cpp (Optional):** Offline GPU speech-to-text (SRT/VTT fallback works without it)

---

## 🚀 Quick Start

```bash
# 1. Clone, install dependencies, and compile TypeScript
git clone https://github.com/nath2807/ae-bridge.git
cd ae-bridge
npm --prefix server install
npm --prefix server run build

# 2. Install the CEP panel (use --host uxp or --host all to stage the UXP bundle too)
node server/dist/cli.js install

# 3. Run full toolchain & live AE diagnostics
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
> Add `"env": { "AE_BRIDGE_TOOLSETS": "all" }` if you also want `3D`, `audio`, `blender`, and `gui` active alongside the 11 default toolsets.

</details>

---

## 💬 Prompt Showcase

<table>
<tr>
<td width="50%" valign="top">

**🎥 Director Mode (Brief → Multi-Aspect Cut)**
> *"Direct a 30s 16:9 launch montage and a 15s 9:16 Reels cut from `./footage` and `./score.wav` using an `epicTrailerMetal` opener for 'NATH', verify QA ≥ 85, and export Premiere XML."*

**Follow-up in a later session:**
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
