# ae-bridge Capability Audit & Gap Analysis (Phase 0)

> **Audit Baseline**: `origin/main` @ commit `ab37342` (`v1.3.0`)
> **API Reference**: [After Effects Scripting Guide](https://ae-scripting.docsforadobe.dev)
> **Scope**: Read-only Phase 0 audit of all registered MCP tools, ExtendScript (`cep-panel/jsx`) handlers, and security/safety controls. Zero source code or `/blender` files were modified.

---

## Executive Summary

- **Registered MCP Tools**: **185 tools** across **41 modules** (`37` files in `server/src/tools/*.ts` and `4` files in `server/src/director/*.ts`), registered via `TOOL_MODULES` in `server/src/tools/registry.ts`.
- **End-to-End Wiring**: **100% wired**. `157` tools dispatch to After Effects via `callAE(...)` and `28` execute purely in Node.js (`NODE`). Across `cep-panel/jsx/dispatcher.jsx`, `cep-panel/jsx/lib/motion.jsx`, and `cep-panel/jsx/tools/*.jsx`, `279` handler keys are registered (most tools expose both `ae_*` and camelCase aliases). Zero missing JSX handlers and zero ghost tools in `profiles.ts`.
- **Strongest Existing Coverage**:
  - High-level motion production: Director/Storyboards/Recipes, Styles/Brand Kits, 3D Scenes/Cameras/Lighting, Transitions, Speed Ramping, Expression Rigs, Color Looks/Finishing, QA/CV Frame Measurement, Non-blocking `aerender` CLI jobs, and Blender-to-AE sync.
- **Largest Capability Gaps vs. After Effects Scripting Guide**:
  1. **Shapes & Masks (Critical)**: Only **1** tool (`ae_add_shape`, parametric primitives only). Zero mask tools (`MaskPropertyGroup`) and zero Bezier path or shape-operator tools (`Trim Paths`, `Repeater`, `Merge Paths`, `Offset Paths`, `Round Corners`, `Wiggle Paths`).
  2. **Layer Compositing Controls (Critical)**: No general track matte tool (`setTrackMatte` / legacy `trackMatteType`), and `ae_update_layer` omits `motionBlur`, `guideLayer`, `collapseTransformation`, `adjustmentLayer`, `audioEnabled`, and `setParentWithJump`.
  3. **Text & Typography (Critical)**: No `boxText` creation/sizing, no `TextDocument` update tool (`tracking`, `leading`, `baselineShift`, `strokeColor`, `strokeWidth`), no Text-on-Path options, and no AE 24+ `app.fonts` discovery/missing-font audit or per-character `characterRange` styling.
  4. **Effects & Presets (High)**: No `.ffx` preset application (`layer.applyPreset`), no `PropertyValueType` validation/guard against `CUSTOM_VALUE` / `NO_VALUE` crashes, and no effect enable/disable toggle or reordering.
  5. **Animation Precision (High)**: No spatial tangents (`setSpatialTangentsAtKey`), no roving keyframes (`setRovingAtKey`), no dropdown option configuration (`setPropertyParameters` on `ADBE Dropdown Control`), no `expressionEnabled` toggle, and no `autoFixExpressions`.
  6. **Project Hygiene & Color Management (High)**: Missing folder/bin CRUD, item labeling, `removeUnusedFootage`, `consolidateFootage`, proxy management (`setProxy` / `useProxy`), `bitsPerChannel` / `workingSpace` / `listColorProfiles`, `close` without save, and missing-footage / missing-font reporting.
- **Critical Security & Safety Gaps (Phase 1 Prerequisites)**:
  - `AE_BRIDGE_ALLOW_RAW_SCRIPTS` is **default-allow**, exposed in all 4 profiles, and bypassable via `ae_batch` and `POST /call` (`Access-Control-Allow-Origin: *`).
  - `cep-panel/main.js:167-169` interpolates `method` unescaped into `csInterface.evalScript(...)`, and `cep-panel/jsx/json.jsx:83-85` parses JSON via `eval("(" + str + ")")`.
  - **0 / 185** tools enforce `AE_BRIDGE_ALLOWED_DIRS` path allowlisting, **0 / 185** require `confirm: true` on destructive actions, **0 / 185** declare MCP tool annotations (`readOnlyHint` / `destructiveHint` / `idempotentHint`), and **0 / 185** parse `app.version` to gate version-dependent APIs.

---

## 1. Complete Registered MCP Tool Inventory (`origin/main`)

**Legend**:
- **Mode**: `R` = read-only, `M` = mutating, `D` = destructive (deletes items/layers/keyframes/effects/processes, discards unsaved project state, or executes arbitrary code).
- **Checks (`P / U / V`)**:
  - `P` (Path validation): `none` | `exists` | `resolve` | `resolve+exists` — **0 / 185** enforce `AE_BRIDGE_ALLOWED_DIRS` or path traversal guards.
  - `U` (JSX undo group): `Y` = wrapped in `withUndo` / `app.beginUndoGroup`, `N` = no undo group, `N/A` = pure Node.js tool.
  - `V` (AE version/feature check): `N` = none, `reports` = reports `app.version` only, `feature` = runtime feature detection (e.g., `comp.renderers` or `typeof LightType.ENVIRONMENT`).
- **Target**: Wired JSX handler file under `cep-panel/jsx/`, or `NODE` for pure Node.js tools.

### 1.1 Core & Bridge (8 tools — `server/src/tools/core.ts`)

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_ping` | `tools/core.ts` | `dispatcher.jsx` | R | none / N / reports | Ping AE; return `app.version`, project name, item count |
| `ae_get_project_info` | `tools/core.ts` | `dispatcher.jsx` | R | none / N / N | List open project compositions (id, name, duration, fps, size, layers) |
| `ae_execute_extendscript` | `tools/core.ts` | `dispatcher.jsx` | D | none / Y / N | Execute arbitrary raw ExtendScript via `eval()` (default-allow) |
| `ae_bridge_status` | `tools/core.ts` | `NODE` | R | none / N/A / N | Bridge health, connection, latency, queue depth, memory telemetry |
| `ae_batch` | `tools/core.ts` | `dispatcher.jsx` | M/D | none / Y / N | Run array of handler calls sequentially in one undo group (can invoke any handler) |
| `ae_search_tools` | `tools/core.ts` | `NODE` | R | none / N/A / N | Search full 185-tool catalog by keyword/tag/category |
| `ae_list_profiles` | `tools/core.ts` | `NODE` | R | none / N/A / N | List active & available profiles (`minimal`, `standard`, `blender`, `full`) |
| `ae_undo` | `tools/core.ts` | `dispatcher.jsx` | M | none / N / N | Trigger AE Undo command (`app.executeCommand(16)`) 1–20 steps |

### 1.2 Project, Checkpoints & Footage (18 tools — `project.ts` [10], `footage.ts` [6], `analysis.ts` [2])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_save_project` | `tools/project.ts` | `tools/project.jsx` | M | exists / N / reports | Save / Save As `.aep` (defaults to `Documents/ae-bridge-projects/<name>.aep`) |
| `ae_open_project` | `tools/project.ts` | `tools/project.jsx` | D | resolve+exists / N / N | Open `.aep` from disk (`force=true` to discard unsaved changes) |
| `ae_new_project` | `tools/project.ts` | `tools/project.jsx` | D | none / N / N | Create blank project (`force=true` to discard unsaved changes) |
| `ae_project_status` | `tools/project.ts` | `tools/project.jsx` | R | none / N / reports | Project path, dirty flag, item counts, `app.version`, available 3D renderers |
| `ae_organize_project` | `tools/project.ts` | `tools/project.jsx` | M | none / Y / N | Sort items into Comps/Precomps/Footage/Audio/Images/Solids folders |
| `ae_reduce_project` | `tools/project.ts` | `tools/project.jsx` | D | none / Y / N | `app.project.reduceProject()` keeping only specified comps (no `confirm`) |
| `ae_reload_tools` | `tools/project.ts` | `tools/project.jsx` | M | exists / N / N | Hot-reload all JSX lib/tool scripts in CEP panel |
| `ae_checkpoint` | `tools/project.ts` | `tools/project.jsx` | M | exists / N / N | Save timestamped backup copy in `<project>_checkpoints/` |
| `ae_list_checkpoints` | `tools/project.ts` | `tools/project.jsx` | R | exists / N / N | List checkpoint `.aep` backups sorted newest first |
| `ae_restore_checkpoint` | `tools/project.ts` | `tools/project.jsx` | D | exists / N / N | Open/restore a checkpoint `.aep` (`force=true` to discard dirty changes) |
| `ae_import_files` | `tools/footage.ts` | `tools/footage.jsx` | M | exists / Y / N | Import media files (video/audio/image/sequence) into project |
| `ae_import_folder` | `tools/footage.ts` | `tools/footage.jsx` | M | exists / Y / N | Batch-import all supported media from a local directory into a bin |
| `ae_list_footage` | `tools/footage.ts` | `tools/footage.jsx` | R | none / N / N | List footage/media/solids with resolution, duration, and file paths |
| `ae_interpret_footage` | `tools/footage.ts` | `tools/footage.jsx` | M | none / Y / N | Set footage fps conform, alpha mode, and loop count |
| `ae_replace_footage` | `tools/footage.ts` | `tools/footage.jsx` | M | exists / Y / N | Replace a `FootageItem` source file preserving timeline uses |
| `ae_create_comp_from_footage` | `tools/footage.ts` | `tools/footage.jsx` | M | none / Y / N | Create comp from one or multiple footage items (optionally sequenced) |
| `ae_analyze_assets` | `tools/analysis.ts` | `tools/analysis.jsx` | R | exists / N / N | Inspect project footage/audio metadata + visual middle-frame contact sheet |
| `ae_preview_clip` | `tools/analysis.ts` | `tools/analysis.jsx` | R | exists / N / N | Sample frames across a footage clip into a timestamped contact sheet |

### 1.3 Compositions, Layers, Formats & Scene Graph (22 tools — `comps.ts` [8], `layers.ts` [10], `formats.ts` [2], `scenegraph.ts` [2])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_create_comp` | `tools/comps.ts` | `tools/comps.jsx` | M | none / Y / N | Create comp (name, width, height, pixelAspect, duration, fps, bgColor) |
| `ae_list_comps` | `tools/comps.ts` | `tools/comps.jsx` | R | none / N / N | List all compositions with dimensions and layer counts |
| `ae_get_comp` | `tools/comps.ts` | `tools/comps.jsx` | R | none / N / N | Detailed comp settings + summaries of all layers |
| `ae_update_comp` | `tools/comps.ts` | `tools/comps.jsx` | M | none / Y / N | Update comp size, duration, fps, bgColor, or work area |
| `ae_open_comp` | `tools/comps.ts` | `tools/comps.jsx` | M | none / N / N | Open comp in active AE viewer panel |
| `ae_precompose` | `tools/comps.ts` | `tools/comps.jsx` | M | none / Y / N | Precompose selected layer indices into nested comp |
| `ae_duplicate_comp` | `tools/comps.ts` | `tools/comps.jsx` | M | none / Y / N | Duplicate existing comp with optional new name |
| `ae_delete_item` | `tools/comps.ts` | `tools/comps.jsx` | D | none / Y / N | Delete project item (comp/footage/folder) by item ID (no `confirm`) |
| `ae_add_solid` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Add solid or adjustment layer |
| `ae_add_null` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Add null object layer |
| `ae_add_camera` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Add 3D camera layer with lens preset (35/50/85mm) & position (also 3D) |
| `ae_add_light` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Add light layer (point/spot/parallel/ambient) (also 3D) |
| `ae_list_layers` | `tools/layers.ts` | `tools/layers.jsx` | R | none / N / N | List layers with type, switches, timing, parent hierarchy |
| `ae_update_layer` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Update name, enabled, solo, locked, shy, threeD, in/out/start, parent, blendMode, label |
| `ae_set_transform` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Set anchorPoint, position, scale, rotation/X/Y/Z, orientation, opacity |
| `ae_duplicate_layer` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Duplicate layer within comp |
| `ae_delete_layer` | `tools/layers.ts` | `tools/layers.jsx` | D | none / Y / N | Delete layer from comp (no `confirm`) |
| `ae_reorder_layer` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Change 1-based layer stacking index |
| `ae_create_format_variant` | `tools/formats.ts` | `tools/formats.jsx` | M | none / Y / N | Create aspect-ratio variant (`16:9`, `9:16`, `1:1`, `4:5`, `4:3`, `21:9`) |
| `ae_create_all_social_variants` | `tools/formats.ts` | `tools/formats.jsx` | M | none / Y / N | Batch-create all social aspect variants into `Social Variants` folder |
| `ae_export_scene_graph` | `tools/scenegraph.ts` | `tools/scenegraph.jsx` | R | none / N / N | Export comp into portable JSON scene graph |
| `ae_apply_scene_graph` | `tools/scenegraph.ts` | `tools/scenegraph.jsx` | M | none / Y / N | Build/reconstruct comp from portable JSON scene graph |

### 1.4 Text, Titles & Captions (7 tools — `layers.ts` [1], `titles.ts` [4], `captions.ts` [2])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_add_text` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Add point text layer (text, font, fontSize, fillColor, justification, position) |
| `ae_create_title_card` | `tools/titles.ts` | `tools/titles.jsx` | M | none / Y / N | Create styled title card comp with background, accent, and animations |
| `ae_create_lower_third` | `tools/titles.ts` | `tools/titles.jsx` | M | none / Y / N | Create lower-third comp/group (`bar`, `modern`, `boxed`) |
| `ae_apply_title_preset` | `tools/titles.ts` | `tools/titles.jsx` | M | none / Y / N | Apply title motion preset (`fadeIn`, `typewriter`, `cinematicPush`, `trackingOut`, etc.) |
| `ae_add_text_animator` | `tools/titles.ts` | `tools/titles.jsx` | M | none / Y / N | Add Text Animator group (opacity/tracking/position/scale/rotation/blur/color) with Range or Wiggly selector |
| `ae_transcribe_audio` | `tools/captions.ts` | `NODE` | R | exists / N/A / N | Transcribe audio/video or parse SRT/text into timed caption segments |
| `ae_kinetic_captions` | `tools/captions.ts` | `tools/captions.jsx` | M | none / Y / N | Build word/phrase kinetic caption layers (`word_pop`, `bounce`, `typewriter`) |

### 1.5 Shapes & Masks (1 tool — `layers.ts` [1])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_add_shape` | `tools/layers.ts` | `tools/layers.jsx` | M | none / Y / N | Add single parametric shape (`rectangle`, `ellipse`, `star`, `polygon`) with fill/stroke/roundness |

### 1.6 Effects, Color, Looks, Distortion, Particles, Backgrounds & Finishing (18 tools)

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_list_installed_effects` | `tools/effects.ts` | `tools/effects.jsx` | R | none / N / N | List installed `app.effects` (displayName, matchName, category) |
| `ae_add_effect` | `tools/effects.ts` | `tools/effects.jsx` | M | none / Y / N | Add effect to layer + optionally set initial parameters |
| `ae_set_effect_property` | `tools/effects.ts` | `tools/effects.jsx` | M | none / Y / N | Set single effect parameter value |
| `ae_list_layer_effects` | `tools/effects.ts` | `tools/effects.jsx` | R | none / N / N | List effects on a layer with enabled state and parameter values |
| `ae_remove_effect` | `tools/effects.ts` | `tools/effects.jsx` | D | none / Y / N | Remove effect from layer by name or 1-based index (no `confirm`) |
| `ae_color_grade` | `tools/color.ts` | `tools/color.jsx` | M | none / Y / N | Apply Lumetri color grade parameters to layer |
| `ae_apply_lut` | `tools/color.ts` | `tools/color.jsx` | M | exists / Y / N | Apply `.cube`/`.3dl`/`.look` LUT via Apply Color LUT effect |
| `ae_add_adjustment_grade` | `tools/color.ts` | `tools/color.jsx` | M | none / Y / N | Add top adjustment layer with curated color look preset |
| `ae_apply_look` | `tools/looks.ts` | `tools/looks.jsx` | M | none / Y / N | Apply look/film emulation stack (`filmGrain`, `vhs`, `glitch`, `bloom`, etc.) |
| `ae_list_looks` | `tools/looks.ts` | `tools/looks.jsx` | R | none / N / N | List built-in look presets and constituent effects |
| `ae_apply_distortion` | `tools/distort.ts` | `tools/distort.jsx` | M | none / Y / N | Apply distortion effect (`waveWarp`, `turbulent`, `ripple`, `shatter`, `pixelate`, etc.) |
| `ae_add_light_effect` | `tools/distort.ts` | `tools/distort.jsx` | M | none / Y / N | Add optical light effects (`lightRays`, `lensFlare`, `lightSweep`, `godRays`, `shine`) |
| `ae_add_audio_visualizer` | `tools/distort.ts` | `tools/distort.jsx` | M | none / Y / N | Create Audio Spectrum/Waveform/circular visualizer synced to audio layer |
| `ae_add_particles` | `tools/particles.ts` | `tools/particles.jsx` | M | none / Y / N | Create CC Particle World/Systems II (or Particular) particle preset layer |
| `ae_list_particle_presets` | `tools/particles.ts` | `tools/particles.jsx` | R | none / N / N | List available particle presets |
| `ae_create_background` | `tools/backgrounds.ts` | `tools/backgrounds.jsx` | M | none / Y / N | Generate animated procedural background layer at bottom of stack |
| `ae_finish_pass` | `tools/finishing.ts` | `tools/finishing.jsx` | M | none / Y / N | Add toggleable `FINISH` compositing stack (bloom, grain, aberration, haze, vignette, grade) |
| `ae_remove_finish_pass` | `tools/finishing.ts` | `tools/finishing.jsx` | D | none / Y / N | Delete all finishing pass layers/controllers from comp (no `confirm`) |

### 1.7 Animation, Motion Language & Rigs (15 tools — `animation.ts` [8], `motion.ts` [2], `rigs.ts` [5])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_list_properties` | `tools/animation.ts` | `tools/animation.jsx` | R | none / N / N | List animatable properties/groups of a layer up to depth |
| `ae_get_property` | `tools/animation.ts` | `tools/animation.jsx` | R | none / N / N | Read property value, keyframes, and expression |
| `ae_set_property` | `tools/animation.ts` | `tools/animation.jsx` | M | none / Y / N | Set static property value |
| `ae_add_keyframes` | `tools/animation.ts` | `tools/animation.jsx` | M | none / Y / N | Add/update keyframes with easing (`linear`, `easeIn`, `easeOut`, `easyEase`, `hold`, `bezier`) |
| `ae_remove_keyframes` | `tools/animation.ts` | `tools/animation.jsx` | D | none / Y / N | Remove keyframes by time or clear all (no `confirm`) |
| `ae_set_expression` | `tools/animation.ts` | `tools/animation.jsx` | M | none / Y / N | Set or clear property expression |
| `ae_animate` | `tools/animation.ts` | `tools/animation.jsx` | M | none / Y / N | Apply motion presets (`fadeIn`, `slideIn*`, `scalePop`, `spinIn`, `blurIn`, `typewriter`) |
| `ae_describe_property_tree` | `tools/animation.ts` | `tools/animation.jsx` | R | none / N / N | Deeply introspect layer property hierarchy (matchNames, types, values, expressions, key counts) |
| `ae_apply_motion_curve` | `tools/motion.ts` | `lib/motion.jsx` | M | none / Y / N | Re-ease existing keyframes using named curves (`expoOut`, `backOut`, `elasticOut`, `snap`, etc.) |
| `ae_stagger` | `tools/motion.ts` | `lib/motion.jsx` | M | none / Y / N | Offset layer startTimes in sequence (`forward`, `reverse`, `center`, `random`) |
| `ae_add_expression_control` | `tools/rigs.ts` | `tools/rigs.jsx` | M | none / Y / N | Add expression control (`slider`, `angle`, `checkbox`, `color`, `point`, `point3d`, `layer`, `dropdown`) |
| `ae_link_property` | `tools/rigs.ts` | `tools/rigs.jsx` | M | none / Y / N | Pick-whip link target property to source property via expression |
| `ae_apply_rig` | `tools/rigs.ts` | `tools/rigs.jsx` | M | none / Y / N | Apply procedural expression rig + controls (`wiggle`, `loop`, `bounce`, `delayFollow`, `audioReact`, etc.) |
| `ae_list_rigs` | `tools/rigs.ts` | `tools/rigs.jsx` | R | none / N / N | List available expression rigs |
| `ae_bake_expression` | `tools/rigs.ts` | `tools/rigs.jsx` | M | none / Y / N | Sample active expression into keyframes and remove expression |

### 1.8 Timeline Editing, Transitions & Time (14 tools — `editing.ts` [7], `transitions.ts` [2], `time.ts` [5])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_add_footage_to_comp` | `tools/editing.ts` | `tools/editing.jsx` | M | none / Y / N | Add footage item into comp with trim, timing, aspect scaling |
| `ae_trim_layer` | `tools/editing.ts` | `tools/editing.jsx` | M | none / Y / N | Trim layer `inPoint`/`outPoint` without moving source/keyframes |
| `ae_split_layer` | `tools/editing.ts` | `tools/editing.jsx` | M | none / Y / N | Split layer into two at a timestamp |
| `ae_sequence_layers` | `tools/editing.ts` | `tools/editing.jsx` | M | none / Y / N | Arrange layers sequentially with optional gap/overlap |
| `ae_ripple_delete` | `tools/editing.ts` | `tools/editing.jsx` | D | none / Y / N | Delete layer and shift subsequent layers to close gap (no `confirm`) |
| `ae_fit_layer` | `tools/editing.ts` | `tools/editing.jsx` | M | none / Y / N | Scale & center layer (`fit`, `fill`, `stretch`) to comp |
| `ae_build_edit` | `tools/editing.ts` | `tools/editing.jsx` | M | none / Y / N | Build full edited timeline comp from structured EDL |
| `ae_add_transition` | `tools/transitions.ts` | `tools/transitions.jsx` | M | none / Y / N | Add transition between overlapping/adjacent layers |
| `ae_list_transitions` | `tools/transitions.ts` | `tools/transitions.jsx` | R | none / N / N | List built-in transition types and categories |
| `ae_set_speed` | `tools/time.ts` | `tools/time.jsx` | M | none / Y / N | Set layer playback speed via `stretch` (incl. negative reverse) |
| `ae_enable_time_remap` | `tools/time.ts` | `tools/time.jsx` | M | none / Y / N | Enable `timeRemapEnabled` on layer |
| `ae_speed_ramp` | `tools/time.ts` | `tools/time.jsx` | M | none / Y / N | Apply multi-point bezier speed ramp on Time Remap |
| `ae_freeze_frame` | `tools/time.ts` | `tools/time.jsx` | M | none / Y / N | Freeze playback at timestamp using Hold Time Remap keyframe |
| `ae_set_frame_blending` | `tools/time.ts` | `tools/time.jsx` | M | none / Y / N | Configure layer frame blending (`FRAME_MIX` / `PIXEL_MOTION`) |

### 1.9 3D, Cameras, Lighting & 3D Scenes (18 tools — `scene3d.ts` [7], `camera.ts` [5], `lighting.ts` [3], `scenes.ts` [3])

*(Note: `ae_add_camera` and `ae_add_light` are catalogued under Domain 1.3 `layers.ts`.)*

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_set_3d_renderer` | `tools/scene3d.ts` | `tools/scene3d.jsx` | M | none / Y / feature | Set comp 3D renderer (`classic`, `advanced`, `cinema4d`); validates `comp.renderers` |
| `ae_make_3d` | `tools/scene3d.ts` | `tools/scene3d.jsx` | M | none / Y / N | Toggle `threeDLayer` switch on one or multiple layers |
| `ae_set_extrusion` | `tools/scene3d.ts` | `tools/scene3d.jsx` | M | none / Y / feature | Set 3D extrusion depth & bevels (auto-switches renderer via `comp.renderers`) |
| `ae_set_material` | `tools/scene3d.ts` | `tools/scene3d.jsx` | M | none / Y / N | Set 3D material options (shadows, diffuse, specular, metal, reflection, etc.) |
| `ae_import_3d_model` | `tools/scene3d.ts` | `tools/scene3d.jsx` | M | exists / Y / feature | Import `.glb`/`.gltf`/`.obj` into AE 2024+ 3D comp |
| `ae_create_3d_primitive` | `tools/scene3d.ts` | `tools/scene3d.jsx` | M | none / Y / feature | Create procedural extruded 3D shape primitive (`box`, `cylinder`, `plane`, `ring`) |
| `ae_arrange_3d` | `tools/scene3d.ts` | `tools/scene3d.jsx` | M | none / Y / N | Arrange 3D layers in spatial patterns (`grid`, `circle`, `spiral`, `depthStack`, `random`, `helix`) |
| `ae_camera_rig` | `tools/camera.ts` | `tools/camera.jsx` | M | none / Y / N | Create camera parented to 3D null controller rig |
| `ae_camera_move` | `tools/camera.ts` | `tools/camera.jsx` | M | none / Y / N | Author 3D camera move (`orbit`, `dollyIn`, `flyThrough`, `spiral`, `whipTo`, etc.) |
| `ae_camera_look_at` | `tools/camera.ts` | `tools/camera.jsx` | M | none / Y / N | Bind camera Point of Interest to target 3D layer via expression |
| `ae_set_depth_of_field` | `tools/camera.ts` | `tools/camera.jsx` | M | none / Y / N | Configure camera DoF, aperture, blur level, and optional focus tracking |
| `ae_add_camera_shake` | `tools/camera.ts` | `tools/camera.jsx` | M | none / Y / N | Add procedural handheld camera shake expression |
| `ae_setup_lighting` | `tools/lighting.ts` | `tools/lighting.jsx` | M | none / Y / N | Deploy 3D lighting rig preset (`threePoint`, `dramatic`, `neon`, `studio`, `sunset`, `moody`, `soft`) |
| `ae_set_light` | `tools/lighting.ts` | `tools/lighting.jsx` | M | none / Y / N | Adjust light intensity, color, cone angle/feather, shadow darkness/diffusion |
| `ae_add_environment_light` | `tools/lighting.ts` | `tools/lighting.jsx` | M | none / Y / feature | Add AE 2024+ IBL Environment Light (checks `typeof LightType.ENVIRONMENT`) |
| `ae_create_3d_text` | `tools/scenes.ts` | `tools/scenes.jsx` | M | none / Y / N | Generate 3D extruded text scene with bevels, materials, lights, camera, floor |
| `ae_create_3d_scene` | `tools/scenes.ts` | `tools/scenes.jsx` | M | none / Y / N | Generate preset 3D scene (`extrudedLogoReveal`, `floatingCards`, `cubeGrid`, `infiniteTunnel`, etc.) |
| `ae_list_3d_presets` | `tools/scenes.ts` | `tools/scenes.jsx` | R | none / N / N | List built-in 3D scene presets |

### 1.10 Audio, Markers & Beat Detection (7 tools — `audio.ts` [6], `analysis.ts` [1])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_set_audio_level` | `tools/audio.ts` | `tools/audio.jsx` | M | none / Y / N | Set static audio gain in dB |
| `ae_fade_audio` | `tools/audio.ts` | `tools/audio.jsx` | M | none / Y / N | Keyframe audio fade-in / fade-out ramps |
| `ae_duck_audio` | `tools/audio.ts` | `tools/audio.jsx` | M | none / Y / N | Auto-duck background music under dialogue layer |
| `ae_audio_to_keyframes` | `tools/audio.ts` | `tools/audio.jsx` | M | none / Y / N | Convert audio amplitude to keyframe sliders (via menu command `"Convert Audio to Keyframes"`) |
| `ae_add_markers` | `tools/audio.ts` | `tools/audio.jsx` | M | none / Y / N | Add comp or layer markers with comment & duration |
| `ae_cut_to_markers` | `tools/audio.ts` | `tools/audio.jsx` | M | none / Y / N | Snap and sequence video layers to composition markers |
| `ae_detect_beats` | `tools/analysis.ts` | `tools/analysis.jsx` | M | none / Y / N | Detect beats/BPM on audio layer (via temp Audio Amplitude layer) and optionally place comp markers |

### 1.11 Render & Quality (11 tools — `render.ts` [10], `quality.ts` [1])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_list_output_templates` | `tools/render.ts` | `tools/render.jsx` | R | none / N / N | List AE Render Settings & Output Module templates + preset mapping |
| `ae_render` | `tools/render.ts` | `tools/render.jsx` | M | resolve+exists / N / N | Render comp via AME (`mode='ame'`) or AE RenderQueue (`mode='ae'`) |
| `ae_render_status` | `tools/render.ts` | `NODE` | R | resolve+exists / N/A / N | Poll output file existence, size, growth, and mtime on disk |
| `ae_batch_render` | `tools/render.ts` | `tools/render.jsx` | M | exists / N / N | Queue multiple comps for render with per-comp presets |
| `ae_render_job_start` | `tools/render.ts` | `tools/comps.jsx` + `NODE` | M | resolve / N / N | Spawn non-blocking headless `aerender` CLI job tracked in `render_jobs.json` |
| `ae_render_job_status` | `tools/render.ts` | `NODE` | R | none / N/A / N | Query live frame progress, percent, elapsed time, and logs of `aerender` job |
| `ae_render_job_cancel` | `tools/render.ts` | `NODE` | D | none / N/A / N | Terminate active background `aerender` process (no `confirm`) |
| `ae_render_job_list` | `tools/render.ts` | `NODE` | R | none / N/A / N | List all tracked `aerender` background jobs |
| `ae_export_frame` | `tools/render.ts` | `tools/preview.jsx` | M | resolve+exists / N / N | Export still PNG/JPG frame to disk and return MCP image |
| `ae_export_gif` | `tools/render.ts` | `tools/preview.jsx` | M | resolve+exists / N / N | Export frame sequence and compile animated GIF (or PNG fallback) |
| `ae_set_quality_mode` | `tools/quality.ts` | `tools/quality.jsx` | M | none / Y / feature | Toggle comp/project between `draft` (8bpc, half-res) and `final` (16/32bpc, motion blur, full-res, Advanced 3D) |

### 1.12 Templates & Essential Graphics (6 tools — `templates.ts` [6])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_add_to_essential_graphics` | `tools/templates.ts` | `tools/templates.jsx` | M | none / Y / feature | Expose layer property in comp's Essential Graphics panel |
| `ae_export_mogrt` | `tools/templates.ts` | `tools/templates.jsx` | M | resolve+exists / N / feature | Export comp as `.mogrt` Motion Graphics Template |
| `ae_replace_text_batch` | `tools/templates.ts` | `tools/templates.jsx` | M | none / Y / N | Atomic batch text replacement across text layers in comp |
| `ae_generate_versions` | `tools/templates.ts` | `tools/templates.jsx` + `render.jsx` | M | exists / Y / N | Duplicate master comp per data row with text/color overrides (+ optional render) |
| `ae_render_mogrt` | `tools/templates.ts` | `tools/templates.jsx` | M | resolve+exists / N / feature | Near-duplicate of `ae_export_mogrt` (calls identical `getComp` + `ae_export_mogrt` JSX) |
| `ae_batch_csv_replace` | `tools/templates.ts` | `tools/templates.jsx` + `render.jsx` | M | resolve+exists / N / N | Parse CSV string/file → run `ae_generate_versions` (+ optional render) |

### 1.13 QA, Preview, Computer Vision & Reference Matching (12 tools — `qa.ts` [3], `preview.ts` [4], `vision.ts` [2], `reference.ts` [3])

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_get_layer_bounds` | `tools/qa.ts` | `tools/qa.jsx` | R | none / N / N | Compute 2D comp-space bounding boxes & opacity for visible layers at time `t` |
| `ae_qa_check` | `tools/qa.ts` | `tools/qa.jsx` + `preview.jsx` | R | none / N / N | Automated QA: title-safe margins, clipped/overlapping text, `expressionError`, missing footage, disabled effects, 0-opacity, out-of-bounds keys, flicker, tiny text, low contrast, static opening |
| `ae_timeline_summary` | `tools/qa.ts` | `tools/qa.jsx` | R | none / N / N | Structured summary of layer stack, timing, types, 3D, keyframed props, effects, expressions |
| `ae_preview_frame` | `tools/preview.ts` | `tools/preview.jsx` | R | none / N / N | Render preview frame via `saveFrameToPng` and return image |
| `ae_contact_sheet` | `tools/preview.ts` | `tools/preview.jsx` + `comps.jsx` | R | none / N / N | Render multi-frame timestamped contact sheet grid across comp/work area |
| `ae_preview_layer_isolated` | `tools/preview.ts` | `tools/preview.jsx` | R | none / N / N | Temporarily solo layer, render frame, restore solo states |
| `ae_set_preview_time` | `tools/preview.ts` | `tools/preview.jsx` | M | none / N / N | Move comp playhead (`comp.time`) to specified seconds |
| `ae_measure_frame` | `tools/vision.ts` | `tools/preview.jsx` + `NODE` | R | resolve / N / N | Optical CV metrics on rendered frame (brightness, RMS contrast, blur, clipping, dominant colors) |
| `ae_measure_comp` | `tools/vision.ts` | `tools/preview.jsx` + `comps.jsx` | R | none / N / N | Multi-frame temporal optical stability (flicker, clipping, contrast drops) |
| `ae_analyze_reference` | `tools/reference.ts` | `NODE` | R | exists / N/A / N | K-means 6-color palette + luminance/contrast/saturation analysis of reference image |
| `ae_compare_to_reference` | `tools/reference.ts` | `tools/preview.jsx` + `NODE` | R | exists / N / N | Side-by-side visual comparison of reference image vs rendered comp frame |
| `ae_create_style_from_reference` | `tools/reference.ts` | `NODE` | M | exists / N/A / N | Analyze reference image and write persistent style JSON to `/styles` |

### 1.14 Director: Brand, Styles, Storyboard & Recipes (11 tools — `server/src/director/*.ts`)

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `ae_set_brand_kit` | `director/brand.ts` | `NODE` | M | none / N/A / N | Persist brand kit (colors, fonts, logo, style) to `~/.ae-bridge/brand.json` |
| `ae_get_brand_kit` | `director/brand.ts` | `NODE` | R | none / N/A / N | Read active brand kit (or default tech kit) |
| `ae_list_styles` | `director/styles.ts` | `NODE` | R | none / N/A / N | List built-in & custom design styles with active indicator |
| `ae_get_style` | `director/styles.ts` | `NODE` | R | none / N/A / N | Get full style spec (optional brand kit overlay) |
| `ae_set_active_style` | `director/styles.ts` | `NODE` | M | none / N/A / N | Persist active design style to `~/.ae-bridge/state.json` |
| `ae_build_storyboard` | `director/storyboard.ts` | `tools/director.jsx` | M | resolve / Y / N | Assemble multi-scene master comp from Storyboard spec (precomps, transitions, audio, looks, QA, save) |
| `ae_update_scene` | `director/storyboard.ts` | `tools/director.jsx` | M | none / Y / N | Rebuild single scene precomp inside existing storyboard |
| `ae_storyboard_schema` | `director/storyboard.ts` | `NODE` | R | none / N/A / N | Return Storyboard JSON schema + working example |
| `ae_list_recipes` | `director/recipes.ts` | `NODE` | R | none / N/A / N | List built-in video production recipes (`/recipes/*.json`) |
| `ae_get_recipe` | `director/recipes.ts` | `NODE` | R | none / N/A / N | Get full recipe template definition and input schema |
| `ae_run_recipe` | `director/recipes.ts` | `tools/director.jsx` | M | none / Y / N | Fill recipe placeholders and execute via `ae_build_storyboard` |

### 1.15 Blender & Blender-AE Sync (17 tools — `blender.ts` [14], `blenderAE.ts` [3])

*(Note: `/blender` Python engine is untouched and out of scope for AE scripting gaps.)*

| Tool | Source | Target | Mode | P / U / V | Capability |
|---|---|---|---|---|---|
| `blender_status` | `tools/blender.ts` | `NODE` | R | exists / N/A / N | Detect Blender executable, GPU acceleration, version, asset dirs |
| `blender_set_path` | `tools/blender.ts` | `NODE` | M | none / N/A / N | Persist Blender executable path in `~/.ae-bridge/state.json` |
| `blender_preview` | `tools/blender.ts` | `NODE` | R | exists / N/A / N | Render fast 960px EEVEE single-frame preview image |
| `blender_render` | `tools/blender.ts` | `NODE` | M | none / N/A / N | Dispatch async headless Blender photoreal render job |
| `blender_job_status` | `tools/blender.ts` | `NODE` | R | none / N/A / N | Poll progress, frames, hardware, and output paths of Blender job |
| `blender_cancel_job` | `tools/blender.ts` | `NODE` | D | none / N/A / N | Abort active Blender render job & terminate process (no `confirm`) |
| `blender_save_blend` | `tools/blender.ts` | `NODE` | M | none / N/A / N | Build SceneSpec and save editable `.blend` file |
| `blender_list_presets` | `tools/blender.ts` | `NODE` | R | none / N/A / N | List PBR materials, lighting rigs, camera moves, physics, GeoNodes presets |
| `blender_3d_title` | `tools/blender.ts` | `NODE` | M | none / N/A / N | Generate photoreal 3D title card render job |
| `blender_logo_reveal` | `tools/blender.ts` | `NODE` | M | none / N/A / N | Extrude SVG logo in Blender and render reveal |
| `blender_product_shot` | `tools/blender.ts` | `NODE` | M | none / N/A / N | Render 3D model (`.glb`/`.gltf`/`.obj`/`.fbx`) commercial turntable/orbit |
| `blender_physics_shot` | `tools/blender.ts` | `NODE` | M | none / N/A / N | Simulate physics (`dropAndBounce`, `shatter`, `clothReveal`, etc.) and render |
| `blender_hdri_fetch` | `tools/blender.ts` | `NODE` | M | exists / N/A / N | Download CC0 HDRIs from Poly Haven into `~/.ae-bridge/hdri` or list local HDRIs |
| `blender_validate_spec` | `tools/blender.ts` | `NODE` | R | none / N/A / N | Validate Blender `SceneSpec` JSON schema before rendering |
| `ae_import_blender_render` | `tools/blenderAE.ts` | `tools/blenderImport.jsx` | M | resolve / Y / N | Import Blender color+depth pass sequence, sync `camera.json` keyframes & 3D nulls |
| `ae_depth_effects` | `tools/blenderAE.ts` | `tools/blenderImport.jsx` | M | none / Y / N | Apply DoF lens blur / distance fog driven by Z-depth layer (calls AE 2023+ `setTrackMatte` unguarded) |
| `ae_import_3d_asset` | `tools/blenderAE.ts` | `tools/footage.jsx` + `NODE` | M | resolve+exists / Y / N | Import 3D asset (`.glb`/`.gltf`/`.usd*`/`.fbx`/`.obj`) into AE or Blender pipeline |

**Inventory Verification Total**: `8 + 18 + 22 + 7 + 1 + 18 + 15 + 14 + 18 + 7 + 11 + 6 + 12 + 11 + 17 = 185` tools across 41 modules.

---

## 2. Capability Gap Analysis (vs. After Effects Scripting Guide)

Priority ranking reflects direct usefulness to an autonomous motion-design agent:
- **P0 (Critical)**: Core compositing/motion-graphics primitive missing today; forces agents either to fail or fall back to raw ExtendScript (`ae_execute_extendscript`).
- **P1 (High)**: Frequently needed production workflow capability with clean ExtendScript API support.
- **P2 (Medium)**: Useful polish, introspection, or specialized workflow capability.

> **Anti-Duplication Rule for Phase 2**: Before adding any new tool, check the **"Already Exists"** column below. Extend existing tools with optional parameters where backward-compatible rather than introducing overlapping tools (and note that `ae_render_mogrt` is already a near-duplicate of `ae_export_mogrt` — do not add more duplicates).

### 2.1 Project

- **Already Exists (Do Not Duplicate)**: `ae_save_project`, `ae_open_project`, `ae_new_project`, `ae_project_status`, `ae_organize_project`, `ae_reduce_project`, `ae_checkpoint`, `ae_list_checkpoints`, `ae_restore_checkpoint`, `ae_import_files`, `ae_import_folder`, `ae_list_footage`, `ae_interpret_footage`, `ae_replace_footage`, `ae_create_comp_from_footage`, `ae_delete_item`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P1** | **Project cleanup (`removeUnusedFootage` & `consolidateFootage`)** | `app.project.removeUnusedFootage()`, `app.project.consolidateFootage()` | All | New tool `ae_cleanup_project` (actions: `removeUnused`, `consolidate`; destructive flag/confirm for removal) |
| **P1** | **Project color depth & color management** | `app.project.bitsPerChannel` (`8`/`16`/`32`), `app.project.workingSpace`, `app.project.listColorProfiles()` | All | New tool `ae_project_color_settings` (get/set `bitsPerChannel` & `workingSpace`, list profiles) — note `ae_set_quality_mode` only toggles draft/final presets |
| **P1** | **Missing footage & missing/substituted font audit** | `AVItem.footageMissing`, `FileSource.missingFootagePath`; `app.fonts.missingOrSubstitutedFonts` | Missing footage: All; Fonts: **AE 24.0+** | New read-only tool `ae_audit_missing_assets` (also surface in `ae_qa_check` / `ae_project_status`) |
| **P1** | **Folder / bin management & item labels** | `ItemCollection.addFolder(name)`, `Item.parentFolder`, `Item.label` (`0..16`), `Item.name` | All | New tool `ae_manage_project_item` (create folder, move item to folder, rename, set label `0..16`) |
| **P2** | **Footage proxy management** | `AVItem.setProxy(file)`, `setProxyWithSequence(file, forceAlpha)`, `setProxyToNone()`, `useProxy`, `proxySource` | All | New tool `ae_set_proxy` (attach/toggle/clear proxy) |
| **P2** | **Replace footage with image sequence** | `FootageItem.replaceWithSequence(file, forceAlphabetical)` | All | Extend `ae_replace_footage` with optional `sequence?: boolean`, `forceAlphabetical?: boolean` |
| **P2** | **Explicit project close** | `app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES \| SAVE_CHANGES \| PROMPT_TO_SAVE_CHANGES)` | All | New tool `ae_close_project` (with `save` option & `confirm: true` when discarding changes) |

### 2.2 Compositions & Layers

- **Already Exists (Do Not Duplicate)**: `ae_create_comp`, `ae_list_comps`, `ae_get_comp`, `ae_update_comp`, `ae_open_comp`, `ae_precompose`, `ae_duplicate_comp`, `ae_add_solid`, `ae_add_null`, `ae_add_camera`, `ae_add_light`, `ae_list_layers`, `ae_update_layer`, `ae_set_transform`, `ae_duplicate_layer`, `ae_delete_layer`, `ae_reorder_layer`, `ae_trim_layer`, `ae_split_layer`, `ae_sequence_layers`, `ae_ripple_delete`, `ae_fit_layer`, `ae_enable_time_remap`, `ae_set_frame_blending`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P0** | **Track Mattes (set / remove / inspect)** | **AE 23.0+**: `AVLayer.setTrackMatte(matteLayer, TrackMatteType.*)`, `removeTrackMatte()`, `trackMatteLayer`; **Legacy (<23.0)**: `AVLayer.trackMatteType` | `setTrackMatte`: **AE 23.0+**; legacy: All | New tool `ae_set_track_matte` with runtime version/method check (`typeof layer.setTrackMatte === "function"`), supporting `ALPHA`, `ALPHA_INVERTED`, `LUMA`, `LUMA_INVERTED`, `NONE`; also expose `trackMatteLayer`/`trackMatteType` in `ae_list_layers` |
| **P0** | **Missing layer switches on `ae_update_layer`** | `AVLayer.motionBlur`, `guideLayer`, `collapseTransformation`, `adjustmentLayer`, `audioEnabled`; `Layer.setParentWithJump(parent)` | All | Extend existing `ae_update_layer` schema with optional `motionBlur`, `guideLayer`, `collapseTransformation`, `adjustmentLayer`, `audioEnabled`, `parentWithJump` (do NOT create a duplicate tool) |
| **P1** | **Comp-level render/display switches** | `CompItem.hideShyLayers`, `motionBlur`, `frameBlending`, `draft3d`, `resolutionFactor` | All | Extend existing `ae_update_comp` with optional switches (and report them in `ae_get_comp`) |
| **P1** | **Layer Styles editing (for existing styles)** | `layer.property("ADBE Layer Styles")` (`dropShadow/*`, `innerShadow/*`, `outerGlow/*`, `stroke/*`, `gradientOverlay/*`, etc.) | All | New tool `ae_set_layer_style` to read/edit properties of already-present Layer Styles (explicitly documenting in description & `LIMITATIONS.md` that adding new styles requires applying an `.ffx` preset via `layer.applyPreset()`) |
| **P2** | **Precompose `moveAllAttributes === false` multi-layer guard** | `LayerCollection.precompose(indices, name, moveAllAttributes)` | All | `moveAllAttributes` is already exposed & wired on `ae_precompose` (`comps.ts:113`, `comps.jsx:135-136`); add explicit validation error when `moveAllAttributes === false` and `layerRefs.length > 1` (AE only allows `false` for a single layer) |

### 2.3 Shapes & Masks

- **Already Exists (Do Not Duplicate)**: `ae_add_shape` (creates a single parametric `rectangle`, `ellipse`, `star`, or `polygon` shape layer with fill/stroke/roundness).

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P0** | **Masks CRUD (path, mode, feather, expansion, opacity, invert)** | `layer.property("ADBE Mask Parade").addProperty("ADBE Mask Atom")`, `MaskPropertyGroup.maskMode` (`MaskMode.*`), `inverted`, `ADBE Mask Shape` (`new Shape()` with `vertices`, `inTangents`, `outTangents`, `closed`), `ADBE Mask Feather`, `ADBE Mask Opacity`, `ADBE Mask Expansion` | All | New tools: `ae_add_mask` (rectangle/ellipse/custom Bezier `Shape`), `ae_update_mask` (shape/mode/feather/expansion/opacity/inverted), `ae_list_masks`, `ae_remove_mask` (`confirm: true`) |
| **P0** | **Custom Bezier vector paths on Shape Layers** | `ADBE Root Vectors Group` → `ADBE Vector Group` → `ADBE Vector Shape - Group` → `ADBE Vector Shape` (`new Shape()` with `vertices`, `inTangents`, `outTangents`, `closed`), `ADBE Vector Graphic - Fill`, `ADBE Vector Graphic - Stroke`, `ADBE Vector Graphic - G-Fill` / `G-Stroke` | All | New tool `ae_add_shape_path` (or extend `ae_add_shape` + add group/path builder `ae_add_shape_group` for multi-group custom Bezier shapes, dashes, line caps/joins, gradients) |
| **P0** | **Shape Layer Path Operators (Trim Paths, Repeater, Merge, Wiggle, Offset, Round Corners)** | `ADBE Vector Filter - Trim`, `ADBE Vector Filter - Repeater`, `ADBE Vector Filter - Merge`, `ADBE Vector Filter - Roughen` (Wiggle Paths), `ADBE Vector Filter - Wiggler` (Wiggle Transform), `ADBE Vector Filter - Offset`, `ADBE Vector Filter - RC` (Round Corners) | All | New tool `ae_add_shape_operator` targeting a shape layer or named `ADBE Vector Group`, exposing exact operator parameters (start/end/offset for Trim, copies/transform for Repeater, merge mode, etc.) |

### 2.4 Text

- **Already Exists (Do Not Duplicate)**: `ae_add_text` (point text with text/font/fontSize/fillColor/justification/position), `ae_create_title_card`, `ae_create_lower_third`, `ae_apply_title_preset`, `ae_add_text_animator` (Range & Wiggly selectors), `ae_replace_text_batch`, `ae_transcribe_audio`, `ae_kinetic_captions`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P0** | **Rich `TextDocument` inspection & editing** | `ADBE Text Document` (`text`, `font`, `fontSize`, `fillColor`, `applyFill`, `strokeColor`, `applyStroke`, `strokeWidth`, `strokeOverFill`, `tracking`, `leading`, `autoLeading`, `baselineShift`, `justification`, `fauxBold`, `fauxItalic`, `allCaps`, `smallCaps`, `boxText`, `boxTextSize`) | All | New tool `ae_update_text` (and `ae_get_text_document`) to inspect and modify full character/paragraph attributes without recreating the layer |
| **P0** | **Paragraph / Box Text creation & sizing** | `LayerCollection.addBoxText([width, height], sourceText)`, `TextDocument.boxTextSize` | All | Extend `ae_add_text` with optional `boxSize?: [number, number]`, `tracking`, `leading`, `strokeColor`, `strokeWidth` (uses `addBoxText` when `boxSize` is provided) |
| **P1** | **Font discovery & missing-font verification (AE 24.0+)** | `app.fonts.allFonts`, `app.fonts.missingOrSubstitutedFonts`, `FontObject` (`familyName`, `styleName`, `postScriptName`, `technology`, `designAxesData`), `TextDocument.fontObject` | **AE 24.0+** | New read-only tool `ae_list_fonts` (search installed fonts by family/PostScript name + flag missing/substituted fonts; graceful fallback message on `< AE 24.0`) |
| **P1** | **Text on Path** | `ADBE Text Path Options`: `ADBE Text Path` (mask index), `ADBE Text Reverse Path`, `ADBE Text Perpendicular To Path`, `ADBE Text Force Align Path`, `ADBE Text First Margin`, `ADBE Text Last Margin` | All | New tool `ae_set_text_path` (binds text layer to an existing mask path on the layer and sets margin/alignment options) |
| **P1** | **Text Animator Expression Selector** | `ADBE Text Expressible Selector` under `ADBE Text Animator` | All | Extend existing `ae_add_text_animator` to support `selectorType: "expression"` alongside `"range"` and `"wiggly"` |
| **P2** | **Per-character / sub-range text styling (AE 24.2/24.3+)** | `TextDocument.characterRange(startIndex, count)` | **AE 24.2 / 24.3+** *(unverified exact minor boundary — gate via runtime feature check)* | New tool `ae_style_text_range` guarded by `typeof doc.characterRange === "function"` |

### 2.5 Animation

- **Already Exists (Do Not Duplicate)**: `ae_list_properties`, `ae_get_property`, `ae_set_property`, `ae_add_keyframes` (temporal ease + interpolation), `ae_remove_keyframes`, `ae_set_expression`, `ae_animate`, `ae_describe_property_tree`, `ae_apply_motion_curve`, `ae_stagger`, `ae_add_expression_control` (all 8 types), `ae_link_property`, `ae_apply_rig`, `ae_list_rigs`, `ae_bake_expression`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P1** | **Spatial motion path tangents & roving keyframes** | `Property.setSpatialTangentsAtKey(keyIndex, inTangent, outTangent)`, `setSpatialAutoBezierAtKey`, `setSpatialContinuousAtKey`, `setRovingAtKey(keyIndex, bool)` (spatial props only; roving on intermediate keys only) | All | New tool `ae_set_spatial_keyframe` (or extend `ae_add_keyframes` schema with optional `inSpatialTangent`, `outSpatialTangent`, `roving`) |
| **P1** | **Dropdown Control menu items configuration** | `Property.isDropdownEffect`, `Property.setPropertyParameters(stringArray)` on `ADBE Dropdown Control-0001` | **AE 17.0.1+** | Extend existing `ae_add_expression_control` with optional `items?: string[]` (validating no empty strings, duplicates, or `"|"`) + standalone `ae_set_dropdown_items` if editing existing controls |
| **P1** | **Expression enable/disable toggle & bulk `autoFixExpressions`** | `Property.expressionEnabled`, `Property.expressionError`, `app.project.autoFixExpressions(oldText, newText)` | All | Extend `ae_set_expression` with optional `enabled?: boolean` (toggle without wiping expression text) and add `ae_autofix_expressions` for bulk broken-expression repair |
| **P2** | **Keyframe query/modification by index (in/out interpolation split)** | `Property.setInterpolationTypeAtKey(k, inType, outType)`, `keyInSpatialTangent`, `keyOutSpatialTangent`, `keyRoving` | All | Extend `ae_add_keyframes` (`inEase` / `outEase` separate interpolation types) and include spatial tangents & `roving` in `ae_get_property` output |

### 2.6 Effects

- **Already Exists (Do Not Duplicate)**: `ae_list_installed_effects`, `ae_add_effect`, `ae_set_effect_property`, `ae_list_layer_effects`, `ae_remove_effect`, `ae_color_grade`, `ae_apply_lut`, `ae_add_adjustment_grade`, `ae_apply_look`, `ae_list_looks`, `ae_apply_distortion`, `ae_add_light_effect`, `ae_add_audio_visualizer`, `ae_add_particles`, `ae_list_particle_presets`, `ae_create_background`, `ae_finish_pass`, `ae_remove_finish_pass`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P0** | **Apply `.ffx` Animation Presets** | `Layer.applyPreset(File)` | All | New tool `ae_apply_preset` (path-validated against `AE_BRIDGE_ALLOWED_DIRS`; also unlocks applying pre-authored Layer Styles and complex Curves/Levels setups) |
| **P0** | **`PropertyValueType` safety & `CUSTOM_VALUE` / `NO_VALUE` guard** | `Property.propertyValueType` (`CUSTOM_VALUE`, `NO_VALUE`, `LAYER_INDEX`, `MASK_INDEX`, `COLOR`, etc.) | All | Harden `ae_list_layer_effects`, `ae_add_effect`, `ae_set_effect_property`, `ae_get_property`, `ae_set_property` so `CUSTOM_VALUE`/`NO_VALUE` properties return clean structured metadata (`unreadable: true, valueType: "CUSTOM_VALUE"`) instead of throwing, and support `LAYER_INDEX` / `MASK_INDEX` cleanly |
| **P1** | **Effect toggle (`enabled`), rename & reorder** | `PropertyGroup.enabled`, `PropertyGroup.name`, `PropertyGroup.moveTo(newIndex)` on effects inside `ADBE Effect Parade` | All | New tool `ae_update_effect` (enable/disable, rename, reorder effect stack index) |

### 2.7 3D

- **Already Exists (Do Not Duplicate)**: `ae_set_3d_renderer`, `ae_make_3d`, `ae_set_extrusion`, `ae_set_material`, `ae_import_3d_model`, `ae_create_3d_primitive`, `ae_arrange_3d`, `ae_add_camera`, `ae_camera_rig`, `ae_camera_move`, `ae_camera_look_at`, `ae_set_depth_of_field`, `ae_add_camera_shake`, `ae_add_light`, `ae_setup_lighting`, `ae_set_light`, `ae_add_environment_light`, `ae_create_3d_text`, `ae_create_3d_scene`, `ae_list_3d_presets`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P1** | **Camera full options read/update (zoom, focusDistance, filmSize, autoOrient)** | `ADBE Camera Options Group` (`ADBE Camera Zoom`, `Focus Distance`, `Aperture`, `Blur Level`), `Layer.autoOrient` (`AutoOrientType.*`) | All | Extend `ae_set_depth_of_field` or add `ae_update_camera` to control `zoom`, `focusDistance`, `aperture`, `blurLevel`, and `autoOrient` (works for 2D/3D path orient too) |
| **P2** | **Curved plane 3D geometry options** | `ADBE Plane Options Group`: `ADBE Plane Curvature`, `ADBE Plane Subdivision` | Cinema 4D / Advanced 3D renderer | Extend `ae_set_extrusion` (or add `ae_set_3d_geometry`) to support `curvature` & `subdivision` on 3D solid/footage planes |
| **P2** | **Environment Light `lightSource` binding (AE 24.3+)** | `LightLayer.lightSource` (`LightType.ENVIRONMENT`) | **AE 24.3+** | Verify/expose HDR/EXR footage binding & version check on existing `ae_add_environment_light` |

### 2.8 Audio

- **Already Exists (Do Not Duplicate)**: `ae_set_audio_level`, `ae_fade_audio`, `ae_duck_audio`, `ae_audio_to_keyframes`, `ae_add_markers`, `ae_cut_to_markers`, `ae_detect_beats`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P1** | **Read/list/remove markers & full `MarkerValue` metadata** | `comp.markerProperty` / `layer.markerProperty`, `MarkerValue` (`comment`, `duration`, `chapter`, `url`, `frameTarget`, `cuePointName`, `getParameters`/`setParameters`) | All | New tools `ae_list_markers` & `ae_remove_markers` (`confirm: true`), and extend `ae_add_markers` with optional `chapter`, `cuePointName`, `params` |
| **P1** | **Stereo per-channel audio levels & `audioEnabled` mute toggle** | `AVLayer.hasAudio`, `AVLayer.audioEnabled`, `AVLayer.audioActive`, `ADBE Audio Levels` (`[leftDb, rightDb]`) | All | Extend `ae_set_audio_level` to accept stereo `[leftDb, rightDb]` and `enabled?: boolean` (in addition to `ae_update_layer`), and expose `hasAudio`/`audioEnabled` in `ae_list_layers` |
| **P2** | **Locale-independent audio beat/amplitude analysis** | Pure ExtendScript cannot read raw PCM (see `docs/LIMITATIONS.md`); `ae_audio_to_keyframes` & `ae_detect_beats` currently call `app.findMenuCommandId("Convert Audio to Keyframes")` (English UI only) | N/A (Node/FFmpeg) | Document limitation clearly; optionally add Node-side FFmpeg/WAV beat analysis fallback so `ae_detect_beats` works on non-English AE installs |

### 2.9 Render

- **Already Exists (Do Not Duplicate)**: `ae_list_output_templates`, `ae_render`, `ae_render_status`, `ae_batch_render`, `ae_render_job_start`, `ae_render_job_status`, `ae_render_job_cancel`, `ae_render_job_list`, `ae_export_frame`, `ae_export_gif`, `ae_set_quality_mode`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P1** | **AE RenderQueue inspection, item removal & control** | `app.project.renderQueue` (`numItems`, `rendering`, `canQueueInAME`, `item(i)`, `pauseRendering`, `stopRendering`), `RenderQueueItem` (`status`, `render`, `remove()`, `applyTemplate`), `OutputModule` (`file`, `postRenderAction`, `saveAsTemplate`) | All | New tools `ae_list_render_queue` (read-only status of all `RQItemStatus.*` items) and `ae_manage_render_queue` (toggle `render`, remove/clear items with `confirm: true`, set `postRenderAction`) |
| **P2** | **Save Output Module template** | `OutputModule.saveAsTemplate(name)` | All | Optional action in `ae_manage_render_queue` or dedicated `ae_save_output_template` |

### 2.10 Templates (Essential Graphics / MOGRT)

- **Already Exists (Do Not Duplicate)**: `ae_add_to_essential_graphics`, `ae_export_mogrt`, `ae_render_mogrt` *(near-duplicate of `ae_export_mogrt`)*, `ae_replace_text_batch`, `ae_generate_versions`, `ae_batch_csv_replace`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P1** | **Essential Graphics Media Replacement (AVLayer)** | `AVLayer.canAddToMotionGraphicsTemplate(comp)`, `AVLayer.addToMotionGraphicsTemplateAs(comp, name)`, `CompItem.motionGraphicsTemplateName` | **AE 18.0+** (media replacement); **AE 15.0+** (template name) | Extend `ae_add_to_essential_graphics` (allow omitting `path` to add an `AVLayer` as a Media Replacement dropzone + set `templateName`) |
| **P1** | **Nested Essential Properties inspection & override** | `layer.property("ADBE Layer Overrides")` on precomp `AVLayer`, `Property.essentialPropertySource`, `Property.canSetAlternateSource`, `Property.setAlternateSource(newSource)` | **AE 22.0+** (`essentialPropertySource` / alternate source) | New tools `ae_list_essential_properties` & `ae_set_essential_property` (enables reusable Master Properties / data-driven precomp instances without duplicating comps) |
| **P2** | **Consolidate duplicate `ae_render_mogrt`** | — | All | Deprecate (do not remove abruptly to preserve compatibility) `ae_render_mogrt` in favor of `ae_export_mogrt` |

### 2.11 QA

- **Already Exists (Do Not Duplicate)**: `ae_get_layer_bounds`, `ae_qa_check` (title-safe, clipped/overlapping text, `expressionError`, missing footage, disabled effects, 0-opacity, out-of-bounds keys, flicker, tiny text, low contrast, static opening), `ae_timeline_summary`, `ae_preview_frame`, `ae_contact_sheet`, `ae_preview_layer_isolated`, `ae_set_preview_time`, `ae_measure_frame`, `ae_measure_comp`, `ae_analyze_reference`, `ae_compare_to_reference`, `ae_create_style_from_reference`.

| Priority | Gap | AE ExtendScript API | Min AE Version | Phase 2 Recommendation |
|---|---|---|---|---|
| **P1** | **Missing/substituted fonts check in QA** | `app.fonts.missingOrSubstitutedFonts` | **AE 24.0+** | Add font-health check inside existing `ae_qa_check` (gated via `typeof app.fonts !== "undefined"`) |
| **P1** | **Dedicated expression linter & project-wide error scan** | Recursive walk of `Property.expressionError` & `Property.expressionEnabled` across all comps | All | Add optional `scope: "project"` to `ae_qa_check` or new read-only `ae_lint_expressions` (currently `ae_qa_check` only scans one comp) |
| **P2** | **Explicit `actionSafe` (90%) alongside `titleSafe` (80%) & comp spec validation** | `CompItem.width`, `height`, `frameRate`, `pixelAspect`, `resolutionFactor` + `AVLayer.sourceRectAtTime` | All | Extend `ae_qa_check` to report action-safe (5% inset) vs. title-safe (10% inset) and flag non-square `pixelAspect` / non-full `resolutionFactor` before final export |

### 2.12 Blender & Blender-AE Sync

- **Already Exists**: 14 `blender_*` tools + 3 AE-side sync tools (`ae_import_blender_render`, `ae_depth_effects`, `ae_import_3d_asset`).
- **Scope Note**: The `/blender` Python rendering engine is explicitly preserved as-is and out of scope for AE ExtendScript gap filling.
- **One AE-Side Compatibility Bug to Fix (P1)**: `ae_depth_effects` (`cep-panel/jsx/tools/blenderImport.jsx:183`) calls AE 2023+ `layer.setTrackMatte(...)` without checking AE version or `typeof layer.setTrackMatte === "function"`, which will throw on AE `< 23.0`. Guard with runtime feature detection + legacy fallback.

---

### 2.13 Consolidated Phase 2 Priority Summary

| Priority | Capabilities to Add / Extend |
|---|---|
| **P0 (Critical)** | Track Mattes (`ae_set_track_matte`), Layer Switches on `ae_update_layer` (`motionBlur`, `guideLayer`, `collapseTransformation`, `adjustmentLayer`, `audioEnabled`, `parentWithJump`), Masks CRUD (`ae_add_mask` / `update` / `list` / `remove`), Custom Bezier Shape Paths (`ae_add_shape_path`), Shape Operators (`ae_add_shape_operator`: Trim/Repeater/Merge/Wiggle/Offset/Round Corners), Rich `TextDocument` Read/Edit (`ae_get_text_document` / `ae_update_text`) + Box Text on `ae_add_text`, Apply `.ffx` Presets (`ae_apply_preset`), `CUSTOM_VALUE`/`NO_VALUE` Property Safety |
| **P1 (High)** | Project Cleanup (`removeUnusedFootage` / `consolidateFootage`), Project Color Space & `bitsPerChannel`, Missing Assets & Fonts Audit, Folder/Bin & Label Management, Comp Switches on `ae_update_comp`, Existing Layer Styles Editor, AE 24+ Font Discovery (`ae_list_fonts`), Text on Path, Text Animator Expression Selector, Spatial Tangents & Roving Keyframes, Dropdown Control Items (`setPropertyParameters`), Expression Enable Toggle & `autoFixExpressions`, Effect Enable/Rename/Reorder (`ae_update_effect`), Camera Options/Auto-Orient, Marker List/Remove & Full `MarkerValue`, Stereo/Mute Audio Levels, RenderQueue Inspect & Manage, Essential Graphics Media Replacement & Nested Essential Properties, Project-Wide Expression Lint & Font QA, Guard `ae_depth_effects` `setTrackMatte` |
| **P2 (Medium)** | Footage Proxies, Replace with Sequence, Explicit `ae_close_project`, Precompose `moveAllAttributes` validation, Per-Character `characterRange` Styling (AE 24.2/24.3+), Separate Keyframe In/Out Interpolation, 3D Plane Curvature/Subdivision, Environment Light `lightSource`, Output Module `saveAsTemplate`, Action-Safe/Pixel-Aspect QA checks, Locale-independent Node audio beat fallback |

---

## 3. Architectural, Security & Safety Gaps (Phase 1 Prerequisites)

The codebase audit of `origin/main` identified **8 cross-cutting architectural/safety gaps** that must be addressed in Phase 1 before expanding the tool surface in Phase 2:

1. **Raw ExtendScript Execution is Default-Allow & Bypassable (Critical)**:
   - `server/src/tools/core.ts:60` checks `if (process.env.AE_BRIDGE_ALLOW_RAW_SCRIPTS === "false")` — meaning `ae_execute_extendscript` is **enabled by default** whenever the env var is unset or set to anything other than `"false"`.
   - `ae_execute_extendscript` is included in `MINIMAL_TOOLS`, exposing arbitrary `eval()` in all 4 profiles (`minimal`, `standard`, `blender`, `full`).
   - **Bypass A (`ae_batch`)**: `dispatcher.jsx:batch` iterates and invokes any registered key in `$.global.aeBridge.handlers`, including `executeScript`, completely bypassing the TypeScript `AE_BRIDGE_ALLOW_RAW_SCRIPTS` check.
   - **Bypass B (HTTP Hub)**: `server/src/hub/http.ts` exposes `POST /call` with `Access-Control-Allow-Origin: *`, forwarding arbitrary `method` names straight to `callAE`, bypassing both `AE_BRIDGE_ALLOW_RAW_SCRIPTS` and `AE_BRIDGE_PROFILE` filtering.
   - **Phase 1 Fix**: Flip `AE_BRIDGE_ALLOW_RAW_SCRIPTS` to **default-deny** (require explicit `=== "true"`), block `executeScript` inside `ae_batch` unless explicitly enabled, lock down HTTP Hub CORS/auth/method allowlisting, and remove `ae_execute_extendscript` from `minimal`.

2. **Eval-Based JSON Parsing & Unescaped `evalScript` Method Interpolation (Critical)**:
   - `cep-panel/main.js:167-169` constructs `'aeBridge.dispatch("' + method + '","' + encodeURIComponent(JSON.stringify(params)) + '")'` and passes it to `csInterface.evalScript(...)`. `method` is interpolated unescaped with no identifier regex validation — a malicious `method` string breaks out of the ExtendScript string literal.
   - `cep-panel/jsx/json.jsx:83-85` implements `aeParse(str)` as `eval("(" + str + ")")` — any untrusted payload reaching `aeParse` executes arbitrary ExtendScript.
   - **Phase 1 Fix**: Validate `method` against `/^[a-zA-Z0-9_]+$/` before `evalScript` interpolation, and replace `eval` in `json.jsx` with a strict recursive-descent ES3 JSON parser (e.g., Douglas Crockford's `json_parse.js` pattern with zero `eval`).

3. **Zero Path Allowlisting / Traversal Protection (`AE_BRIDGE_ALLOWED_DIRS`) (High)**:
   - **0 / 185** tools enforce `AE_BRIDGE_ALLOWED_DIRS` or check for `..` traversal / symlink escapes. File-taking tools (`ae_open_project`, `ae_save_project`, `ae_import_files`, `ae_import_folder`, `ae_replace_footage`, `ae_apply_lut`, `ae_render`, `ae_export_frame`, `ae_export_mogrt`, `ae_batch_csv_replace`, etc.) only run `path.resolve` / `fs.existsSync` in TS and `cleanPath()` (backslash→slash) in JSX.
   - **Phase 1 Fix**: Introduce centralized `validatePath(inputPath, { mode, allowedDirs })` in `server/src/utils/` honoring `AE_BRIDGE_ALLOWED_DIRS` and apply it uniformly to all file-reading/writing tools.

4. **No Destructive Confirmation Gate (`confirm: true`) (High)**:
   - **0 / 185** tools require `confirm: true`. Only 3 project-switch tools (`ae_open_project`, `ae_new_project`, `ae_restore_checkpoint`) offer `force?: boolean` for unsaved-project dirty checks.
   - Unprotected destructive tools: `ae_delete_item`, `ae_delete_layer`, `ae_reduce_project`, `ae_ripple_delete`, `ae_remove_keyframes`, `ae_remove_effect`, `ae_remove_finish_pass`, `ae_execute_extendscript`, `ae_render_job_cancel`, `blender_cancel_job`.
   - **Phase 1 Fix**: Require `confirm: z.literal(true)` (or opt-in confirmation schema) on destructive tools, preserving clear error messages guiding the caller.

5. **Missing MCP Tool Annotations (`readOnlyHint` / `destructiveHint` / `idempotentHint`) (Medium)**:
   - **0 / 185** tools declare MCP annotations. Clients/agents cannot programmatically distinguish safe read-only inspections (`R`) from mutations (`M`) or destructive actions (`D`).
   - **Phase 1 Fix**: Add MCP tool annotations across all 185 tools based on the `Mode` column in Section 1.

6. **Missing AE Version & Feature Gating (Medium)**:
   - `app.version` is reported by `ae_ping` and `ae_project_status`, but **0 tools** parse `app.version` to gate version-specific APIs.
   - Runtime feature detection currently exists only in a handful of handlers (`LightType.ENVIRONMENT` in `lighting.jsx`; `comp.renderers` in `scene3d.jsx` and `quality.jsx`; `canAddToMotionGraphicsTemplate` / `addToMotionGraphicsTemplateAs` / `exportAsMotionGraphicsTemplate` in `templates.jsx`).
   - `ae_depth_effects` (`blenderImport.jsx:183`) invokes AE 2023+ `setTrackMatte(...)` without checking version or method existence.
   - **Phase 1 Fix**: Add a shared JSX helper `aeVersionAtLeast(major, minor)` + feature-detection helpers in `cep-panel/jsx/lib/` and use them for AE 17.0.1+, 18.0+, 22.0+, 23.0+, 24.0+, 24.3+ APIs.

7. **Undo Group Coverage Gaps (Low–Medium)**:
   - Almost all AE-mutating JSX handlers wrap mutations in `withUndo(...)` / `app.beginUndoGroup(...)`.
   - **Exceptions without undo groups**:
     - Non-undoable AE app/file/panel operations (expected): `ae_save_project`, `ae_open_project`, `ae_new_project`, `ae_checkpoint`, `ae_restore_checkpoint`, `ae_reload_tools`, `ae_open_comp`, `ae_export_mogrt`, `ae_render_mogrt`, `ae_undo`.
     - State-mutating ops currently lacking undo/cleanup guarantees: `ae_render` and `ae_batch_render` (mutate `app.project.renderQueue`), `ae_set_preview_time` (mutates `comp.time`), and `ae_preview_layer_isolated` (temporarily mutates layer `solo` states — ensure `try/finally` always restores solo flags cleanly).

8. **Profile Docstring Drift & Duplicate Tool Cleanup (Low)**:
   - `server/src/tools/profiles.ts` docstring counts are stale vs. actual deduplicated registrations:
     - `minimal`: **26** actual (comment says ~24)
     - `blender`: **50** actual (comment says ~38)
     - `standard` (default): **121** actual (comment says ~85)
     - `full`: **185** actual (comment says 169+)
   - `ae_render_mogrt` is a near-duplicate of `ae_export_mogrt` invoking the exact same JSX handler (`ae_export_mogrt`).

---

## 4. Unverified or Partially Verified AE API Assumptions

Per Phase 0 verification standards, the following details could **not** be fully verified from official pages on `https://ae-scripting.docsforadobe.dev` and must be treated cautiously with runtime feature checks:

1. **`CompItem.saveFrameToPng(time, file)`** *(currently used by `ae_preview_frame`, `ae_contact_sheet`, `ae_export_frame`, `ae_export_gif`, `ae_analyze_assets`, `ae_preview_clip`, `ae_qa_check`)*:
   - Widely used in production scripts since AE CC 2015, but **not listed** in `ae-scripting.docsforadobe.dev`'s official `CompItem` method reference.
   - Executes asynchronously (returns before disk flush completes); callers must continue polling file existence/size stability (as `waitForStableFile` in `preview.ts` does) and keep the `RenderQueue` fallback path (`analysis.jsx:305`).
2. **`Property.addToMotionGraphicsTemplateAs(comp, name)` exact minimum AE minor version**:
   - Documented across AE 16.1–17.0 changelog entries without a single authoritative version pin on the property page. (By contrast, `AVLayer.addToMotionGraphicsTemplateAs` is verified **AE 18.0+** and `Property.essentialPropertySource` is verified **AE 22.0+**.) Always guard with `typeof prop.addToMotionGraphicsTemplateAs === "function"`.
3. **`TextDocument.characterRange(startIndex, count)` exact minor release boundary**:
   - Introduced in the AE 24.2 / 24.3 cycle; exact minor point release varies across release notes. Always guard with `typeof textDoc.characterRange === "function"` rather than relying solely on `app.version`.
4. **`app.executeCommand(app.findMenuCommandId(...))` menu command coverage**:
   - Menu command IDs are **undocumented**, **locale-sensitive** (English menu labels fail on localized AE installs), and **fragile across AE versions**.
   - Currently relied upon by `ae_undo` (hardcoded command ID `16`), `ae_audio_to_keyframes`, and `ae_detect_beats` (`"Convert Audio to Keyframes"`). Phase 2 must NOT introduce new dependencies on undocumented menu command IDs for UI-only features (such as adding Layer Styles or triggering trackers).
