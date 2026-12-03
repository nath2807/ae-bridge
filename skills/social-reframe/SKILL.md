---
name: social-reframe
description: Adapt a 16:9 After Effects master composition into 9:16 (Reels/Shorts/TikTok), 1:1, and 4:5 social aspect-ratio variants with safe-zone adjustments, masks/track mattes, typography reflow, visual diff QA, and non-blocking background rendering.
---

# Social Reframe Workflow

Use this workflow to adapt an existing 16:9 master composition into channel-ready social variants (`9:16`, `1:1`, `4:5`) without breaking the master timeline, clipping typography, or violating platform action-safe / title-safe boundaries.

---

## Required Toolsets

Set `AE_BRIDGE_TOOLSETS` to include:

```
AE_BRIDGE_TOOLSETS=core,project,layers,shapes,text,qa,render
```

*(All seven toolsets are included in `DEFAULT_TOOLSETS`. Always call `list_toolsets` first to verify that `project`, `layers`, `shapes`, `text`, `qa`, and `render` are enabled in the current session—especially if the user started with a restricted `AE_BRIDGE_TOOLSETS` or `AE_BRIDGE_PROFILE=minimal`.)*

---

## Tools in Order

### 1. Pre-Flight Connectivity & Toolset Check
Verify AE Bridge connectivity and active toolsets before mutating anything:
- `ae_bridge_status` `{}` — confirm `connected: true` and note the AE version (needed for AE 23.0+ track mattes and AE 24.0+ font checks).
- `list_toolsets` `{}` — confirm `core`, `project`, `layers`, `shapes`, `text`, `qa`, and `render` are enabled.

### 2. Checkpoint the Project & Inspect the Master Comp
Always protect the master `.aep` before creating or editing variants:
- `ae_checkpoint` `{ "label": "before_social_reframe" }` — creates a timestamped backup copy while keeping the original project active.
- `ae_get_comp` `{ "compRef": { "compName": "<MasterComp>" } }` — record master `width`, `height`, `frameRate`, `duration`, `resolutionFactor`, and layer list.
- `ae_list_layers` `{ "compRef": { "compName": "<MasterComp>" } }` — inspect existing stacking order (1-based indices), parenting, and any active `trackMatteType` / `trackMatteLayerIndex`.

### 3. Generate Aspect-Ratio Variant Composition(s)
Choose single-format or batch multi-platform generation:
- **Single variant**: `ae_create_format_variant`
  - Key params: `compRef`, `aspect` (`"9:16"`, `"1:1"`, `"4:5"`, `"16:9"`, `"4:3"`, `"21:9"`), `method` (`"smartReframe"` default, `"fitBlurBackground"`, `"fit"`, or `"fill"`), optional `resolution` (`[width, height]`), optional `name`.
- **Full social suite**: `ae_create_all_social_variants`
  - Key params: `compRef`, `platforms` (subset of `["youtube", "shorts", "reels", "tiktok", "instagramFeed", "instagramPortrait", "x", "linkedin"]`), `method` (`"smartReframe"` recommended for motion graphics; `"fitBlurBackground"` for letterboxed footage).

### 4. Reframe Hero Footage, Masks & Track Mattes per Variant
For each generated variant comp, adjust framing so subjects stay centered and clean:
- **Fit or fill footage/background layers**: `ae_fit_layer`
  - Key params: `compRef`, `layerRef` (`{ "layerIndex": 1 }` or `{ "layerName": "..." }`), `mode` (`"fill"` for full-bleed backgrounds, `"fit"` to preserve aspect ratio without cropping).
- **Fine-tune subject framing**: `ae_set_transform` to reposition/scale hero layers (`position`, `scale`, `anchorPoint`) within the new canvas.
- **Crop or vignette with masks**: `ae_add_mask` (or `ae_update_mask` on existing masks)
  - Key params: `compRef`, `layerRef`, `shapeType` (`"rectangle"`, `"ellipse"`, or `"path"`), `bounds` (`{ x, y, width, height }`), `maskMode` (`"ADD"`, `"SUBTRACT"`, `"INTERSECT"`, etc.), `feather`, `expansion`, `inverted`.
  - **Destructive gate**: if removing an unwanted mask, call `ae_remove_mask` with **`confirm: true`** (`{ compRef, layerRef, maskRef, confirm: true }`).
- **Preserve or rebuild matte reveals**: `ae_set_track_matte`
  - Key params: `compRef`, `layerRef`, `matteType` (`"ALPHA"`, `"ALPHA_INVERTED"`, `"LUMA"`, `"LUMA_INVERTED"`, or `"NONE"`), `matteLayerRef` (arbitrary layer in AE 23.0+; layer immediately above in AE < 23.0).

### 5. Reflow & Resize Typography for Narrower Canvases
16:9 headlines routinely overflow or clip on 9:16 and 4:5 canvases:
- Inspect current text styling: `ae_get_text_document` `{ compRef, layerRef }`.
- Reflow without recreating the layer: `ae_update_text`
  - Key params: `compRef`, `layerRef`, `text` (insert `\r` line breaks if needed), `fontSize` (keep >= 24px at 1080p), `leading`, `tracking`, `justification` (`"center"` works best for 9:16), and `boxTextSize` (`[width, height]`, box text layers only).
- Verify exact composition-space bounding boxes: `ae_get_layer_bounds` `{ compRef, time }`.

### 6. Run Layout, Safe-Zone & Visual Diff QA
Audit every variant before rendering:
- **Automated QA**: `ae_qa_check`
  - Key params: `compRef`, `checkTimes` (e.g. `6` or explicit timestamps `[0.5, 2.0, 4.5]`), `expectedFps`, `expectedResolution` (e.g. `[1080, 1920]` for 9:16, `[1080, 1080]` for 1:1, `[1080, 1350]` for 4:5), `includePreview: true`.
  - Verify zero `action-safe` (90% / 5% inset) and `title-safe` (80% / 10% inset) violations, zero text overlaps, and zero missing footage/fonts.
- **Multi-frame strip inspection**: `ae_contact_sheet` `{ compRef, count: 6, columns: 3, maxWidth: 1600 }` to visually verify motion across intro, mid, and outro frames.
- **Before/after or cross-comp pixel comparison**: `ae_compare_frames`
  - Key params: `(timeA, timeB, compRef)` to verify animation movement vs static holds, or `(compRefA, compRefB, timeA, timeB, includeDiffImage: true, diffImageMode: "sideBySide")` to compare master vs variant framing side by side.

### 7. Save Project & Launch Non-Blocking Background Renders
- Save the `.aep` first so headless `aerender` sees all variant comps: `ae_save_project` `{}`.
- Start headless render job(s) without blocking AE: `ae_render_job_start`
  - Key params: `compRef` (or `compName`), `outputPath` (must be within `AE_BRIDGE_ALLOWED_DIRS` if configured), `preset` (`"mp4High"` or `"mp4Web"` for social).
- Poll progress asynchronously: `ae_render_job_status` `{ jobId }` until `status: "completed"`.
- *(Alternative for AME multi-comp queueing: `ae_batch_render` with `mode: "ame"`.)*

---

## Checks to Run

| Stage | Tool | What to Verify |
|---|---|---|
| **Pre-flight** | `ae_bridge_status`, `list_toolsets`, `ae_get_comp` | Bridge connected, all 7 toolsets active, master dimensions/fps/layer count recorded, checkpoint saved (`ae_checkpoint`). |
| **Mid-workflow** | `ae_get_layer_bounds`, `ae_list_layers` | No text or logo bounding box exceeds `[0.10*W, 0.90*W]` / `[0.10*H, 0.90*H]` title-safe bounds; track mattes point to intended layers. |
| **Final QA** | `ae_qa_check`, `ae_contact_sheet`, `ae_compare_frames` | Zero `title-safe` / `action-safe` violations, `expectedResolution` and `expectedFps` match delivery spec, no clipped/overlapping text, visual framing verified across time via contact sheet and side-by-side comparison. |

---

## Common Failure Modes & Recovery

1. **AE < 23.0 Track Matte Error (`unsupported in AE <version>`)**:
   - *Cause*: Arbitrary `matteLayerRef` requires AE 23.0+ (`layer.setTrackMatte`).
   - *Recovery*: Use `ae_reorder_layer` to move the matte layer directly above the target layer (index `targetIndex - 1`), then call `ae_set_track_matte` without a non-adjacent reference.
2. **Platform UI Overlays Obscuring 9:16 Edges**:
   - *Cause*: Reels/TikTok/Shorts place captions, handles, and buttons in the bottom ~20% and right ~15% of 9:16 frames—stricter than standard 80% broadcast title-safe.
   - *Recovery*: Inspect `ae_get_layer_bounds` and `ae_contact_sheet`, then nudge lower text upward (`y < 0.78 * height`) and keep right-side elements inside `0.85 * width`.
3. **Updating `boxTextSize` Fails on Point Text**:
   - *Cause*: `ae_update_text` rejects `boxTextSize` when `boxText === false`.
   - *Recovery*: Check `ae_get_text_document` first. For point text, insert explicit line breaks (`\r`) and adjust `fontSize` instead of `boxTextSize`, or recreate as paragraph text using `ae_add_text` with `boxSize: [w, h]`.
4. **No Automated Subject Tracking (Non-Scriptable AE Limitation)**:
   - *Cause*: Per `docs/LIMITATIONS.md`, After Effects does **not** expose ExtendScript APIs to run 2D Motion Tracker, Mask Tracker, Roto Brush, or 3D Camera Tracker analysis. Never fake subject tracking with guessed linear keyframes.
   - *Recovery*: Use `ae_create_format_variant` (`smartReframe` or `fitBlurBackground`) for deterministic framing, or ask the user to run AE's interactive tracker / Premiere Auto Reframe for fast-moving handheld footage, then adjust the resulting keyframes.
5. **`AE_BRIDGE_ALLOWED_DIRS` Path Rejection**:
   - *Cause*: `ae_render_job_start`, `ae_batch_render`, or `ae_compare_frames` (`imagePathA`/`imagePathB`) was given a path outside `AE_BRIDGE_ALLOWED_DIRS` (or containing `..` / symlink escapes).
   - *Recovery*: Write renders and read comparison images strictly inside an allowed directory root.
6. **Stale `aerender` Output (Missing Variant Comps)**:
   - *Cause*: `ae_render_job_start` launches `aerender` against the `.aep` on disk; unsaved variant comps do not exist on disk yet.
   - *Recovery*: Always call `ae_save_project` immediately before `ae_render_job_start`.
7. **1-Based Layer & Mask Indexing + Modal Dialogs**:
   - Layers and masks in AE are **1-based** (`layerIndex: 1`, `maskIndex: 1`). If any call times out, verify no modal dialog (Save, Missing Fonts, Preferences) is blocking the AE UI.
