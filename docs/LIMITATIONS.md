# After Effects Scripting Limitations (`ae-bridge`)

> **Reference**: [After Effects Scripting Guide](https://ae-scripting.docsforadobe.dev)
> **Scope**: Authoritative list of After Effects features that are **not scriptable** (or only partially scriptable) via ExtendScript, and why `ae-bridge` will **not fake, stub, or silently approximate** them.

---

## Core Design Principle: Honesty Over Approximation

`ae-bridge` gives AI agents deterministic, verifiable control over Adobe After Effects via ExtendScript (`cep-panel/jsx`) and supported CLI/external engines (`aerender`, Blender).

When an After Effects feature has **no ExtendScript DOM API** — typically because it is bound to an interactive UI panel, GPU/ML background analyzer, or opaque internal binary blob — **`ae-bridge` will never fake or approximate it** (for example, by dropping a blur mask instead of Content-Aware Fill, placing random keyframes instead of a real 3D camera solve, or scraping fragile localized UI menu commands).

Instead, if a workflow requires one of the features below, an agent should:
1. Inform the user clearly that After Effects does not expose a scripting API for that operation.
2. Offer the **verified supported alternative** (manual AE UI step, pre-authored `.ffx` preset, or external pipeline such as Blender / FFmpeg / Node).

---

## Verified Non-Scriptable After Effects Features

### 1. Content-Aware Fill
- **What is NOT scriptable**: Opening/configuring the Content-Aware Fill panel, choosing Fill Method (`Object`, `Surface`, `Edge Blend`), creating or managing Reference Frames in Photoshop, or triggering **Generate Fill Layer**.
- **AE API Reality**: Content-Aware Fill is powered by an Adobe Sensei ML / UI-panel workflow with zero ExtendScript DOM objects, methods, or hooks in `ae-scripting.docsforadobe.dev`.
- **Why `ae-bridge` won't fake it**: Approximating object removal with simple blurs, clone patches, or solid overlays produces obvious visual artifacts and misleads the user into thinking temporal inpainting ran.
- **Supported Workflow**: `ae-bridge` can prepare the subtracted mask (`ae_add_mask` with `SUBTRACT` mode once implemented in Phase 2) and isolate the layer/work area, then hand off to the user to click **Generate Fill Layer** in the Content-Aware Fill panel.

### 2. Roto Brush & Refine Edge (`ADBE Samurai`)
- **What is NOT scriptable**: Authoring or editing foreground/background Roto Brush strokes, painting Refine Edge mattes, triggering frame propagation, or freezing/unfreezing Roto Brush spans.
- **AE API Reality**: Only the active UI tool selector enum (`ToolType.Tool_Quickselect` / `ToolType.Tool_Hairbrush`) is exposed in ExtendScript. There is no DOM access to Roto Brush stroke geometry, propagation engine, or frozen cache state.
- **Why `ae-bridge` won't fake it**: Substituting crude luminance/chroma keys or static rectangular masks for temporal ML rotoscoping destroys edge fidelity on moving subjects.
- **Supported Workflow**: Perform Roto Brush isolation manually in AE (or generate an alpha matte externally in a dedicated segmentation/3D pipeline), then import/composite the resulting matte layer with `ae-bridge`.

### 3. 3D Camera Tracker (`ADBE 3D Camera Tracker`)
- **What is NOT scriptable**: Starting background footage analysis, waiting for the 3D solve to complete, reading internal 3D track-point clouds or solve error metrics, selecting track-point targets, or invoking "Create Camera" / "Create Solid and Camera" from the solve.
- **AE API Reality**: ExtendScript can add the effect by matchName (`addProperty`), but it remains unanalyzed and exposes no scripting API to run analysis or read solved track points.
- **Why `ae-bridge` won't fake it**: Generating a synthetic camera move or dummy null cannot match real-world lens motion and causes visible sliding/swimming on tracked elements.
- **Supported Workflow**: Run **Track Camera** manually in AE (or export solved camera keyframes from Blender / external matchmove software and import them via `ae_import_blender_render` / `ae_add_keyframes`).

### 4. Warp Stabilizer VFX (`ADBE Warp Stabilizer`)
- **What is NOT scriptable**: Triggering stabilization analysis, reading/exporting internal stabilization warp meshes or motion matrices, or retrying failed analysis passes.
- **AE API Reality**: Adding `ADBE Warp Stabilizer` via `addProperty` leaves the effect in **"Needs Analysis"** state with no scripting method to initiate analysis.
- **Why `ae-bridge` won't fake it**: Applying simple smoothing expressions or scale-ups cannot replicate optical-flow subspace warp stabilization.
- **Supported Workflow**: Apply and analyze Warp Stabilizer interactively in AE (or stabilize footage upstream before importing into AE).

### 5. 2D Motion Tracker (`ADBE MTrackers`) & Mask Tracker
- **What is NOT scriptable**: Initiating automated point tracking ("Analyze Forward/Backward"), planar tracking, Mocha AE solve automation, or running **Track Mask** analysis.
- **AE API Reality**: If tracker keyframes or mask path keyframes *already exist* on a layer (`ADBE MTrackers` / `ADBE Mask Shape`), ExtendScript can read, inspect, and edit those keyframes — but it cannot execute the tracking analyzer itself.
- **Why `ae-bridge` won't fake it**: Interpolating linear start/end keyframes does not track real footage motion.
- **Supported Workflow**: Run 2D Point/Mask Tracking in AE UI, then let `ae-bridge` attach layers, nulls, expressions, or effects to the resulting tracked keyframes.

### 6. Native "Collect Files" Dialog Automation
- **What is NOT scriptable**: Invoking After Effects' built-in **File → Dependencies → Collect Files…** dialog programmatically with unattended options (report generation, reduce project, footage copying, proxy handling, transcode/relocate behavior).
- **AE API Reality**: No `app.project.collectFiles()` method exists in the AE Scripting Guide.
- **Why `ae-bridge` won't fake it**: A naive file copy script cannot faithfully replicate native Collect Files behavior across image sequences, proxy sources, multi-layer PSD/AI footage interpretation, font packaging, and AE's generated render report without dedicated, carefully tested packaging code — and must never claim to invoke AE's native Collect Files.
- **Supported Workflow**: Use `ae_save_project` / `ae_reduce_project` / `ae_checkpoint` for project management, and run **File → Dependencies → Collect Files…** manually when packaging deliverables for external handoff.

### 7. Raw Audio PCM Sample / Waveform Extraction in ExtendScript
- **What is NOT scriptable**: Reading raw audio PCM sample buffers, computing FFT frequency spectra in pure ExtendScript, or toggling the timeline audio waveform UI display.
- **AE API Reality**: ExtendScript exposes `AVLayer.hasAudio`, `audioEnabled`, `audioActive`, and `ADBE Audio Levels` (gain in dB), plus visual render effects (`ADBE Audio Waveform`, `ADBE Audio Spectrum`), but provides **no raw audio sample buffer API**.
- **Current `ae-bridge` Note**: Today, `ae_audio_to_keyframes` and `ae_detect_beats` rely on `app.findMenuCommandId("Convert Audio to Keyframes")` + `app.executeCommand(...)` to let AE bake an amplitude slider layer. Because menu command lookup depends on localized English UI strings, it is fragile on non-English AE installs (see Section *Fragile Mechanisms* below). True PCM/FFT audio analysis belongs in external Node.js/FFmpeg tooling, not pure ExtendScript.

### 8. `PropertyValueType.CUSTOM_VALUE` (and `NO_VALUE`) Effect Properties
- **What is NOT scriptable**: Reading or writing opaque custom-UI effect properties such as **Levels** histogram data, **Curves** spline control points, **Hue/Saturation** color-wheel range handles, **Lumetri** custom curves, and third-party plugin binary parameter blobs.
- **AE API Reality**: Any property whose `propertyValueType` is `PropertyValueType.CUSTOM_VALUE` or `PropertyValueType.NO_VALUE` throws an error when accessed with `.value` or `.setValue()`.
- **Why `ae-bridge` won't fake it**: Silently skipping or writing incorrect scalar approximations corrupts grading/effect setups.
- **Supported Workflow**: Pre-save complex curve/histogram grades as `.ffx` presets (applied via `layer.applyPreset(File)`) or `.cube` LUTs (`ae_apply_lut`), or use fully numeric scriptable effects (e.g., Lumetri numeric sliders via `ae_color_grade`).

### 9. Programmatic Creation of Layer Styles (`ADBE Layer Styles`)
- **What is NOT scriptable**: Adding a new Layer Style (Drop Shadow, Outer Glow, Stroke, Bevel & Emboss, Gradient Overlay, etc.) from scratch via `layer.property("ADBE Layer Styles").addProperty(...)`.
- **AE API Reality**: `"ADBE Layer Styles"` is a **named group**, not an indexed group — calling `addProperty()` on it throws an ExtendScript error. Once a Layer Style is *already present* on a layer, its child properties (e.g., `dropShadow/color`, `dropShadow/distance`, `dropShadow/blur`) **are** readable and writable.
- **Why `ae-bridge` won't fake it**: Silently substituting unrelated effects (like `ADBE Drop Shadow` effect) behaves differently in AE's render order (effects render *before* transforms/masks; Layer Styles render *after* transforms/masks).
- **Supported Workflow**: Apply a pre-authored `.ffx` preset containing the desired Layer Style via `layer.applyPreset(File)`, then edit its parameters programmatically.

### 10. Paint, Clone Stamp & Eraser Brush Strokes (`ADBE Paint`)
- **What is NOT scriptable**: Authoring or editing individual vector brush strokes (position paths, pressure/feather dynamics, clone source offsets, stroke duration) inside the Paint effect.
- **AE API Reality**: Only `ToolType` UI enums exist; stroke creation is UI-only.
- **Why `ae-bridge` won't fake it**: Shape layer strokes cannot replicate raster clone-stamping or pressure-sensitive Paint erasure on footage layers.
- **Supported Workflow**: Use Shape Layer paths + Trim Paths for procedural vector line animation, or perform raster paint/clone cleanup manually in AE.

### 11. Puppet Tool Mesh Triangulation & Interactive Pin Placement (`ADBE FreePin3`)
- **What is NOT scriptable**: Generating Puppet Tool deformation meshes, configuring mesh expansion/density, or interactively authoring Puppet Position/Starch/Overlap/Bend/Advanced pins from scratch.
- **AE API Reality**: No ExtendScript API constructs a Puppet mesh or places initial pins cleanly. Only **already-placed** pin position/rotation/scale properties can be keyframed once authored in the UI.
- **Why `ae-bridge` won't fake it**: Distorting layers with unrelated mesh warp effects does not match Puppet Pin rigging semantics.
- **Supported Workflow**: Place Puppet Pins interactively in AE, then use `ae-bridge` (`ae_add_keyframes`, `ae_set_expression`, `ae_apply_rig`) to animate the existing pin properties.

---

## Fragile / Undocumented Mechanisms (Explicitly Flagged)

To maintain cross-version and cross-locale reliability, `ae-bridge` explicitly flags the following mechanisms where documentation or stability is incomplete:

1. **Menu Command Execution (`app.executeCommand(app.findMenuCommandId(...))`)**:
   - **Status**: **Unverified / Locale-Sensitive / Fragile**. Adobe does not officially document menu command IDs, numeric IDs can shift across AE versions, and string lookups (e.g., `"Convert Audio to Keyframes"`) fail on non-English After Effects installations.
   - **Current Footprint**: Used on `origin/main` by `ae_undo` (hardcoded ID `16`), `ae_audio_to_keyframes`, and `ae_detect_beats`.
   - **Policy**: Do **not** add new tools backed by `executeCommand` / `findMenuCommandId` to fake UI-only features (e.g., Layer Styles, Collect Files, Trackers).
2. **`CompItem.saveFrameToPng(time, file)`**:
   - **Status**: **Undocumented in official `ae-scripting.docsforadobe.dev` `CompItem` reference**, though widely used in production since AE CC 2015.
   - **Behavior**: Returns asynchronously before disk I/O finishes, respects `comp.resolutionFactor`, and excludes guide layers. `ae-bridge` must always poll for file stability (`waitForStableFile`) and preserve its `RenderQueue` fallback path.
3. **Version-Gated APIs & Minor-Version Uncertainties**:
   - **AE 17.0.1+**: `Property.setPropertyParameters` / `isDropdownEffect` (Dropdown Control items).
   - **AE 18.0+**: `AVLayer.addToMotionGraphicsTemplateAs` (Essential Graphics Media Replacement).
   - **AE 22.0+**: `Property.essentialPropertySource`, `setAlternateSource`.
   - **AE 23.0+**: `AVLayer.setTrackMatte` / `removeTrackMatte` (Selectable Track Mattes; older AE uses `AVLayer.trackMatteType` on the layer immediately above).
   - **AE 24.0+**: `app.fonts` (`allFonts`, `missingOrSubstitutedFonts`, `FontObject`).
   - **AE 24.3+**: `LightType.ENVIRONMENT` & `LightLayer.lightSource`.
   - **Unverified Exact Minor Boundaries**:
     - `Property.addToMotionGraphicsTemplateAs` (AE 16.1–17.0 changelog range — guard via `typeof prop.addToMotionGraphicsTemplateAs === "function"`).
     - `TextDocument.characterRange(startIndex, count)` (AE 24.2–24.3 release window — guard via `typeof textDoc.characterRange === "function"`).

---

## Summary Matrix

| Feature | Scriptable via ExtendScript? | `ae-bridge` Policy |
|---|---|---|
| Content-Aware Fill | No | Refuse clearly; offer mask prep + manual UI handoff |
| Roto Brush / Refine Edge | No | Refuse clearly; use manual AE UI or external alpha matte |
| 3D Camera Tracker (solve) | No (effect add only) | Refuse clearly; use manual solve or Blender camera sync |
| Warp Stabilizer (analyze) | No (effect add only) | Refuse clearly; analyze in AE UI or stabilize upstream |
| 2D Motion / Mask Tracker (analyze) | Partial (edit existing keys only) | Refuse auto-tracking; support editing existing track keys |
| Native Collect Files Dialog | No | Do not fake; use `ae_reduce_project` + manual Collect Files |
| Raw Audio PCM / FFT in ExtendScript | No | Do not fake in JSX; use Node/FFmpeg for true PCM analysis |
| `CUSTOM_VALUE` Effect Properties | No | Return structured `unreadable` metadata; use `.ffx` presets / LUTs |
| Add New Layer Styles | No (edit existing only) | Do not fake with effects; apply `.ffx` preset then edit |
| Paint / Clone Stamp Strokes | No | Refuse clearly; use Shape Layers for vector strokes |
| Puppet Tool Mesh / Pin Creation | Partial (animate existing pins only) | Refuse pin/mesh creation; support animating existing pins |
