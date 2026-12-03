---
name: lower-third
description: Design, animate, QA, and package reusable broadcast lower-third graphics in After Effects using brand kits, custom Bezier shapes with Trim Paths, track-matted text reveals, named motion curves, Essential Graphics controls (including AE 18.0+ media replacement), and MOGRT export.
---

# Lower Third Workflow

Use this workflow to build a broadcast-ready, brand-consistent lower third—either rapidly via `ae_create_lower_third` or custom-authored with vector shapes, Trim Paths, track mattes, and Essential Graphics packaging for Premiere Pro (`.mogrt`).

---

## Required Toolsets

Set `AE_BRIDGE_TOOLSETS` to include:

```
AE_BRIDGE_TOOLSETS=core,project,layers,text,shapes,animation,render,qa
```

*(All eight toolsets are included in `DEFAULT_TOOLSETS`. Add `effects` if applying an `.ffx` animation preset for Layer Styles via `ae_apply_preset`. Always run `list_toolsets` first to confirm required toolsets are active.)*

---

## Tools in Order

### 1. Pre-Flight Connectivity & Brand/Style Discovery
- `ae_bridge_status` `{}` — confirm `connected: true` and check AE version (note AE 17.0.1+ for dropdown items, AE 18.0+ for Essential Graphics media replacement, AE 22.0+ for Essential Properties inspection/alternate source, AE 23.0+ for arbitrary track mattes, AE 24.0+ for `ae_list_fonts`).
- `list_toolsets` `{}` — confirm `core`, `project`, `layers`, `text`, `shapes`, `animation`, `render`, and `qa` are enabled.
- `ae_get_brand_kit` `{}` — inspect active brand palette, typography, and safe accent colors.
- `ae_list_styles` `{}` — inspect built-in style presets if no custom brand kit is configured.
- *(AE 24.0+)* `ae_list_fonts` `{ "search": "<BrandFont>", "limit": 20 }` — verify exact PostScript font names installed on the machine before creating text layers.
- `ae_checkpoint` `{ "label": "before_lower_third" }` — snapshot the project before authoring.

### 2. Build the Lower Third (Fast Path vs. Custom Vector Path)
Choose one of the two supported build paths:

- **Option A — Rapid Broadcast Lower Third (`ae_create_lower_third`)**:
  - Call `ae_create_lower_third` with `name` (primary speaker name), `title` (secondary role), `style` (`"bar"`, `"minimal"`, `"boxed"`, `"modern"`, `"line"`), `accentColor`, `primaryColor`, `secondaryColor`, `plateColor`, `plateOpacity` (0–100), `position` (`[x, y]`, e.g. `[260, 880]` inside 1080p title-safe), `width`, `height`, `duration`, `frameRate`, `animate: true`, and optional `compRef` (or `compName` for a standalone lower-third comp).

- **Option B — Custom Vector + Trim Paths + Track-Matted Text Reveal**:
  1. Create or target a comp: `ae_create_comp` `{ name: "LowerThird_Master", width: 1920, height: 1080, duration: 6, frameRate: 30 }`.
  2. Draw the accent bar or custom geometric plate: `ae_add_shape_path`
     - Key params: `compRef`, `name` (e.g. `"Accent_Line"`), `groupName` (`"Bar"`), `vertices` (`[[0, -40], [0, 40]]`), `closed`, `fill` (`{ color, opacity }`), `stroke` (`{ color, width, lineCap: "round", lineJoin: "round" }`).
  3. Add procedural draw-on animation operator: `ae_add_shape_operator`
     - Key params: `compRef`, `layerRef`, `groupName` (optional), `operator: "trim"`, `settings: { start: 0, end: 100, offset: 0, trimMultipleShapes: "simultaneously" }`. (Use `operator: "roundCorners"` with `settings: { radius: 8 }` for rounded backing plates.)
  4. Add primary name and secondary role text layers: `ae_add_text`
     - Key params: `compRef`, `text`, `font` (verified PostScript name), `fontSize` (e.g. `52` for name, `32` for role—never `< 24px` at 1080p), `fillColor`, `justification: "left"`, `position`, `tracking`, optional `boxSize` (`[width, height]`).
  5. Refine typography without recreating layers: `ae_update_text` (`fontSize`, `tracking`, `leading`, `fillColor`, `allCaps` on AE 24.0+).
  6. Add a reveal matte shape (`ae_add_shape` or `ae_add_shape_path`) or layer mask (`ae_add_mask`) and attach it cleanly to the text layer: `ae_set_track_matte`
     - Key params: `compRef`, `layerRef` (text layer), `matteType: "ALPHA"`, `matteLayerRef` (the reveal matte shape layer).

### 3. Animate Intro, Hold & Outro with Named Motion Curves
Never leave keyframes linear:
- Keyframe Trim Paths (`End` 0 → 100 → 0), plate scale/position, and text reveal slides using `ae_add_keyframes`.
- Apply broadcast easing to every animated property: `ae_apply_motion_curve`
  - Key params: `compRef`, `layerRef`, `path` (e.g. `"position"`, `"scale"`, or `["Contents", "Bar", "Trim Paths 1", "End"]`), `curve` (`"expoOut"` or `"quintOut"` for crisp entrances; `"smooth"` or `"expoInOut"` for transitions).
- *(Optional controls)* Add master color/style controls via `ae_add_expression_control` (e.g. `type: "color"`, `type: "slider"`, or `type: "dropdown"` with `items: ["Left", "Right"]` on AE 17.0.1+) and bind properties with `ae_link_property` or `ae_set_expression`.

### 4. Visual & Readability QA Before Packaging
Verify title-safe alignment, legibility, contrast, and clean alpha framing:
- `ae_qa_check` `{ compRef, checkTimes: [0.3, 1.5, 3.0, 5.5], expectedResolution: [1920, 1080], includePreview: true }`
  - Check for `title-safe` violations (must stay within 10% margins on 1920x1080: `x >= 192`, `y <= 972`), tiny text (`< 24px`), low contrast (`< 3:1`), overlapping text, and missing fonts.
- `ae_preview_frame` `{ compRef, time: 1.5, maxWidth: 960 }` — visually inspect the settled hold frame (and sample `time: 0.3` / `5.5` for intro/outro wipe cleanliness).
- `ae_measure_frame` `{ compRef, time: 1.5 }` — verify exposure, RMS contrast, and sharpness on the hold frame.

### 5. Expose Essential Graphics Controls & Media Replacement
Make the lower third reusable in Premiere Pro and nested AE comps:
- Expose editable text, brand colors, and animation sliders: `ae_add_to_essential_graphics`
  - Key params: `compRef`, `layerRef`, `path` (e.g. `["Text", "Source Text"]`), `label` (`"Speaker Name"`), and `templateName` (AE 15.0+, sets `comp.motionGraphicsTemplateName` on the first call, e.g. `"Broadcast Lower Third v1"`).
- *(AE 18.0+ optional avatar/logo slot)* Expose an `AVLayer` as a Media Replacement dropzone: `ae_add_to_essential_graphics`
  - Key params: `compRef`, `layerRef` (target `AVLayer`), `mediaReplacement: true` (or omit `path`), `label: "Speaker Logo"`.
- *(Optional AE 22.0+ nested-comp verification)* When placing the lower-third comp into a master edit, inspect and override instances via `ae_list_essential_properties` and `ae_set_essential_property`.

### 6. Save & Export `.mogrt` Template
- `ae_save_project` `{}` — preserve the master `.aep`.
- `ae_export_mogrt` `{ compRef, outputPath: "<allowedDir>/LowerThird_Master.mogrt" }` — packages the comp and Essential Graphics controls into a Premiere Pro `.mogrt` file (path validated against `AE_BRIDGE_ALLOWED_DIRS` when configured).

---

## Checks to Run

| Stage | Tool | What to Verify |
|---|---|---|
| **Pre-flight** | `ae_bridge_status`, `list_toolsets`, `ae_get_brand_kit`, `ae_list_fonts` | Bridge live, required toolsets active, brand hex colors loaded, target font PostScript name confirmed installed. |
| **Mid-workflow** | `ae_describe_property_tree`, `ae_list_layers` | Exact Trim Paths / Text property paths verified (never guessed); track matte layer references valid for the host AE version. |
| **Final QA** | `ae_qa_check`, `ae_preview_frame`, `ae_measure_frame`, `ae_lint_expressions` | Zero `title-safe` / `action-safe` violations, contrast >= 3:1, font size >= 24px, zero expression errors on any control rig, `.mogrt` exported cleanly to an allowed path. |

---

## Common Failure Modes & Recovery

1. **Attempting to Create New Layer Styles Programmatically (Non-Scriptable AE Limitation)**:
   - *Cause*: Per `docs/LIMITATIONS.md` §9, calling `addProperty()` on `"ADBE Layer Styles"` throws in ExtendScript. `ae_set_layer_style` can only modify styles **already present** on a layer.
   - *Recovery*: Do **not** fake a Layer Style with an unrelated effect if render order matters. Apply a pre-authored `.ffx` preset containing the desired Drop Shadow/Stroke Layer Style via `ae_apply_preset` (requires `effects` toolset; path must be `.ffx` inside `AE_BRIDGE_ALLOWED_DIRS`), then tune parameters with `ae_set_layer_style`.
2. **Essential Graphics Media Replacement Fails on AE < 18.0**:
   - *Cause*: `AVLayer.addToMotionGraphicsTemplateAs` requires AE 18.0+ (`ae_add_to_essential_graphics` returns `unsupported in AE <version>`). Similarly, `templateName` requires AE 15.0+, and `ae_list_essential_properties` / `ae_set_essential_property` alternate sources require AE 22.0+.
   - *Recovery*: Check the AE version reported by `ae_bridge_status`; omit `mediaReplacement` on AE < 18.0 and expose only property controls (Source Text, Color, Slider).
3. **Track Matte Rejected on AE < 23.0**:
   - *Cause*: Selectable non-adjacent track mattes require AE 23.0+.
   - *Recovery*: Place each reveal matte shape layer directly above its text layer (`ae_reorder_layer`), then call `ae_set_track_matte` with `matteType: "ALPHA"`.
4. **Dropdown Control `items` Fails or Contains `|`**:
   - *Cause*: `ae_set_dropdown_items` / `ae_add_expression_control` with `items` requires AE 17.0.1+, non-empty unique strings, and forbids the `|` delimiter.
   - *Recovery*: Sanitize option strings (remove `|`, deduplicate) or fall back to a numeric slider control on AE < 17.0.1.
5. **Text Clipped or Fails Contrast Check Against Bright Footage**:
   - *Cause*: White text over transparent background or low-opacity plate drops below 3:1 contrast in `ae_qa_check`.
   - *Recovery*: Add or darken the backing plate (`plateColor` / `plateOpacity >= 85`) or add a subtle gradient scrim behind the lower third, then re-run `ae_qa_check` and `ae_preview_frame`.
6. **`ae_export_mogrt` Rejected by `AE_BRIDGE_ALLOWED_DIRS` or Missing Controls**:
   - *Cause*: Output path falls outside `AE_BRIDGE_ALLOWED_DIRS`, or no properties were added to Essential Graphics before exporting.
   - *Recovery*: Confirm at least one control was added via `ae_add_to_essential_graphics` and choose an `outputPath` inside an allowed directory.
7. **Destructive Cleanup Safety (`confirm: true`) & 1-Based Indexing**:
   - Removing experimental masks (`ae_remove_mask`) requires `confirm: true`. Layer indices, mask indices, and dropdown menu indices are all **1-based**.
