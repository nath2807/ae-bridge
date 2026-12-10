---
name: render-deliverables
description: Pre-flight quality assurance, color space/depth verification, expression and optical auditing, Render Queue management, AE_BRIDGE_ALLOWED_DIRS path compliance, and safe non-blocking deliverable rendering (aerender, AME batch, GIF, and MOGRT) in After Effects.
---

# Render Deliverables Workflow

Use this workflow to take approved compositions through rigorous pre-flight QA, color/bit-depth verification, quality-mode switching, Render Queue housekeeping, and safe, non-blocking final export.

---

## Required Toolsets

Set `AE_BRIDGE_TOOLSETS` to include:

```
AE_BRIDGE_TOOLSETS=core,project,qa,render
```

*(All four toolsets are included in `DEFAULT_TOOLSETS`. Always call `list_toolsets` first to verify `core`, `project`, `qa`, and `render` are enabled before starting a delivery run.)*

---

## Tools in Order

### 1. Pre-Flight Connectivity, Project State & Backup
- `ae_bridge_status` `{}` — verify `connected: true` and AE version.
- `list_toolsets` `{}` — verify `core`, `project`, `qa`, and `render` are active.
- `ae_project_status` `{}` — verify project path, dirty flag, and composition counts.
- `ae_checkpoint` `{ "label": "pre_final_render" }` — save a safety snapshot before switching quality modes or modifying the Render Queue.

### 2. Verify Color Management & Asset Integrity
- `ae_get_project_color_settings` `{ "includeProfiles": false }`
  - Verify `bitsPerChannel` (`8`, `16`, or `32`), `workingSpace` (e.g. `Rec.709 Gamma 2.4` or `sRGB IEC61966-2.1`), `linearizeWorkingSpace`, and `linearBlending` match the delivery spec.
  - If adjustments are required, update via `ae_set_project_color_settings` (pass `includeProfiles: true` on `ae_get_project_color_settings` first to list exact profile names).
- `ae_audit_missing_assets` `{ "includeUsedIn": true }` — confirm zero missing footage (and zero missing/substituted fonts on AE 24.0+).

### 3. Pre-Flight QA, Expression Lint & Optical Check
Audit every deliverable comp before touching the Render Queue:
- `ae_lint_expressions` `{ "compRef": { "compName": "<Comp>" }, "scope": "comp" }` — confirm `errorCount: 0` (catches active and AE auto-disabled broken expressions).
- `ae_qa_check`
  - Key params: `compRef`, `checkTimes: 6`, `expectedFps` (e.g. `24`, `29.97`, `30`, `60`), `expectedResolution` (e.g. `[1920, 1080]` or `[3840, 2160]`), `includePreview: true`.
  - Confirm zero `delivery` errors (square `pixelAspect === 1`, full `resolutionFactor === [1, 1]`, matching FPS & resolution), zero `action-safe` / `title-safe` violations, zero `font` warnings (AE 24.0+), and zero missing footage.
- `ae_measure_comp` `{ "compRef": { "compName": "<Comp>" }, "sampleCount": 5 }` — confirm no blown highlights (`whitePercent > 20%`), crushed black frames (`blackPercent > 80%`), extreme low contrast, or high temporal flicker variance.

### 4. Switch to Final Quality Mode & Save Project
- `ae_set_quality_mode` `{ "mode": "final" }`
  - Switches to deep color (16/32bpc), linear blending, full resolution (`[1, 1]`), and motion blur enabled with broadcast shutter settings (`180°` angle, `-90°` phase, `16` samples).
  - *(Verify with `ae_get_project_color_settings` afterward if your delivery requires a specific bit depth like 16bpc vs 32bpc.)*
- `ae_save_project` `{}` — **mandatory before `ae_render_job_start`** so headless `aerender` renders the exact saved `.aep` with final quality settings enabled.

### 5. Inspect Templates & Manage the AE Render Queue
- `ae_list_output_templates` `{}` — list available Render Settings templates, Output Module templates, and `ae-bridge` preset mappings (`mp4High`, `mp4Web`, `prores422`, `proresProxy`, `prores4444Alpha`, `pngSequence`, `pngAlphaSequence`, `wav`).
- `ae_list_render_queue` `{}` — inspect current queue state (`rendering`, `canQueueInAME`, `numItems`, and each 1-based item's `status`, `render`, `templates`, and `outputModules`).
- Manage queue items cleanly with `ae_manage_render_queue`:
  - **Clean finished items** (**destructive gate — requires `confirm: true`**): `{ "action": "clear", "doneOnly": true, "confirm": true }` (or `doneOnly: false` to clear the entire queue).
  - **Remove specific items** (**destructive gate — requires `confirm: true`**): `{ "action": "remove", "itemIndices": [1, 2], "confirm": true }`.
  - **Stop an active render** (**destructive gate — requires `confirm: true`**): `{ "action": "stop", "confirm": true }`.
  - **Pause/resume**: `{ "action": "pause", "paused": true | false }`.
  - **Toggle queued flag**: `{ "action": "setQueued", "itemIndex": 1, "queued": true }`.
  - **Apply templates & output path**: `{ "action": "applyTemplates", "itemIndex": 1, "outputModuleIndex": 1, "renderSettingsTemplate": "Best Settings", "outputModuleTemplate": "Lossless", "outputPath": "<allowedDir>/Master.mov", "postRenderAction": "NONE" }`.
  - **Send queued items to AME**: `{ "action": "queueInAME", "renderImmediately": false }` *(check `canQueueInAME: true` first)*.
  - *(Optional)* Save a reusable Output Module template via `ae_save_output_template` `{ itemIndex: 1, outputModuleIndex: 1, templateName: "Client_ProRes422" }`.

### 6. Execute Non-Blocking Export(s)
Always ensure every `outputPath` complies with **`AE_BRIDGE_ALLOWED_DIRS`** path rules (see below):
- **Recommended — Headless `aerender` background job (non-blocking, frame-by-frame progress)**:
  1. `ae_render_job_start` `{ compRef, outputPath: "<allowedDir>/Master_Final.mp4", preset: "mp4High", renderSettingsTemplate?: "Best Settings", outputTemplate?: "..." }`
  2. Poll `ae_render_job_status` `{ jobId }` (or `ae_render_job_list` `{}`) until `status: "completed"`.
  3. *(To abort a runaway job: `ae_render_job_cancel` `{ jobId }` — destructive, terminates the `aerender` process.)*
- **Multi-comp batch export via AME**:
  - `ae_batch_render` `{ "items": [{ "compRef": { "compName": "Master_16x9" }, "preset": "prores422", "fileName": "Master_16x9.mov" }, { "compRef": { "compName": "Master_9x16" }, "preset": "mp4High", "fileName": "Master_9x16.mp4" }], "mode": "ame" }`
  - Monitor output file completion on disk with `ae_render_status` `{ outputPath }`.
- **Animated GIF review deliverable**:
  - `ae_export_gif` `{ compRef, fps: 15, width: 720, outputPath: "<allowedDir>/Preview.gif" }` *(caps sampling to 10s work area/duration; falls back to PNG sequence if `sharp` lacks animated GIF encoding)*.
- **Premiere Pro template deliverable**:
  - `ae_export_mogrt` `{ compRef, outputPath: "<allowedDir>/Package.mogrt" }`.
- **High-res still frame / thumbnail**:
  - `ae_export_frame` `{ compRef, time: 2.0, format: "png", outputPath: "<allowedDir>/Thumbnail.png" }`.

---

## Three-Tier Consent Governance (v2.3–v3.0)

`ae-bridge` enforces server-side consent across every rendering, previewing, and local media analysis entry point (logged to `~/.ae-bridge/render_consent.log`):
- **Tier A — Output Renders (`AE_BRIDGE_RENDER_CONSENT=required` default):** Requires `confirm: true` **and** a one-time human click on **Approve Render** in either the CEP or UXP Control Room panel (`apr_*` token, 10-minute TTL).
- **Tier B — Visual Previews:** Single captures require `confirm: true`, or request a scoped frame budget via `ae_request_preview_budget` (`bgt_*` token, tracked live in the panel budget chip) for iterative QA.
- **Tier C — Read-Only Media Analysis (`AE_BRIDGE_ANALYSIS_CONSENT=session` default):** One session approval covers read-only `ffprobe`/FFmpeg/`whisper.cpp` indexing into `~/.ae-bridge/media-index/` without unlocking output renders.

---

## `AE_BRIDGE_ALLOWED_DIRS` Path Rules

When the `AE_BRIDGE_ALLOWED_DIRS` environment variable is set (path-delimiter-separated allowed root directories), `ae-bridge` validates **all** output paths before calling AE, creating directories, or spawning `aerender`:
- Enforced on: `ae_render`, `ae_render_job_start`, `ae_batch_render`, `ae_export_frame`, `ae_export_gif`, `ae_export_mogrt`, `ae_render_mogrt`, and `ae_manage_render_queue` (`action: "applyTemplates"` with `outputPath`).
- **Blocked**: paths outside the configured roots, `..` traversal attempts, and symlinks resolving outside an allowed root.
- **Default render directory caveat**: If `outputPath` is omitted, tools default to `~/Videos/ae-bridge-renders`. If `AE_BRIDGE_ALLOWED_DIRS` is configured and does **not** include `~/Videos/ae-bridge-renders`, omitting `outputPath` will be rejected—always pass an explicit `outputPath` inside an allowed root.

---

## Checks to Run

| Stage | Tool | What to Verify |
|---|---|---|
| **Pre-flight** | `ae_bridge_status`, `list_toolsets`, `ae_get_project_color_settings`, `ae_audit_missing_assets` | Bridge connected, required toolsets active, color depth/working space matches spec, zero missing footage/fonts, checkpoint saved. |
| **Comp QA** | `ae_lint_expressions`, `ae_qa_check`, `ae_measure_comp` | Zero expression errors, `expectedFps`/`expectedResolution` match, `pixelAspect === 1`, `resolutionFactor === [1, 1]`, action-safe/title-safe clean, optical exposure/contrast stable. |
| **Post-export** | `ae_render_job_status` / `ae_render_status`, `ae_list_render_queue` | Job reaches `completed` (or file stops growing with non-zero byte size), expected deliverable files exist at allowed paths, queue left clean. |

---

## Common Failure Modes & Recovery

1. **Headless `aerender` Renders Outdated Version or Fails on Unsaved Project**:
   - *Cause*: `ae_render_job_start` spawns `aerender` against the `.aep` on disk. Unsaved changes—including `ae_set_quality_mode({ mode: "final" })`—are invisible to `aerender` until saved.
   - *Recovery*: Always call `ae_save_project` immediately before `ae_render_job_start`.
2. **`AE_BRIDGE_ALLOWED_DIRS` Path Validation Error**:
   - *Cause*: Explicit `outputPath` (or default `~/Videos/ae-bridge-renders` when omitted) is outside the configured allowed roots, or resolves through a symlink outside the root.
   - *Recovery*: Pass an explicit canonical `outputPath` inside one of the directories listed in `AE_BRIDGE_ALLOWED_DIRS`.
3. **Destructive Gate Error on `ae_manage_render_queue`**:
   - *Cause*: `action: "remove"`, `"clear"`, or `"stop"` was called without `confirm: true`.
   - *Recovery*: Inspect `ae_list_render_queue` first to confirm item indices/statuses (1-based), then call with `confirm: true`.
4. **`queueInAME` Fails (`canQueueInAME: false`)**:
   - *Cause*: Adobe Media Encoder is not installed/compatible, or no Render Queue items are currently queued (`status: "QUEUED"` and `render: true`).
   - *Recovery*: Check `ae_list_render_queue`. If items exist but are unchecked, call `ae_manage_render_queue({ action: "setQueued", itemIndex: 1, queued: true })`. If AME is unavailable, use `ae_render_job_start` (`aerender`) instead.
5. **Non-Queueable Item Status Error on `setQueued`**:
   - *Cause*: After Effects forbids toggling `rqItem.render` on items already in `DONE`, `USER_STOPPED`, `ERR_STOPPED`, or `RENDERING` status.
   - *Recovery*: Clear finished items (`ae_manage_render_queue` with `action: "clear", doneOnly: true, confirm: true`) or re-queue via `ae_render` / `ae_render_job_start`.
6. **GIF Export Returns PNG Sequence Fallback**:
   - *Cause*: `ae_export_gif` samples up to 10s of the work area and compiles via `sharp`; if libvips was built without animated GIF write support, it returns `exported: false` with `framesDirectory`.
   - *Recovery*: Import the PNG sequence from `framesDirectory` or queue an AME Animated GIF preset.
7. **Unreadable `CUSTOM_VALUE` Effects & Modal Dialog Timeouts**:
   - *Cause*: Per `docs/LIMITATIONS.md` §8, custom-UI effect properties (Levels histograms, Curves splines) return `unreadable: true` and cannot be edited numerically; modal AE dialogs (Save, Missing Fonts, Render Queue warnings) block WebSocket calls.
   - *Recovery*: Keep curve/histogram grades in pre-authored `.ffx` presets or `.cube` LUTs, resolve missing assets/fonts before rendering, and ensure no modal dialog is open in After Effects before invoking render tools.
