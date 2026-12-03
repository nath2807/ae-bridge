---
name: kinetic-text
description: Create beat-synced or speech-captioned kinetic typography in After Effects using AE 24.0+ font discovery, audio transcription, kinetic captions, box text, text animators (range/wiggly/expression), character-range styling, text-on-path, beat markers, audio ducking, finish pass, and optical QA.
---

# Kinetic Text Workflow

Use this workflow to build high-energy, beat-synced or voiceover-driven kinetic typography compositions—from font verification and transcript/beat timing through text animators, per-character emphasis, motion choreography, finishing pass, and optical temporal QA.

---

## Required Toolsets

Set `AE_BRIDGE_TOOLSETS` to include:

```
AE_BRIDGE_TOOLSETS=core,project,layers,text,shapes,effects,animation,audio,qa
```

> **Important**: The `audio` toolset is **NOT** enabled in `DEFAULT_TOOLSETS`! Always call `list_toolsets` at the start of the session to verify `audio` is enabled (e.g., via `AE_BRIDGE_TOOLSETS=core,project,layers,text,shapes,effects,animation,audio,qa` or `AE_BRIDGE_TOOLSETS=all`). Without `audio`, `ae_detect_beats`, `ae_list_markers`, and `ae_duck_audio` will not be available.

---

## Tools in Order

### 1. Pre-Flight Connectivity, Toolsets & Font Discovery
- `ae_bridge_status` `{}` — confirm `connected: true` and note AE version (AE 24.0+ required for `ae_list_fonts`; AE 24.2+/24.3+ required for `ae_style_text_range`).
- `list_toolsets` `{}` — verify `core`, `project`, `layers`, `text`, `shapes`, `effects`, `animation`, `audio`, and `qa` are all enabled.
- `ae_checkpoint` `{ "label": "before_kinetic_text" }` — back up the active project before generating text layers and markers.
- *(AE 24.0+)* `ae_list_fonts` `{ "search": "<DesiredFont>", "limit": 25 }` — confirm exact PostScript font names and check `missingOnly: true` to make sure the project has no substituted fonts.

### 2. Establish Audio Timing: Transcription, Beats & Ducking
Sync kinetic choreography to speech and/or music before animating:
- **Voiceover captions**: `ae_transcribe_audio`
  - Pass `{ "filePath": "<audioOrVideoPath>", "language": "en" }` if Whisper CLI is installed (`WHISPER_PATH` or on `PATH`), **or** pass `{ "rawTranscript": "<SRT or VTT string>" }` for deterministic offline parsing.
- **Music beat detection**: `ae_detect_beats`
  - Key params: `compRef`, `layerRef` (or `itemId`), `sensitivity` (`0.0–1.0`, default `0.5`), `minGap` (seconds, default `0.25`), `addMarkers: true`.
- **Inspect beat/cue markers**: `ae_list_markers` `{ compRef }` (omit `layerRef` for comp timeline markers) to retrieve exact beat timestamps (`time`, `comment`, `duration`).
  - *(If regenerating markers, remove stale ones with `ae_remove_markers` using **`confirm: true`** — destructive gate: `{ compRef, all: true, confirm: true }` or `{ compRef, indices: [...], confirm: true }`.)*
- **Dialogue-over-music mix**: `ae_duck_audio` `{ compRef, musicLayer, voiceLayer, duckDb: -12 }` (inspect existing levels first with `ae_get_audio_levels` if needed).

### 3. Author Kinetic Typography Layers
Choose rapid captions, hero text layers, or both:
- **Automated word/phrase captions**: `ae_kinetic_captions`
  - Key params: `compRef`, `captions` (array of `{ text, start, end, highlight? }` from `ae_transcribe_audio`, or raw SRT string), `style` (`"word_pop"`, `"bounce"`, or `"typewriter"`), `fontSize` (default `72`), `fillColor`, `highlightColor`, `position`.
- **Custom hero text & paragraph blocks**: `ae_add_text`
  - Key params: `compRef`, `text`, `font`, `fontSize`, `fillColor`, `justification`, `position`, `boxSize: [width, height]` (creates paragraph box text via `addBoxText` so multi-line phrases wrap cleanly inside safe margins), `tracking`, `leading`, `strokeColor`, `strokeWidth`, `allCaps` (AE 24.0+).
- **Text animators (Range, Wiggly, or Expression selector)**: `ae_add_text_animator`
  - Key params: `compRef`, `layerRef`, `name`, `properties` (`opacity`, `position`, `scale`, `tracking`, `rotation`, `blur`, `fillColor`), `selectorType` (`"range"`, `"wiggly"`, or `"expression"`), `basedOn` (`"characters"`, `"charactersExcludingSpaces"`, `"words"`, `"lines"`), `start`/`end`/`offset`, `animate: { property, from, to, startTime, duration }`, or `expression` / `amount` when `selectorType: "expression"`.
- **Per-word / per-character emphasis (AE 24.2+/24.3+)**: `ae_style_text_range`
  - Key params: `compRef`, `layerRef`, `startIndex` (0-based), `count`, plus overrides (`font`, `fontSize`, `fillColor`, `strokeColor`, `strokeWidth`, `tracking`, `baselineShift`, `fauxBold`, `allCaps`).
- **Curved / kinetic path typography**:
  1. First add a mask path onto the text layer: `ae_add_mask` `{ compRef, layerRef, shapeType: "path", vertices: [...], inTangents: [...], outTangents: [...], closed: false, name: "TextCurve" }`.
  2. Bind text to that mask: `ae_set_text_path` `{ compRef, layerRef, maskName: "TextCurve", perpendicularToPath: true, forceAlignPath: false, firstMargin: 0 }` *(specify `maskIndex` OR `maskName`, never both)*.

### 4. Choreograph Motion Curves & Beat-Aligned Staggering
- Apply expressive curves to keyframed transforms or text margins: `ae_apply_motion_curve`
  - Key params: `compRef`, `layerRef`, `path` (`"position"`, `"scale"`, `"opacity"`, etc.), `curve` (`"snap"`, `"expoOut"`, `"backOut"`, `"elasticOut"`, `"smooth"`).
- Cascade multi-line or multi-word layers cleanly: `ae_stagger`
  - Key params: `compRef`, `layerRefs`, `delay` (e.g. `0.06`–`0.12` seconds, or aligned to beat spacing from `ae_list_markers`), `order` (`"forward"`, `"reverse"`, `"center"`, `"random"`).

### 5. Apply Compositing Finish Pass
Unify kinetic text with subtle glow, grain, vignette, and color cohesion:
- `ae_finish_pass` `{ compRef, level: "subtle" | "rich" | "extreme", style: "<optionalStyleId>" }` — adds a toggleable `FINISH` adjustment group. *(Prefer `"subtle"` or `"rich"` so text edges stay crisp and readable.)*

### 6. Run Full Layout, Expression & Optical QA
Verify legibility, safe margins, and flicker stability across the entire timeline:
- `ae_lint_expressions` `{ compRef, scope: "comp" }` — verify zero broken expression selectors or animation expressions.
- `ae_qa_check` `{ compRef, checkTimes: 8, includePreview: true }` — verify zero `title-safe` / `action-safe` violations, zero overlapping text layers, no rapid flicker (`< 4 frames`), no tiny text (`< 24px` at 1080p), and zero missing/substituted fonts (AE 24.0+).
- `ae_measure_comp` `{ compRef, sampleCount: 6 }` — verify temporal luminance variance (flags unintentional strobe/flicker), RMS contrast, blur score, and highlight/shadow clipping.
- `ae_contact_sheet` `{ compRef, count: 9, columns: 3, maxWidth: 1600 }` — visually review kinetic pacing and typography alignment across 9 evenly spaced moments.

---

## Checks to Run

| Stage | Tool | What to Verify |
|---|---|---|
| **Pre-flight** | `ae_bridge_status`, `list_toolsets`, `ae_list_fonts` | Bridge live, `audio` toolset explicitly enabled, fonts verified installed, checkpoint saved. |
| **Mid-workflow** | `ae_list_markers`, `ae_get_layer_bounds` | Beat/caption timestamps match comp duration; text boxes sit inside title-safe bounds without clipping or colliding. |
| **Final QA** | `ae_lint_expressions`, `ae_qa_check`, `ae_measure_comp`, `ae_contact_sheet` | Zero expression errors, zero overlapping/off-screen text, zero missing fonts, no blown highlights or flicker warnings in `ae_measure_comp`, visual cadence verified on contact sheet. |

---

## Common Failure Modes & Recovery

1. **`audio` Toolset Missing (`ae_detect_beats` / `ae_list_markers` / `ae_duck_audio` Unavailable)**:
   - *Cause*: `audio` is opt-in and excluded from `DEFAULT_TOOLSETS`.
   - *Recovery*: Instruct the user to restart the MCP server with `AE_BRIDGE_TOOLSETS=core,project,layers,text,shapes,effects,animation,audio,qa` (or `AE_BRIDGE_TOOLSETS=all`), or verify with `list_toolsets`.
2. **Beat Detection Fails on Non-English AE Installations (Fragile Menu Command Limitation)**:
   - *Cause*: Per `docs/LIMITATIONS.md` §7, ExtendScript has no raw audio PCM/FFT API; `ae_detect_beats` and `ae_audio_to_keyframes` rely on `app.findMenuCommandId("Convert Audio to Keyframes")`, which fails on localized non-English AE UIs.
   - *Recovery*: Do not retry in a loop. Compute beat timestamps externally (or from known BPM) and insert markers directly via `ae_add_markers` (`markers: [{ time, comment: "Beat 1" }, ...]`).
3. **Whisper CLI Not Installed for `ae_transcribe_audio`**:
   - *Cause*: Calling `ae_transcribe_audio` with `filePath` returns `source: "manual_fallback"` when `whisper` is not on `PATH` / `WHISPER_PATH`.
   - *Recovery*: Ask the user for an `.srt` / `.vtt` transcript or raw timed script and pass it via `rawTranscript`, or install OpenAI Whisper (`pip install openai-whisper`).
4. **AE Version Errors on `ae_list_fonts` (AE < 24.0) or `ae_style_text_range` (AE < 24.2/24.3)**:
   - *Cause*: `app.fonts` requires AE 24.0+ and `TextDocument.characterRange` requires AE 24.2+/24.3+ (both return explicit `unsupported in AE <version>` errors).
   - *Recovery*: On AE < 24.0, use known installed PostScript font names and verify visually with `ae_preview_frame`. On AE < 24.2, emphasize words by splitting them into separate `ae_add_text` layers or using `ae_add_text_animator` with a Range Selector targeting `basedOn: "words"`.
5. **`ae_set_text_path` Fails with Mask Error**:
   - *Cause*: Target text layer has no masks yet, or both `maskIndex` and `maskName` were supplied simultaneously.
   - *Recovery*: Add the mask first with `ae_add_mask` on the same text layer, then pass only `maskIndex` (1-based) OR `maskName`.
6. **Over-Styled Finish Pass Degrades Text Legibility**:
   - *Cause*: `ae_finish_pass` with `level: "extreme"` introduces heavy bloom/halation/chromatic aberration that blurs small typography and triggers high clipping in `ae_measure_comp`.
   - *Recovery*: Remove the finish pass with `ae_remove_finish_pass` and reapply at `level: "subtle"`, or move caption layers above the `FINISH` adjustment group (`ae_reorder_layer`).
7. **Indexing & Destructive Gates**:
   - `ae_style_text_range` uses **0-based** `startIndex` (character offset), whereas AE layers, masks, and marker indices (`ae_remove_markers`) are **1-based**. `ae_remove_markers` and `ae_remove_mask` require **`confirm: true`**.
