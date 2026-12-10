# AE Bridge Tools Reference

> Auto-generated directly from the `ae-bridge` tool registry (`server/src/tools/registry.ts` + `server/src/tools/toolsets.ts`).
> Do not edit manually — run `npm --prefix server run docs:tools` (or `npm --prefix server run docs`) to regenerate.

Complete reference for all **291 MCP tools** organized across **15 domain toolsets**:
- **Read-Only**: 83 tools
- **Mutating**: 189 tools
- **Mutating (Destructive)**: 19 tools

## Toolset Selection (`AE_BRIDGE_TOOLSETS`)

Control which toolsets are exposed to MCP clients via the `AE_BRIDGE_TOOLSETS` environment variable:

- **Default (unset)**: Enables the core toolset selection (`core, project, layers, text, shapes, effects, animation, render, qa, design, edit`).
- **Custom subset**: Comma-separated list of toolset names, e.g. `AE_BRIDGE_TOOLSETS=core,project,layers,text,shapes,qa`.
- **All tools**: `AE_BRIDGE_TOOLSETS=all` enables every toolset.
- **Always enabled**: `list_toolsets` is always available regardless of active toolsets or legacy profile.
- **Legacy compatibility**: If `AE_BRIDGE_TOOLSETS` is unset and `AE_BRIDGE_PROFILE` (`minimal`, `standard`, `blender`, `full`) is set, `AE_BRIDGE_PROFILE` is honored. When both are set, `AE_BRIDGE_TOOLSETS` takes precedence.

## Toolset Overview

| Toolset | Default | Tools | Read-Only | Mutating | Destructive | Description |
|---|:---:|---:|---:|---:|---:|---|
| [`core`](#toolset-core) | Yes | 12 | 7 | 3 | 2 | Bridge connectivity diagnostics, tool discovery (list_toolsets, ae_search_tools, ae_list_profiles), batching, undo, and raw ExtendScript fallback. |
| [`project`](#toolset-project) | Yes | 53 | 17 | 29 | 7 | Project lifecycle, checkpoints, footage/asset management, compositions, social aspect-ratio variants, scene graph import/export, and Director workflows (brand kits, styles, storyboards, recipes). |
| [`layers`](#toolset-layers) | Yes | 18 | 2 | 14 | 2 | Solid/null layer creation, layer switches, transforms, stacking order, and timeline editing (trim, split, sequence, ripple delete, fit, EDL assembly). |
| [`text`](#toolset-text) | Yes | 12 | 3 | 9 | 0 | Text layers, title cards, lower thirds, text animators, audio transcription, and kinetic captions. |
| [`shapes`](#toolset-shapes) | Yes | 8 | 1 | 6 | 1 | Vector shape layers, parametric primitives, Bezier paths, shape operators, and layer masks. |
| [`effects`](#toolset-effects) | Yes | 24 | 5 | 17 | 2 | Native effects, Lumetri color grading, LUTs, cinematic look stacks, distortions, optical light effects, particle systems, procedural backgrounds, and compositing finish passes. |
| [`animation`](#toolset-animation) | Yes | 26 | 5 | 20 | 1 | Property introspection, keyframes, expressions, motion presets, easing curves, layer staggering, expression controls/rigs, transitions, and time remapping/speed ramping. |
| [`3D`](#toolset-3d) | Opt-in | 25 | 2 | 23 | 0 | 3D renderers, layer extrusion, PBR materials, 3D model import, 3D primitives, cameras/rigs/DoF, lighting rigs, environment lights, and preset 3D scenes. |
| [`render`](#toolset-render) | Yes | 23 | 6 | 15 | 2 | AME/Render Queue rendering, non-blocking headless aerender jobs, frame/GIF export, draft/final quality presets, Essential Graphics, MOGRTs, and CSV batch versioning. |
| [`audio`](#toolset-audio) | Opt-in | 15 | 2 | 12 | 1 | Audio gain, fades, dialogue ducking, audio-to-keyframes, composition/layer markers, beat detection, and audio-reactive visualizers. |
| [`qa`](#toolset-qa) | Yes | 18 | 15 | 3 | 0 | Automated QA diagnostics, bounding boxes, timeline summaries, preview frames/contact sheets, computer vision optical metrics, and reference palette matching. |
| [`blender`](#toolset-blender) | Opt-in | 17 | 5 | 11 | 1 | Headless Blender photoreal 3D rendering, SceneSpec validation, Poly Haven HDRIs, and Blender-to-AE depth/camera synchronization. |
| [`gui`](#toolset-gui) | Opt-in | 5 | 1 | 4 | 0 | Opt-in OS-level visual window capture and DPI-aware Win32 mouse/keyboard operator strictly locked to AfterFX.exe with corner/key failsafes. |
| [`design`](#toolset-design) | Yes | 12 | 4 | 8 | 0 | Curated parametric cinema title templates, Knuth–Plass typesetting, 3D lighting rigs, clamped optics stacks, 13 motion choreography presets, preview budgets, and 7-criterion rubric iteration. |
| [`edit`](#toolset-edit) | Yes | 23 | 8 | 15 | 0 | Local media ingest, visual shot/saliency/dHash analysis, whisper.cpp speech cleanup, Ellis DP beat/section analysis, BS.1770 loudness, 6 CutPlan strategies, zero-render Edit QA, chunked AE assembly, polish, and OTIO/Premiere/FCPXML/EDL/SRT interchange. |

---

## Toolset: `core`

**Core & Bridge** — Bridge connectivity diagnostics, tool discovery (list_toolsets, ae_search_tools, ae_list_profiles), batching, undo, and raw ExtendScript fallback.

**Default Enabled**: Yes · **Tools**: 12

| Tool | Classification | Description |
|---|---|---|
| [`ae_ping`](#ae_ping) | Read-Only | Ping After Effects to check connection, version, and active project. |
| [`ae_get_project_info`](#ae_get_project_info) | Read-Only | Get information about the open project and compositions in After Effects. |
| [`ae_execute_extendscript`](#ae_execute_extendscript) | Mutating (Destructive) | LAST RESORT: run raw ExtendScript only when no dedicated ae_ tool can do the job. |
| [`ae_bridge_status`](#ae_bridge_status) | Read-Only | Inspect the health, connection status, round-trip latency, queue depth, and memory telemetry of the AE Bridge connection. |
| [`ae_batch`](#ae_batch) | Mutating (Destructive) | Execute multiple AE Bridge tool calls sequentially in a single round trip wrapped inside an undo group. Reduces latency and network overhead for multi-step operations. |
| [`ae_search_tools`](#ae_search_tools) | Read-Only | Search all available AE Bridge tools by keyword, tag, or category to discover tool capabilities, parameters, and profile assignments. |
| [`ae_list_profiles`](#ae_list_profiles) | Read-Only | List active and available tool profiles ('minimal', 'standard', 'blender', 'full') with their descriptions, active status, and tool counts. Profiles reduce token overhead by exposing only the tools relevant to the current task. |
| [`list_toolsets`](#list_toolsets) | Read-Only | List all available AE Bridge toolsets, whether each is currently enabled, descriptions, tool counts, tool names, and active AE_BRIDGE_TOOLSETS / AE_BRIDGE_PROFILE mode. |
| [`ae_undo`](#ae_undo) | Mutating | Undo the last action (or multiple actions) in After Effects. |
| [`ae_pair_host`](#ae_pair_host) | Mutating | Generate a short-lived 6-digit pairing code (2-minute TTL, 3-attempt lockout) to securely pair a sandboxed UXP Control Room panel (or secondary host) without granting full filesystem access. Automatically broadcasts the code to any connected CEP panel. |
| [`ae_list_hosts`](#ae_list_hosts) | Read-Only | List all concurrently connected After Effects host panels (CEP and UXP), their Protocol v2 capabilities, supported methods, latency, busy telemetry, active routing policy (AE_BRIDGE_HOST_PREFERENCE), and paired session tokens. |
| [`ae_host_selftest`](#ae_host_selftest) | Mutating | Run a safe, zero-render conformance self-test suite (L0-L2 read/inspect checks and optional scratch comp round-trip) across one or both connected hosts (CEP and UXP) and diff their results for parity. |

### `ae_ping`

**Toolset**: `core` · **Classification**: Read-Only · **Category**: Core & Health

Ping After Effects to check connection, version, and active project.

*No parameters required.*

### `ae_get_project_info`

**Toolset**: `core` · **Classification**: Read-Only · **Category**: Core & Health

Get information about the open project and compositions in After Effects.

*No parameters required.*

### `ae_execute_extendscript`

**Toolset**: `core` · **Classification**: Mutating (Destructive) · **Category**: Core & Health

LAST RESORT: run raw ExtendScript only when no dedicated ae_ tool can do the job.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `code` | `string` | **Yes** | ExtendScript code to execute in After Effects | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_bridge_status`

**Toolset**: `core` · **Classification**: Read-Only · **Category**: Core & Health

Inspect the health, connection status, round-trip latency, queue depth, and memory telemetry of the AE Bridge connection.

*No parameters required.*

### `ae_batch`

**Toolset**: `core` · **Classification**: Mutating (Destructive) · **Category**: Core & Health

Execute multiple AE Bridge tool calls sequentially in a single round trip wrapped inside an undo group. Reduces latency and network overhead for multi-step operations.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `calls` | `array` | **Yes** | Ordered array of tool calls to execute sequentially | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_search_tools`

**Toolset**: `core` · **Classification**: Read-Only · **Category**: Core & Health

Search all available AE Bridge tools by keyword, tag, or category to discover tool capabilities, parameters, and profile assignments.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `query` | `string` | No | Keyword to search in tool name and description | - |
| `tag` | `string` | No | Optional tag filter (e.g. 'comps', 'layers', 'animation', 'render', 'blender', 'qa') | - |
| `category` | `string` | No | Optional category name filter | - |
| `limit` | `integer` | No | Maximum number of results to return (default 20) | `20` |

### `ae_list_profiles`

**Toolset**: `core` · **Classification**: Read-Only · **Category**: Core & Health

List active and available tool profiles ('minimal', 'standard', 'blender', 'full') with their descriptions, active status, and tool counts. Profiles reduce token overhead by exposing only the tools relevant to the current task.

*No parameters required.*

### `list_toolsets`

**Toolset**: `core` · **Classification**: Read-Only · **Category**: Core & Health

List all available AE Bridge toolsets, whether each is currently enabled, descriptions, tool counts, tool names, and active AE_BRIDGE_TOOLSETS / AE_BRIDGE_PROFILE mode.

*No parameters required.*

### `ae_undo`

**Toolset**: `core` · **Classification**: Mutating · **Category**: Core & Health

Undo the last action (or multiple actions) in After Effects.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `steps` | `integer` | No | Number of undo steps to execute (default 1) | `1` |

### `ae_pair_host`

**Toolset**: `core` · **Classification**: Mutating · **Category**: Core & Health

Generate a short-lived 6-digit pairing code (2-minute TTL, 3-attempt lockout) to securely pair a sandboxed UXP Control Room panel (or secondary host) without granting full filesystem access. Automatically broadcasts the code to any connected CEP panel.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `engine` | `"UXP" \| "CEP"` | No | Target host engine to pair (default 'UXP') | `UXP` |
| `ttlSeconds` | `integer` | No | Code expiration window in seconds (default 120s / 2 minutes) | `120` |
| `revokeTokenId` | `string` | No | Optional paired host tokenId to revoke instead of creating a new pairing challenge | - |

### `ae_list_hosts`

**Toolset**: `core` · **Classification**: Read-Only · **Category**: Core & Health

List all concurrently connected After Effects host panels (CEP and UXP), their Protocol v2 capabilities, supported methods, latency, busy telemetry, active routing policy (AE_BRIDGE_HOST_PREFERENCE), and paired session tokens.

*No parameters required.*

### `ae_host_selftest`

**Toolset**: `core` · **Classification**: Mutating · **Category**: Core & Health

Run a safe, zero-render conformance self-test suite (L0-L2 read/inspect checks and optional scratch comp round-trip) across one or both connected hosts (CEP and UXP) and diff their results for parity.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `targetHost` | `"auto" \| "uxp" \| "cep" \| "both"` | No | Host target to probe ('auto', 'uxp', 'cep', or 'both' to run parity diff across CEP & UXP) | `auto` |
| `mutateScratchComp` | `boolean` | No | When true, also creates and deletes a temporary scratch comp to test L2 mutation parity (still zero renders) | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

---

## Toolset: `project`

**Project, Comps & Media** — Project lifecycle, checkpoints, footage/asset management, compositions, social aspect-ratio variants, scene graph import/export, and Director workflows (brand kits, styles, storyboards, recipes).

**Default Enabled**: Yes · **Tools**: 53

| Tool | Classification | Description |
|---|---|---|
| [`ae_create_comp`](#ae_create_comp) | Mutating | Create a new composition in After Effects with custom dimensions, duration, and frame rate. |
| [`ae_list_comps`](#ae_list_comps) | Read-Only | List all compositions in the current After Effects project with their dimensions and layer counts. |
| [`ae_get_comp`](#ae_get_comp) | Read-Only | Get detailed composition settings (dimensions, frame rate, render/display switches, resolutionFactor) and summaries of all layers. |
| [`ae_update_comp`](#ae_update_comp) | Mutating | Update settings of an existing composition including dimensions, duration, frame rate, work area, display/render switches (hideShyLayers, motionBlur, frameBlending, draft3d), and resolutionFactor. |
| [`ae_open_comp`](#ae_open_comp) | Mutating | Open a composition in the active After Effects viewer panel. |
| [`ae_precompose`](#ae_precompose) | Mutating | Precompose selected layers into a new nested composition within After Effects. Note: moveAllAttributes=false is only valid for a single layer. |
| [`ae_duplicate_comp`](#ae_duplicate_comp) | Mutating | Duplicate an existing composition in the project with an optional new name. |
| [`ae_delete_item`](#ae_delete_item) | Mutating (Destructive) | Delete a project item (composition, footage, or folder) from After Effects by its item ID. |
| [`ae_import_files`](#ae_import_files) | Mutating | Import one or more media files (video, audio, image, image sequence) into the After Effects project. |
| [`ae_import_folder`](#ae_import_folder) | Mutating | Import all supported media files from a local directory into a dedicated After Effects project bin folder. |
| [`ae_list_footage`](#ae_list_footage) | Read-Only | List all footage, media assets, and solids currently in the After Effects project with resolution, duration, and file paths. |
| [`ae_interpret_footage`](#ae_interpret_footage) | Mutating | Modify footage interpretation settings including frame rate conforming, alpha mode, and looping. |
| [`ae_replace_footage`](#ae_replace_footage) | Mutating | Replace a footage item's source file (or numbered image sequence when sequence=true) with a new path while preserving all timeline uses and layer edits. Enforces AE_BRIDGE_ALLOWED_DIRS when configured. |
| [`ae_set_proxy`](#ae_set_proxy) | Mutating | Attach, toggle, or clear a proxy on an AVItem (FootageItem or CompItem) using setProxy, setProxyWithSequence, useProxy, or setProxyToNone. Validates proxyPath against AE_BRIDGE_ALLOWED_DIRS. |
| [`ae_create_comp_from_footage`](#ae_create_comp_from_footage) | Mutating | Create a new composition from one or multiple footage items, optionally sequencing them sequentially. |
| [`ae_import_layered`](#ae_import_layered) | Mutating | Import a multi-layer Photoshop (.psd) or Illustrator (.ai) file as an editable After Effects composition (retaining individual layer bounds via COMP_CROPPED_LAYERS or document bounds via COMP). |
| [`ae_save_project`](#ae_save_project) | Mutating | Save the current After Effects project to disk (or Save As if path is specified or project is untitled). Defaults to Documents/ae-bridge-projects/<name>.aep. |
| [`ae_open_project`](#ae_open_project) | Mutating (Destructive) | Open an existing After Effects project file (.aep) from disk. Warns if the current project has unsaved modifications unless force=true. |
| [`ae_new_project`](#ae_new_project) | Mutating (Destructive) | Create a new blank After Effects project. Warns if the current project has unsaved changes unless force=true. |
| [`ae_project_status`](#ae_project_status) | Read-Only | Inspect the current project state: saved file path, dirty flag (unsaved changes), counts of comps, footage, and folders, After Effects version, and available 3D renderers. |
| [`ae_organize_project`](#ae_organize_project) | Mutating | Organize project items into clean standard folders: 'Comps', 'Precomps', 'Footage', 'Audio', 'Images', and 'Solids'. |
| [`ae_reduce_project`](#ae_reduce_project) | Mutating (Destructive) | Reduce the project to only the specified compositions, deleting all unreferenced assets, unused comps, and unused footage. |
| [`ae_reload_tools`](#ae_reload_tools) | Mutating | Re-evaluate and hot-reload all ExtendScript helper libraries and tool script files in the active CEP panel without restarting After Effects. |
| [`ae_checkpoint`](#ae_checkpoint) | Mutating | Create a timestamped project backup copy in <project>_checkpoints/<timestamp>_<label>.aep before making destructive changes. The active project remains the original file. |
| [`ae_list_checkpoints`](#ae_list_checkpoints) | Read-Only | List all available project checkpoint backups in the project's checkpoints directory sorted newest first. |
| [`ae_restore_checkpoint`](#ae_restore_checkpoint) | Mutating (Destructive) | Open and restore a previously saved project checkpoint file (.aep). Warns if the current project has unsaved modifications unless force=true. |
| [`ae_cleanup_project`](#ae_cleanup_project) | Mutating (Destructive) | Clean up the project by removing unused footage (app.project.removeUnusedFootage) and/or consolidating duplicate footage items (app.project.consolidateFootage). Destructive actions ('removeUnused' or 'all') require confirm=true. |
| [`ae_get_project_color_settings`](#ae_get_project_color_settings) | Read-Only | Read project color depth (bitsPerChannel: 8, 16, or 32), working color space, linear blending/gamma flags, and available color profiles from app.project.listColorProfiles(). |
| [`ae_set_project_color_settings`](#ae_set_project_color_settings) | Mutating | Update project color settings including color depth (bitsPerChannel: 8, 16, or 32), workingSpace color profile (or '' for None), workingGamma, linearizeWorkingSpace, and linearBlending. |
| [`ae_audit_missing_assets`](#ae_audit_missing_assets) | Read-Only | Audit the project for missing footage items (AVItem.footageMissing & FileSource.missingFootagePath) and missing/substituted fonts (app.fonts.missingOrSubstitutedFonts, gated by AE 24.0+ feature detection). |
| [`ae_manage_project_item`](#ae_manage_project_item) | Mutating | Manage project panel items and bins: create folders (addFolder), move items between folders (parentFolder), rename items, or set item label colors (0-16). |
| [`ae_close_project`](#ae_close_project) | Mutating (Destructive) | Close the active After Effects project using CloseOptions (save, dontSave, or prompt). Using saveMode='dontSave' is destructive and requires confirm=true. |
| [`ae_create_format_variant`](#ae_create_format_variant) | Mutating | Create an aspect ratio or format variation of a composition ('16:9', '9:16', '1:1', '4:5', '4:3', '21:9') using 'smartReframe' (duplicate + scale/reposition layers into title-safe boundaries), 'fit', 'fill', or 'fitBlurBackground' (with blurred backdrop). |
| [`ae_create_all_social_variants`](#ae_create_all_social_variants) | Mutating | Batch-generate all channel-ready social media formats (YouTube, Shorts, Reels, TikTok, Instagram Feed/Portrait, X, LinkedIn) from a master composition and file them in a 'Social Variants' folder. |
| [`ae_analyze_assets`](#ae_analyze_assets) | Read-Only | Inspect footage, audio, and visual assets in the After Effects project. Returns detailed metadata (durations, resolutions, audio channels) and a composited contact sheet grid displaying the middle frame of all visual assets with labels. |
| [`ae_set_brand_kit`](#ae_set_brand_kit) | Mutating | Configure and persist the master brand kit (colors, typography, logo, and aesthetic style) stored at ~/.ae-bridge/brand.json. Used by storyboards, title cards, and recipes as default identity values. |
| [`ae_get_brand_kit`](#ae_get_brand_kit) | Read-Only | Retrieve the active brand kit from ~/.ae-bridge/brand.json (or default tech brand kit if none is configured). |
| [`ae_build_storyboard`](#ae_build_storyboard) | Mutating | Assemble a complete multi-scene video from a Storyboard specification. Creates a master timeline comp, builds individual scene precomps, arranges them in sequence with transitions, adds soundtrack with beat-sync, applies brand styling and global looks, runs automated QA checks, and saves the project. |
| [`ae_update_scene`](#ae_update_scene) | Mutating | Update or rebuild a specific scene precomp within an existing storyboard composition without re-rendering or altering the other scenes. |
| [`ae_storyboard_schema`](#ae_storyboard_schema) | Read-Only | Retrieve the JSON schema definition and a complete working example of a Storyboard specification for planning and generating multi-scene videos. |
| [`ae_list_recipes`](#ae_list_recipes) | Read-Only | List all available video production recipes with descriptions, target durations, and required template inputs. |
| [`ae_get_recipe`](#ae_get_recipe) | Read-Only | Retrieve the full recipe template definition, description, and inputs schema by recipe name. |
| [`ae_run_recipe`](#ae_run_recipe) | Mutating | Execute a video recipe in a single tool call. Fills input placeholders, builds all scenes, applies branding, and returns the assembled master composition. |
| [`ae_list_styles`](#ae_list_styles) | Read-Only | List all available design styles with palettes, motion curves, typography, and active indicator. |
| [`ae_get_style`](#ae_get_style) | Read-Only | Retrieve complete specification for a design style. If name is omitted, returns the active style. Optionally overlays active brand kit colors and fonts if brand=true. |
| [`ae_set_active_style`](#ae_set_active_style) | Mutating | Set the globally active design style used across storyboards, titles, motion curves, and finishing passes. Persisted in ~/.ae-bridge/state.json. |
| [`ae_export_scene_graph`](#ae_export_scene_graph) | Read-Only | Export an entire After Effects composition into a clean, portable JSON scene graph (comp settings, layer stack, types, transforms, text styles, solids, effects, parenting, and optional keyframes & shape vector trees). |
| [`ae_apply_scene_graph`](#ae_apply_scene_graph) | Mutating | Construct or reconstruct a composition from a portable JSON scene graph schema inside a single undo group. |
| [`ae_list_components`](#ae_list_components) | Read-Only | List reusable motion graphics components available in the built-in AE Bridge library (hudCallout, cinematicTitleLockup, animatedStatCounter, glassCardOverlay) and user-saved components in ~/.ae-bridge/components. |
| [`ae_save_component`](#ae_save_component) | Mutating | Export an After Effects composition into a reusable, parameterized component JSON file stored in ~/.ae-bridge/components for one-click reuse across future projects. |
| [`ae_insert_component`](#ae_insert_component) | Mutating | Instantiate a built-in or user-saved reusable motion graphics component into After Effects with customizable {{TOKEN}} text/parameter overrides. |
| [`ae_direct`](#ae_direct) | Mutating | Director Mode (v3.0): orchestrate an end-to-end edit from a brief + footage/audio across multiple deliverables (16:9, 9:16, 1:1, 4:5). Runs strategy planning, Track A cinema title compilation + 7-criterion DOM rubric, zero-render Edit QA, optional chunked AE assembly, and persists ~/.ae-bridge/projects/<projectId>/project.json for conversational resume ('15s shorter', 'swap opener to indieMinimal'). Never executes output renders without explicit user consent & panel approval. |
| [`ae_get_project_memory`](#ae_get_project_memory) | Read-Only | Read saved Director Mode project memory (~/.ae-bridge/projects/<projectId>/project.json) or list all persisted Director Mode projects, including plan versions, opener templates, edit/design scores, and revision history. |

### `ae_create_comp`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Create a new composition in After Effects with custom dimensions, duration, and frame rate.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | **Yes** | Name of the new composition | - |
| `width` | `integer` | No | Width in pixels (default 1920) | `1920` |
| `height` | `integer` | No | Height in pixels (default 1080) | `1080` |
| `duration` | `number` | No | Duration in seconds (default 10) | `10` |
| `frameRate` | `number` | No | Frame rate in fps (default 30) | `30` |
| `pixelAspect` | `number` | No | Pixel aspect ratio (default 1.0) | `1` |
| `bgColor` | `array \| string` | No | Background color of the composition | - |

### `ae_list_comps`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Compositions

List all compositions in the current After Effects project with their dimensions and layer counts.

*No parameters required.*

### `ae_get_comp`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Compositions

Get detailed composition settings (dimensions, frame rate, render/display switches, resolutionFactor) and summaries of all layers.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_update_comp`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Update settings of an existing composition including dimensions, duration, frame rate, work area, display/render switches (hideShyLayers, motionBlur, frameBlending, draft3d), and resolutionFactor.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | No | New composition name | - |
| `width` | `integer` | No | New width in pixels | - |
| `height` | `integer` | No | New height in pixels | - |
| `duration` | `number` | No | New duration in seconds | - |
| `frameRate` | `number` | No | New frame rate in fps | - |
| `pixelAspect` | `number` | No | New pixel aspect ratio | - |
| `bgColor` | `array \| string` | No | New background color | - |
| `workAreaStart` | `number` | No | Work area start time in seconds | - |
| `workAreaDuration` | `number` | No | Work area duration in seconds | - |
| `hideShyLayers` | `boolean` | No | Hide shy layers in the composition timeline | - |
| `motionBlur` | `boolean` | No | Enable composition-level motion blur switch | - |
| `frameBlending` | `boolean` | No | Enable composition-level frame blending switch | - |
| `draft3d` | `boolean` | No | Enable Draft 3D mode for the composition | - |
| `resolutionFactor` | `array` | No | Downsample resolution factor [horizontal, vertical] (e.g., [1, 1] full, [2, 2] half, [4, 4] quarter) | - |

### `ae_open_comp`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Open a composition in the active After Effects viewer panel.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_precompose`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Precompose selected layers into a new nested composition within After Effects. Note: moveAllAttributes=false is only valid for a single layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | List of layer references to precompose | - |
| `name` | `string` | **Yes** | Name of the new precomposition | - |
| `moveAllAttributes` | `boolean` | No | Move all attributes into new comp (default true; false is only allowed when precomposing a single layer) | `true` |

### `ae_duplicate_comp`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Duplicate an existing composition in the project with an optional new name.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `newName` | `string` | No | Optional new name for the duplicated composition | - |

### `ae_delete_item`

**Toolset**: `project` · **Classification**: Mutating (Destructive) · **Category**: Compositions

Delete a project item (composition, footage, or folder) from After Effects by its item ID.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemId` | `integer` | **Yes** | ID of the project item to delete | - |

### `ae_import_files`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Import one or more media files (video, audio, image, image sequence) into the After Effects project.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `paths` | `array` | **Yes** | Array of absolute file paths to import | - |
| `folderName` | `string` | No | Optional project folder name to organize imported files into (created if missing) | - |
| `asSequence` | `boolean` | No | Whether to import files as a numbered image sequence | `false` |
| `importAs` | `"footage" \| "comp" \| "compCroppedLayers"` | No | Optional ImportAsType override for multi-layer PSD/AI files ('footage', 'comp', or 'compCroppedLayers') | - |

### `ae_import_folder`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Import all supported media files from a local directory into a dedicated After Effects project bin folder.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `folderPath` | `string` | **Yes** | Absolute path to the local directory to import | - |
| `extensions` | `array` | No | File extension filters (default: video, audio, graphics) | `mp4,mov,png,jpg,wav,mp3,psd,ai` |
| `recursive` | `boolean` | No | Whether to recursively scan nested subdirectories | `false` |

### `ae_list_footage`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Footage & Media

List all footage, media assets, and solids currently in the After Effects project with resolution, duration, and file paths.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `filter` | `string` | No | Optional case-insensitive search filter for footage name or file path | - |

### `ae_interpret_footage`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Modify footage interpretation settings including frame rate conforming, alpha mode, and looping.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemId` | `integer` | **Yes** | Project item ID of the footage item to interpret | - |
| `conformFrameRate` | `number` | No | Conform footage playback frame rate in fps (e.g. 24, 29.97, 60) | - |
| `alphaMode` | `"straight" \| "premultiplied" \| "ignore"` | No | Alpha channel interpretation | - |
| `loop` | `integer` | No | Number of times to loop playback | - |

### `ae_replace_footage`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Replace a footage item's source file (or numbered image sequence when sequence=true) with a new path while preserving all timeline uses and layer edits. Enforces AE_BRIDGE_ALLOWED_DIRS when configured.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemId` | `integer` | **Yes** | Project item ID of the footage to replace | - |
| `newPath` | `string` | **Yes** | Path to the replacement file (or first frame of an image sequence when sequence=true) | - |
| `sequence` | `boolean` | No | When true, replaces footage with an image sequence via replaceWithSequence() | `false` |
| `forceAlphabetical` | `boolean` | No | When true with sequence=true, forces alphabetical frame ordering | `false` |

### `ae_set_proxy`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Attach, toggle, or clear a proxy on an AVItem (FootageItem or CompItem) using setProxy, setProxyWithSequence, useProxy, or setProxyToNone. Validates proxyPath against AE_BRIDGE_ALLOWED_DIRS.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `action` | `"set" \| "toggle" \| "clear"` | **Yes** | Proxy action: 'set' attaches a proxy file/sequence, 'toggle' sets useProxy on an attached proxy, 'clear' removes the proxy | - |
| `itemId` | `integer` | No | Project item ID of the AVItem (footage or comp) | - |
| `itemName` | `string` | No | Project item name of the AVItem when itemId is omitted | - |
| `proxyPath` | `string` | No | Path to proxy media file or first frame of sequence (required for action='set'; validated against AE_BRIDGE_ALLOWED_DIRS) | - |
| `sequence` | `boolean` | No | When true with action='set', attaches proxy as an image sequence via setProxyWithSequence() | `false` |
| `forceAlphabetical` | `boolean` | No | When true with sequence=true, forces alphabetical sequence ordering | `false` |
| `useProxy` | `boolean` | No | Enable or disable proxy usage (required for action='toggle'; optional override after action='set') | - |

### `ae_create_comp_from_footage`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Create a new composition from one or multiple footage items, optionally sequencing them sequentially.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemIds` | `array` | **Yes** | Array of project footage item IDs to add to the new comp | - |
| `name` | `string` | No | Composition name (defaults to first footage item name + ' Comp') | - |
| `sequence` | `boolean` | No | Whether to sequence layers back-to-back in timeline order | `false` |
| `useFootageSettings` | `boolean` | No | Whether to inherit composition dimensions and framerate from the lead footage | `true` |

### `ae_import_layered`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Import a multi-layer Photoshop (.psd) or Illustrator (.ai) file as an editable After Effects composition (retaining individual layer bounds via COMP_CROPPED_LAYERS or document bounds via COMP).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `filePath` | `string` | **Yes** | Absolute path to the .psd or .ai file | - |
| `importAs` | `"compCroppedLayers" \| "comp"` | No | Import mode: 'compCroppedLayers' (Retain Layer Sizes, recommended for animation/parallax) or 'comp' (Document Size) | `compCroppedLayers` |
| `compName` | `string` | No | Optional custom name for the imported composition | - |
| `folderName` | `string` | No | Optional project bin folder name | - |
| `openComp` | `boolean` | No | Open the imported composition in the viewer (default true) | `true` |

### `ae_save_project`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Project & Checkpoints

Save the current After Effects project to disk (or Save As if path is specified or project is untitled). Defaults to Documents/ae-bridge-projects/<name>.aep.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `path` | `string` | No | Destination file path (.aep). If omitted and project is untitled, defaults to Documents/ae-bridge-projects/<name>.aep | - |

### `ae_open_project`

**Toolset**: `project` · **Classification**: Mutating (Destructive) · **Category**: Project & Checkpoints

Open an existing After Effects project file (.aep) from disk. Warns if the current project has unsaved modifications unless force=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `path` | `string` | **Yes** | File path of the .aep project file to open | - |
| `force` | `boolean` | No | Set true to discard unsaved changes in current project | `false` |

### `ae_new_project`

**Toolset**: `project` · **Classification**: Mutating (Destructive) · **Category**: Project & Checkpoints

Create a new blank After Effects project. Warns if the current project has unsaved changes unless force=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `force` | `boolean` | No | Set true to discard unsaved changes in current project | `false` |

### `ae_project_status`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Project & Checkpoints

Inspect the current project state: saved file path, dirty flag (unsaved changes), counts of comps, footage, and folders, After Effects version, and available 3D renderers.

*No parameters required.*

### `ae_organize_project`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Project & Checkpoints

Organize project items into clean standard folders: 'Comps', 'Precomps', 'Footage', 'Audio', 'Images', and 'Solids'.

*No parameters required.*

### `ae_reduce_project`

**Toolset**: `project` · **Classification**: Mutating (Destructive) · **Category**: Project & Checkpoints

Reduce the project to only the specified compositions, deleting all unreferenced assets, unused comps, and unused footage.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `keepComps` | `array` | **Yes** | List of composition references to preserve | - |

### `ae_reload_tools`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Project & Checkpoints

Re-evaluate and hot-reload all ExtendScript helper libraries and tool script files in the active CEP panel without restarting After Effects.

*No parameters required.*

### `ae_checkpoint`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Project & Checkpoints

Create a timestamped project backup copy in <project>_checkpoints/<timestamp>_<label>.aep before making destructive changes. The active project remains the original file.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `label` | `string` | **Yes** | Descriptive label for this milestone (e.g. 'before_reframe', 'pre_color_grade', 'v1_client') | - |

### `ae_list_checkpoints`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Project & Checkpoints

List all available project checkpoint backups in the project's checkpoints directory sorted newest first.

*No parameters required.*

### `ae_restore_checkpoint`

**Toolset**: `project` · **Classification**: Mutating (Destructive) · **Category**: Project & Checkpoints

Open and restore a previously saved project checkpoint file (.aep). Warns if the current project has unsaved modifications unless force=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `file` | `string` | **Yes** | Checkpoint file name (e.g. '20261123_212000_v1.aep') or full path | - |
| `force` | `boolean` | No | Set true to discard unsaved changes in current project | `false` |

### `ae_cleanup_project`

**Toolset**: `project` · **Classification**: Mutating (Destructive) · **Category**: Project & Checkpoints

Clean up the project by removing unused footage (app.project.removeUnusedFootage) and/or consolidating duplicate footage items (app.project.consolidateFootage). Destructive actions ('removeUnused' or 'all') require confirm=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `action` | `"removeUnused" \| "consolidate" \| "all"` | **Yes** | Cleanup operation: 'removeUnused' removes unused footage, 'consolidate' merges duplicate footage, 'all' performs both | - |
| `confirm` | `boolean` | No | Required (confirm=true) when action is 'removeUnused' or 'all' because unused footage items are deleted from the project | - |

### `ae_get_project_color_settings`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Project & Checkpoints

Read project color depth (bitsPerChannel: 8, 16, or 32), working color space, linear blending/gamma flags, and available color profiles from app.project.listColorProfiles().

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `includeProfiles` | `boolean` | No | Whether to include the available working space color profiles list (default: true) | `true` |
| `profileFilter` | `string` | No | Optional case-insensitive substring filter applied to returned colorProfiles | - |

### `ae_set_project_color_settings`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Project & Checkpoints

Update project color settings including color depth (bitsPerChannel: 8, 16, or 32), workingSpace color profile (or '' for None), workingGamma, linearizeWorkingSpace, and linearBlending.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `bitsPerChannel` | `"8" \| "16" \| "32"` | No | Project color depth in bits per channel: 8, 16, or 32 | - |
| `workingSpace` | `string` | No | Working color space profile name from app.project.listColorProfiles(), or empty string '' for None | - |
| `linearizeWorkingSpace` | `boolean` | No | Enable or disable Linearize Working Space | - |
| `linearBlending` | `boolean` | No | Enable or disable Blend Colors Using 1.0 Gamma | - |
| `workingGamma` | `"2.2" \| "2.4"` | No | Working gamma value (2.2 or 2.4) | - |

### `ae_audit_missing_assets`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Project & Checkpoints

Audit the project for missing footage items (AVItem.footageMissing & FileSource.missingFootagePath) and missing/substituted fonts (app.fonts.missingOrSubstitutedFonts, gated by AE 24.0+ feature detection).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `includeUsedIn` | `boolean` | No | Include the list of compositions referencing each missing footage item (default: true) | `true` |

### `ae_manage_project_item`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Project & Checkpoints

Manage project panel items and bins: create folders (addFolder), move items between folders (parentFolder), rename items, or set item label colors (0-16).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `action` | `"createFolder" \| "move" \| "rename" \| "setLabel"` | **Yes** | Operation to perform: 'createFolder', 'move', 'rename', or 'setLabel' | - |
| `itemId` | `integer` | No | Project item ID to modify (for 'move', 'rename', 'setLabel') | - |
| `itemName` | `string` | No | Project item name to modify when itemId is omitted (for 'move', 'rename', 'setLabel') | - |
| `name` | `string` | No | New folder name (for 'createFolder') or new item name (for 'rename') | - |
| `parentFolderId` | `integer` | No | Destination or parent folder item ID (for 'move', or optional parent for 'createFolder') | - |
| `parentFolderName` | `string` | No | Destination or parent folder name (for 'move', or optional parent for 'createFolder') | - |
| `toRoot` | `boolean` | No | Move item to the project root folder (for 'move') | `false` |
| `createParentIfMissing` | `boolean` | No | Create parentFolderName automatically if it does not exist | `false` |
| `label` | `integer` | No | After Effects label color index from 0 (None) to 16 (required for 'setLabel', optional for 'createFolder') | - |

### `ae_close_project`

**Toolset**: `project` · **Classification**: Mutating (Destructive) · **Category**: Project & Checkpoints

Close the active After Effects project using CloseOptions (save, dontSave, or prompt). Using saveMode='dontSave' is destructive and requires confirm=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `saveMode` | `"save" \| "dontSave" \| "prompt"` | **Yes** | Close behavior: 'save' (SAVE_CHANGES), 'dontSave' (DO_NOT_SAVE_CHANGES, requires confirm=true), or 'prompt' (PROMPT_TO_SAVE_CHANGES) | - |
| `savePath` | `string` | No | Optional .aep destination path to save an untitled project before closing when saveMode='save' (validated against AE_BRIDGE_ALLOWED_DIRS) | - |
| `confirm` | `boolean` | No | Required (confirm=true) when saveMode is 'dontSave' because unsaved project changes will be discarded | - |

### `ae_create_format_variant`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Social Variants & Reframe

Create an aspect ratio or format variation of a composition ('16:9', '9:16', '1:1', '4:5', '4:3', '21:9') using 'smartReframe' (duplicate + scale/reposition layers into title-safe boundaries), 'fit', 'fill', or 'fitBlurBackground' (with blurred backdrop).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `aspect` | `"16:9" \| "9:16" \| "1:1" \| "4:5" \| "4:3" \| "21:9"` | **Yes** | Target aspect ratio | - |
| `resolution` | `array` | No | Optional custom [width, height] resolution override in pixels | - |
| `method` | `"fill" \| "fit" \| "fitBlurBackground" \| "smartReframe"` | No | Reframing strategy: 'smartReframe' (duplicates and adjusts layers into safe areas), 'fitBlurBackground', 'fit', or 'fill' | `smartReframe` |
| `name` | `string` | No | Optional custom name for the new variant composition | - |

### `ae_create_all_social_variants`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Social Variants & Reframe

Batch-generate all channel-ready social media formats (YouTube, Shorts, Reels, TikTok, Instagram Feed/Portrait, X, LinkedIn) from a master composition and file them in a 'Social Variants' folder.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `platforms` | `array` | No | List of target platforms (defaults to all: youtube, shorts, reels, tiktok, instagramFeed, instagramPortrait, x, linkedin) | - |
| `method` | `"fill" \| "fit" \| "fitBlurBackground" \| "smartReframe"` | No | Reframing strategy (default 'smartReframe') | `smartReframe` |

### `ae_analyze_assets`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Asset & Beat Analysis

Inspect footage, audio, and visual assets in the After Effects project. Returns detailed metadata (durations, resolutions, audio channels) and a composited contact sheet grid displaying the middle frame of all visual assets with labels.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemIds` | `array` | No | Optional list of specific project item IDs to inspect | - |
| `folderName` | `string` | No | Optional project bin/folder name to filter assets by (e.g. 'Footage', 'Audio') | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_set_brand_kit`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Brand Identity Kit

Configure and persist the master brand kit (colors, typography, logo, and aesthetic style) stored at ~/.ae-bridge/brand.json. Used by storyboards, title cards, and recipes as default identity values.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | **Yes** | Brand or client name (e.g. 'Apex Robotics', 'Nova Labs') | - |
| `colors` | `object` | **Yes** | Brand color palette (primary, secondary, accent, background, text) | - |
| `fonts` | `object` | **Yes** | Brand typography (heading font, body font) | - |
| `logoPath` | `string` | No | Optional path to vector or high-res logo image file | - |
| `style` | `"minimal" \| "bold" \| "luxury" \| "playful" \| "tech"` | No | Brand aesthetic direction | `minimal` |

### `ae_get_brand_kit`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Brand Identity Kit

Retrieve the active brand kit from ~/.ae-bridge/brand.json (or default tech brand kit if none is configured).

*No parameters required.*

### `ae_build_storyboard`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Storyboard & Director

Assemble a complete multi-scene video from a Storyboard specification. Creates a master timeline comp, builds individual scene precomps, arranges them in sequence with transitions, adds soundtrack with beat-sync, applies brand styling and global looks, runs automated QA checks, and saves the project.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `storyboard` | `object` | **Yes** | Complete storyboard data specification | - |
| `compName` | `string` | No | Optional custom name for the master composition | - |

### `ae_update_scene`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Storyboard & Director

Update or rebuild a specific scene precomp within an existing storyboard composition without re-rendering or altering the other scenes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to the master storyboard composition | - |
| `sceneIndex` | `integer` | **Yes** | 0-based index of the scene to update | - |
| `changes` | `object` | **Yes** | Scene properties, content text, or effects to update | - |

### `ae_storyboard_schema`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Storyboard & Director

Retrieve the JSON schema definition and a complete working example of a Storyboard specification for planning and generating multi-scene videos.

*No parameters required.*

### `ae_list_recipes`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Video Production Recipes

List all available video production recipes with descriptions, target durations, and required template inputs.

*No parameters required.*

### `ae_get_recipe`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Video Production Recipes

Retrieve the full recipe template definition, description, and inputs schema by recipe name.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | **Yes** | Recipe name (e.g. 'youtubeIntro', 'logoReveal', 'productLaunch', 'hypePromo', 'socialAd15s', 'kineticTypography', 'eventRecap', 'cinematicTrailer', 'slideshow', 'countdown', 'tutorialIntro', 'lowerThirdPack') | - |

### `ae_run_recipe`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Video Production Recipes

Execute a video recipe in a single tool call. Fills input placeholders, builds all scenes, applies branding, and returns the assembled master composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | **Yes** | Recipe name to execute | - |
| `inputs` | `object` | No | Map of input values to substitute into the recipe placeholders | `[object Object]` |
| `compName` | `string` | No | Optional custom name for the resulting composition | - |

### `ae_list_styles`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Design Styles & Aesthetics

List all available design styles with palettes, motion curves, typography, and active indicator.

*No parameters required.*

### `ae_get_style`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Design Styles & Aesthetics

Retrieve complete specification for a design style. If name is omitted, returns the active style. Optionally overlays active brand kit colors and fonts if brand=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | No | Style identifier (e.g. 'cinematicNoir', 'neonCyber'). If omitted, active style is returned. | - |
| `brand` | `boolean` | No | If true, master brand kit colors and fonts override style defaults | `false` |

### `ae_set_active_style`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Design Styles & Aesthetics

Set the globally active design style used across storyboards, titles, motion curves, and finishing passes. Persisted in ~/.ae-bridge/state.json.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | **Yes** | Name of the style to activate (e.g. 'cinematicNoir', 'minimalPremium', 'neonCyber') | - |

### `ae_export_scene_graph`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Scene Graph Architecture

Export an entire After Effects composition into a clean, portable JSON scene graph (comp settings, layer stack, types, transforms, text styles, solids, effects, parenting, and optional keyframes & shape vector trees).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `includeKeyframes` | `boolean` | No | Include transform/shape keyframe arrays and temporal ease influences | `false` |
| `includeShapes` | `boolean` | No | Include Shape Layer vector group trees (rect, ellipse, star, path, fill, stroke, trim) | `false` |

### `ae_apply_scene_graph`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Scene Graph Architecture

Construct or reconstruct a composition from a portable JSON scene graph schema inside a single undo group.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `scene` | `object` | **Yes** | Scene graph payload describing the composition and its layers | - |

### `ae_list_components`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Studio Preset Vault & Components

List reusable motion graphics components available in the built-in AE Bridge library (hudCallout, cinematicTitleLockup, animatedStatCounter, glassCardOverlay) and user-saved components in ~/.ae-bridge/components.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `search` | `string` | No | Optional case-insensitive filter across ID, name, description, or tags | - |
| `source` | `"all" \| "builtin" \| "user"` | No | Filter by component source | `all` |

### `ae_save_component`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Studio Preset Vault & Components

Export an After Effects composition into a reusable, parameterized component JSON file stored in ~/.ae-bridge/components for one-click reuse across future projects.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | **Yes** | Component identifier / slug (e.g. 'brandLowerThird', 'clientOpener') | - |
| `title` | `string` | No | Human-readable component display title | - |
| `description` | `string` | No | Short description of the component | `` |
| `tags` | `array` | No | Search tags for the component library | `` |
| `parameters` | `object` | No | Optional default placeholder values (e.g. { TITLE: 'Hello' }) | - |

### `ae_insert_component`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Studio Preset Vault & Components

Instantiate a built-in or user-saved reusable motion graphics component into After Effects with customizable {{TOKEN}} text/parameter overrides.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | **Yes** | Component ID ('hudCallout', 'cinematicTitleLockup', 'animatedStatCounter', 'glassCardOverlay', or a user-saved component ID) | - |
| `compName` | `string` | No | Optional custom name for the created After Effects composition | - |
| `overrides` | `object` | No | Key-value overrides for component placeholders (e.g. { TITLE: 'LAUNCH DAY', SUBTITLE: 'Q4 Keynote' }) | - |

### `ae_direct`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Director Mode & Project Memory

Director Mode (v3.0): orchestrate an end-to-end edit from a brief + footage/audio across multiple deliverables (16:9, 9:16, 1:1, 4:5). Runs strategy planning, Track A cinema title compilation + 7-criterion DOM rubric, zero-render Edit QA, optional chunked AE assembly, and persists ~/.ae-bridge/projects/<projectId>/project.json for conversational resume ('15s shorter', 'swap opener to indieMinimal'). Never executes output renders without explicit user consent & panel approval.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `projectId` | `string` | No | Existing projectId to resume and revise from project memory | - |
| `name` | `string` | No | Project display name | - |
| `brief` | `string` | **Yes** | Free-text creative brief or revision instruction | - |
| `style` | `"talkingHead" \| "musicMontage" \| "trailer" \| "socialShort" \| "interviewDoc" \| "highlightReel"` | No | Optional explicit edit strategy (auto-inferred from brief when omitted) | - |
| `openerTemplate` | `string` | No | Cinema title template ID for the opener (e.g. 'prestigeDrama', 'indieMinimal', 'neonNoir', 'epicTrailerMetal') | - |
| `titleText` | `string` | No | Hero title text for the opener | - |
| `subtitleText` | `string` | No | Subtitle / credit line for the opener | - |
| `assets` | `object` | No | Media folder and optional music/VO/A-roll file paths | - |
| `deliverables` | `array` | No | Target deliverables (defaults to 30s 16:9 YouTube master) | - |
| `assembleInAe` | `boolean` | No | When true, also dispatches chunked assembly into After Effects (still zero renders) | `false` |
| `revision` | `object` | No | Structured conversational revision overrides applied on top of saved project memory | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_get_project_memory`

**Toolset**: `project` · **Classification**: Read-Only · **Category**: Director Mode & Project Memory

Read saved Director Mode project memory (~/.ae-bridge/projects/<projectId>/project.json) or list all persisted Director Mode projects, including plan versions, opener templates, edit/design scores, and revision history.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `projectId` | `string` | No | Specific projectId to load; omit to list all saved Director projects | - |

---

## Toolset: `layers`

**Layers & Timeline Editing** — Solid/null layer creation, layer switches, transforms, stacking order, and timeline editing (trim, split, sequence, ripple delete, fit, EDL assembly).

**Default Enabled**: Yes · **Tools**: 18

| Tool | Classification | Description |
|---|---|---|
| [`ae_add_solid`](#ae_add_solid) | Mutating | Add a colored solid or adjustment layer to a composition. |
| [`ae_add_null`](#ae_add_null) | Mutating | Add a null object layer to a composition for parenting, rigging, and motion control. |
| [`ae_list_layers`](#ae_list_layers) | Read-Only | List all layers in a composition with summaries of their types, switches, timing, track matte, and parent hierarchy. |
| [`ae_update_layer`](#ae_update_layer) | Mutating | Update layer properties including switches (motionBlur, guideLayer, collapseTransformation, adjustmentLayer, audioEnabled), timing, blend mode, label color, and parent link (with optional setParentWithJump). |
| [`ae_set_transform`](#ae_set_transform) | Mutating | Set static transform values (anchorPoint, position, scale, rotation, opacity) on a layer. |
| [`ae_duplicate_layer`](#ae_duplicate_layer) | Mutating | Duplicate an existing layer within a composition. |
| [`ae_delete_layer`](#ae_delete_layer) | Mutating (Destructive) | Delete a layer from a composition. |
| [`ae_reorder_layer`](#ae_reorder_layer) | Mutating | Change the stacking order index of a layer in a composition. |
| [`ae_set_track_matte`](#ae_set_track_matte) | Mutating | Set or remove a layer's track matte (ALPHA, ALPHA_INVERTED, LUMA, LUMA_INVERTED, or NONE). Supports arbitrary matte layer selection via setTrackMatte() on AE 23.0+; on AE < 23.0 supports adjacent-layer legacy trackMatteType and returns an explicit unsupported version error for non-adjacent matteLayerRef. |
| [`ae_get_layer_styles`](#ae_get_layer_styles) | Read-Only | Read already-present Layer Styles and their property values under 'ADBE Layer Styles' on a layer. Note: AE ExtendScript cannot add new Layer Styles via addProperty(); use ae_apply_preset with an .ffx preset to add styles first. |
| [`ae_set_layer_style`](#ae_set_layer_style) | Mutating | Update properties or enabled state of an ALREADY-PRESENT Layer Style under 'ADBE Layer Styles' (dropShadow, innerShadow, outerGlow, innerGlow, bevelEmboss, satin, colorOverlay, gradientOverlay, stroke). Returns a clear error if the style is not present on the layer because AE ExtendScript cannot call addProperty() on 'ADBE Layer Styles' (apply an .ffx preset via ae_apply_preset first). |
| [`ae_add_footage_to_comp`](#ae_add_footage_to_comp) | Mutating | Add a footage asset from the project bins into a composition with optional trim, timing, and aspect scaling. |
| [`ae_trim_layer`](#ae_trim_layer) | Mutating | Trim a layer's in-point and/or out-point without moving its source content or keyframe timing. |
| [`ae_split_layer`](#ae_split_layer) | Mutating | Split a layer into two at a specific point in time (creates a duplicate with matching in/out cuts). |
| [`ae_sequence_layers`](#ae_sequence_layers) | Mutating | Arrange multiple layers back-to-back in timeline order with optional gap or overlap. |
| [`ae_ripple_delete`](#ae_ripple_delete) | Mutating (Destructive) | Delete a layer from the composition and shift all subsequent layers to close the gap. |
| [`ae_fit_layer`](#ae_fit_layer) | Mutating | Scale and center a layer to fit, fill, or stretch to the composition dimensions. |
| [`ae_build_edit`](#ae_build_edit) | Mutating | High-level AI timeline builder: construct an entire edited video composition from a structured edit decision list (EDL) in one call. |

### `ae_add_solid`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Add a colored solid or adjustment layer to a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | **Yes** | Name of the solid layer | - |
| `color` | `array \| string` | **Yes** | Color of the solid layer | - |
| `width` | `integer` | No | Width in pixels (defaults to comp width) | - |
| `height` | `integer` | No | Height in pixels (defaults to comp height) | - |
| `adjustment` | `boolean` | No | Whether to create as an adjustment layer | `false` |

### `ae_add_null`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Add a null object layer to a composition for parenting, rigging, and motion control.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | **Yes** | Name of the null layer | - |

### `ae_list_layers`

**Toolset**: `layers` · **Classification**: Read-Only · **Category**: Layers & Transform

List all layers in a composition with summaries of their types, switches, timing, track matte, and parent hierarchy.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_update_layer`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Update layer properties including switches (motionBlur, guideLayer, collapseTransformation, adjustmentLayer, audioEnabled), timing, blend mode, label color, and parent link (with optional setParentWithJump).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to update | - |
| `name` | `string` | No | New layer name | - |
| `enabled` | `boolean` | No | Layer visibility switch | - |
| `solo` | `boolean` | No | Layer solo switch | - |
| `locked` | `boolean` | No | Layer lock switch | - |
| `shy` | `boolean` | No | Layer shy switch | - |
| `threeD` | `boolean` | No | Layer 3D switch | - |
| `motionBlur` | `boolean` | No | Layer motion blur switch (AVLayer only) | - |
| `guideLayer` | `boolean` | No | Layer guide layer switch (AVLayer only) | - |
| `collapseTransformation` | `boolean` | No | Collapse transformations / continuously rasterize switch (AVLayer only, requires canSetCollapseTransformation) | - |
| `adjustmentLayer` | `boolean` | No | Adjustment layer switch (AVLayer only) | - |
| `audioEnabled` | `boolean` | No | Layer audio enabled switch (AVLayer only) | - |
| `inPoint` | `number` | No | Layer in-point time in seconds | - |
| `outPoint` | `number` | No | Layer out-point time in seconds | - |
| `startTime` | `number` | No | Layer start time in seconds | - |
| `parent` | `object \| null` | No | Parent layer reference, or null to unparent | - |
| `parentLayerRef` | `any \| null` | No | Alias for parent: parent layer reference, or null to unparent | - |
| `parentWithJump` | `boolean` | No | When true and parent/parentLayerRef is specified, calls layer.setParentWithJump(parent) so local transform values are preserved | - |
| `blendMode` | `string` | No | Layer blending mode ('normal', 'add', 'screen', 'multiply', 'overlay', 'softLight', etc.) | - |
| `autoOrient` | `"off" \| "alongPath" \| "towardsCamera"` | No | Layer auto-orientation mode ('off', 'alongPath', or 'towardsCamera') | - |
| `label` | `integer` | No | Label color index (0-16) | - |

### `ae_set_transform`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Set static transform values (anchorPoint, position, scale, rotation, opacity) on a layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to modify transform on | - |
| `anchorPoint` | `array` | No | Anchor point [x, y] or [x, y, z] in pixels | - |
| `position` | `array` | No | Position [x, y] or [x, y, z] in pixels | - |
| `scale` | `number \| array` | No | Scale percentage as uniform number or [x, y, z] array | - |
| `rotation` | `number` | No | Rotation angle in degrees (Z-axis rotation for 3D layers) | - |
| `rotationX` | `number` | No | X-axis rotation angle in degrees for 3D layers | - |
| `rotationY` | `number` | No | Y-axis rotation angle in degrees for 3D layers | - |
| `rotationZ` | `number` | No | Z-axis rotation angle in degrees for 3D layers | - |
| `orientation` | `array` | No | 3D orientation [x, y, z] in degrees | - |
| `opacity` | `number` | No | Opacity percentage (0-100) | - |

### `ae_duplicate_layer`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Duplicate an existing layer within a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to duplicate | - |

### `ae_delete_layer`

**Toolset**: `layers` · **Classification**: Mutating (Destructive) · **Category**: Layers & Transform

Delete a layer from a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to delete | - |

### `ae_reorder_layer`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Change the stacking order index of a layer in a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to move | - |
| `newIndex` | `integer` | **Yes** | Target 1-based index in the layer stack | - |

### `ae_set_track_matte`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Set or remove a layer's track matte (ALPHA, ALPHA_INVERTED, LUMA, LUMA_INVERTED, or NONE). Supports arbitrary matte layer selection via setTrackMatte() on AE 23.0+; on AE < 23.0 supports adjacent-layer legacy trackMatteType and returns an explicit unsupported version error for non-adjacent matteLayerRef.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target AVLayer to apply or remove a track matte on | - |
| `matteType` | `"ALPHA" \| "ALPHA_INVERTED" \| "LUMA" \| "LUMA_INVERTED" \| "NONE"` | **Yes** | Track matte mode: 'ALPHA', 'ALPHA_INVERTED', 'LUMA', 'LUMA_INVERTED', or 'NONE' to remove | - |
| `matteLayerRef` | `object` | No | Source matte layer reference (any AVLayer in AE 23.0+; in AE < 23.0 only the layer directly above is supported; omitted defaults to the layer directly above) | - |

### `ae_get_layer_styles`

**Toolset**: `layers` · **Classification**: Read-Only · **Category**: Layers & Transform

Read already-present Layer Styles and their property values under 'ADBE Layer Styles' on a layer. Note: AE ExtendScript cannot add new Layer Styles via addProperty(); use ae_apply_preset with an .ffx preset to add styles first.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to inspect Layer Styles on | - |
| `style` | `"dropShadow" \| "innerShadow" \| "outerGlow" \| "innerGlow" \| "bevelEmboss" \| "satin" \| "colorOverlay" \| "gradientOverlay" \| "stroke"` | No | Optional specific Layer Style to inspect (returns an error if not present on the layer; omit to list all present styles) | - |

### `ae_set_layer_style`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Update properties or enabled state of an ALREADY-PRESENT Layer Style under 'ADBE Layer Styles' (dropShadow, innerShadow, outerGlow, innerGlow, bevelEmboss, satin, colorOverlay, gradientOverlay, stroke). Returns a clear error if the style is not present on the layer because AE ExtendScript cannot call addProperty() on 'ADBE Layer Styles' (apply an .ffx preset via ae_apply_preset first).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer containing the already-present Layer Style | - |
| `style` | `"dropShadow" \| "innerShadow" \| "outerGlow" \| "innerGlow" \| "bevelEmboss" \| "satin" \| "colorOverlay" \| "gradientOverlay" \| "stroke"` | **Yes** | Target Layer Style to update (must already be present on the layer) | - |
| `enabled` | `boolean` | No | Optional toggle to enable or disable the Layer Style | - |
| `properties` | `object` | No | Map of style property aliases, display names, or matchNames to values (e.g., { color: '#000000', opacity: 75, distance: 12, blur: 20 }) | - |

### `ae_add_footage_to_comp`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Timeline & Editing

Add a footage asset from the project bins into a composition with optional trim, timing, and aspect scaling.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `itemId` | `integer` | **Yes** | Project item ID of the footage or media asset | - |
| `startTime` | `number` | No | Timeline start time in seconds (default 0) | `0` |
| `inPoint` | `number` | No | Optional source in-point trim in seconds | - |
| `outPoint` | `number` | No | Optional source out-point trim in seconds | - |
| `fit` | `"none" \| "fit" \| "fill" \| "stretch"` | No | Aspect ratio fit mode | `none` |

### `ae_trim_layer`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Timeline & Editing

Trim a layer's in-point and/or out-point without moving its source content or keyframe timing.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to trim | - |
| `inPoint` | `number` | No | New layer in-point time in seconds | - |
| `outPoint` | `number` | No | New layer out-point time in seconds | - |

### `ae_split_layer`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Timeline & Editing

Split a layer into two at a specific point in time (creates a duplicate with matching in/out cuts).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Layer to split | - |
| `time` | `number` | **Yes** | Split timestamp in seconds | - |

### `ae_sequence_layers`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Timeline & Editing

Arrange multiple layers back-to-back in timeline order with optional gap or overlap.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | Ordered array of layer references to sequence | - |
| `startTime` | `number` | No | Start time in seconds for the first clip (default 0) | `0` |
| `gap` | `number` | No | Gap in seconds between clips (negative values create cross-fade overlaps) | `0` |

### `ae_ripple_delete`

**Toolset**: `layers` · **Classification**: Mutating (Destructive) · **Category**: Timeline & Editing

Delete a layer from the composition and shift all subsequent layers to close the gap.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to ripple delete | - |

### `ae_fit_layer`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Timeline & Editing

Scale and center a layer to fit, fill, or stretch to the composition dimensions.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to fit | - |
| `mode` | `"fit" \| "fill" \| "stretch"` | **Yes** | Fitting mode ('fit' preserves aspect, 'fill' crops, 'stretch' skews) | - |

### `ae_build_edit`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Timeline & Editing

High-level AI timeline builder: construct an entire edited video composition from a structured edit decision list (EDL) in one call.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Optional existing comp to place the edit into (if omitted, a new comp is created) | - |
| `name` | `string` | No | Name of the newly created composition (default 'AI Master Edit') | - |
| `width` | `integer` | No | Composition width in pixels | `1920` |
| `height` | `integer` | No | Composition height in pixels | `1080` |
| `frameRate` | `number` | No | Composition frame rate in fps | `30` |
| `clips` | `array` | **Yes** | List of clips in timeline order | - |
| `musicItemId` | `integer` | No | Optional background music track footage item ID | - |

---

## Toolset: `text`

**Text, Titles & Captions** — Text layers, title cards, lower thirds, text animators, audio transcription, and kinetic captions.

**Default Enabled**: Yes · **Tools**: 12

| Tool | Classification | Description |
|---|---|---|
| [`ae_add_text`](#ae_add_text) | Mutating | Add a point or paragraph (box) text layer with formatting, font, size, fill/stroke styling, tracking, leading, baseline shift, and alignment to a composition. |
| [`ae_create_title_card`](#ae_create_title_card) | Mutating | Create a complete cinematic title card composition with typography, gold/color accent, atmosphere background, and coordinated animations. |
| [`ae_create_lower_third`](#ae_create_lower_third) | Mutating | Create a broadcast-quality lower third composition or layer group in bar, modern, or boxed style. |
| [`ae_apply_title_preset`](#ae_apply_title_preset) | Mutating | Apply high-level title styling or motion preset to a text layer ('fadeIn', 'fadeOut', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown', 'scalePop', 'spinIn', 'blurIn', 'typewriter', 'cinematicPush', 'trackingOut'). |
| [`ae_add_text_animator`](#ae_add_text_animator) | Mutating | Add an After Effects Text Animator group with custom animated properties (opacity, tracking, position, scale, rotation, blur, color) and Range, Wiggly, or Expression selectors. |
| [`ae_get_text_document`](#ae_get_text_document) | Read-Only | Read the full TextDocument attributes of a text layer (text, font, fontSize, fill/stroke colors and flags, strokeWidth, strokeOverFill, tracking, leading, autoLeading, baselineShift, justification, fauxBold, fauxItalic, allCaps, smallCaps, boxText, boxTextSize). |
| [`ae_update_text`](#ae_update_text) | Mutating | Update any subset of TextDocument character and paragraph attributes on an existing text layer without recreating it. |
| [`ae_list_fonts`](#ae_list_fonts) | Read-Only | List installed system fonts or missing/substituted project fonts via AE 24.0+ app.fonts, with optional search, family filter, and missingOnly toggle. |
| [`ae_set_text_path`](#ae_set_text_path) | Mutating | Configure Text Path Options (ADBE Text Path Options) on a text layer to bind text to a mask path and adjust reverse, perpendicular, force align, and margin settings. |
| [`ae_style_text_range`](#ae_style_text_range) | Mutating | Style a per-character sub-range on a text layer via TextDocument.characterRange (requires AE 24.2+/24.3+, guarded at runtime). |
| [`ae_transcribe_audio`](#ae_transcribe_audio) | Read-Only | Extract speech timestamps from an audio/video file or format raw transcript text/SRT into structured kinetic caption segments. |
| [`ae_kinetic_captions`](#ae_kinetic_captions) | Mutating | Generate animated word-by-word or phrase-by-phrase kinetic typography captions in After Effects with customizable styling (word_pop, bounce, typewriter). |

### `ae_add_text`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Layers & Transform

Add a point or paragraph (box) text layer with formatting, font, size, fill/stroke styling, tracking, leading, baseline shift, and alignment to a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `text` | `string` | **Yes** | Text string content to display | - |
| `font` | `string` | No | Font family or PostScript font name | - |
| `fontSize` | `number` | No | Font size in points (default 100) | `100` |
| `fillColor` | `array \| string` | No | Text fill color | - |
| `justification` | `"left" \| "center" \| "right" \| "fullJustifyLastLineLeft" \| "fullJustifyLastLineRight" \| "fullJustifyLastLineCenter" \| "fullJustifyLastLineFull"` | No | Paragraph text alignment | - |
| `position` | `array` | No | 2D/3D position [x, y] or [x, y, z] in pixels (defaults to comp center) | - |
| `boxSize` | `array` | No | Optional paragraph box text dimensions [width, height] in pixels (uses addBoxText when provided) | - |
| `tracking` | `number` | No | Tracking (letter spacing) value | - |
| `leading` | `number` | No | Manual line leading in points | - |
| `strokeColor` | `any` | No | Text stroke color (enables stroke unless applyStroke=false) | - |
| `strokeWidth` | `number` | No | Stroke width in pixels | - |
| `applyStroke` | `boolean` | No | Enable or disable text stroke | - |
| `baselineShift` | `number` | No | Baseline shift offset in pixels | - |
| `fauxBold` | `boolean` | No | Enable or disable faux bold (AE 24.0+) | - |
| `fauxItalic` | `boolean` | No | Enable or disable faux italic (AE 24.0+) | - |
| `allCaps` | `boolean` | No | Enable or disable All Caps (AE 24.0+ FontCapsOption) | - |
| `perCharacter3D` | `boolean` | No | Enable per-character 3D transforms (layer.threeDPerChar) for 3D character animation | - |

### `ae_create_title_card`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Titles & Lower Thirds

Create a complete cinematic title card composition with typography, gold/color accent, atmosphere background, and coordinated animations.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compName` | `string` | No | Composition name (default: title + ' — Title Card') | - |
| `title` | `string` | **Yes** | Main title text to display (e.g. 'THE LAST SIGNAL') | - |
| `subtitle` | `string` | No | Subtitle text to display below the title (e.g. 'A film by Alex Rivera') | - |
| `accentColor` | `array \| string` | No | Accent element color (hex or [r,g,b] array, default gold '#D4AF37') | - |
| `titleColor` | `any` | No | Main title text color (default platinum white '#F5F5F7') | - |
| `subtitleColor` | `any` | No | Subtitle text color (default matches accentColor) | - |
| `bgColor` | `any` | No | Background atmosphere color (default '#08090D') | - |
| `accentStyle` | `"line" \| "bar" \| "box" \| "glow" \| "none"` | No | Style of visual accent element | `line` |
| `style` | `"cinematic" \| "minimal" \| "bold" \| "dramatic" \| "neon"` | No | Overall aesthetic style preset | `cinematic` |
| `width` | `integer` | No | Width in pixels (default 1920) | `1920` |
| `height` | `integer` | No | Height in pixels (default 1080) | `1080` |
| `duration` | `number` | No | Duration in seconds (default 8) | `8` |
| `frameRate` | `number` | No | Frame rate in fps (default 24) | `24` |
| `animate` | `boolean` | No | Whether to generate professional push-in, reveal, and fade animations | `true` |

### `ae_create_lower_third`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Titles & Lower Thirds

Create a broadcast-quality lower third composition or layer group in bar, modern, or boxed style.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compName` | `string` | No | Composition name (default: name + ' — Lower Third') | - |
| `compRef` | `object` | No | Optional reference to an existing composition to add the lower third into | - |
| `name` | `string` | **Yes** | Primary name text (e.g. 'Alex Rivera') | - |
| `title` | `string` | No | Secondary role/title text (e.g. 'Motion Designer') | - |
| `style` | `"bar" \| "minimal" \| "boxed" \| "modern" \| "line"` | No | Visual style preset of the lower third | `bar` |
| `accentColor` | `array \| string` | No | Accent bar color (default gold '#D4AF37') | - |
| `primaryColor` | `any` | No | Primary text color (default '#FFFFFF') | - |
| `secondaryColor` | `any` | No | Secondary text color (default '#D4AF37') | - |
| `plateColor` | `any` | No | Background container plate color (default '#0F141F') | - |
| `plateOpacity` | `number` | No | Plate opacity percentage (0-100) | `92` |
| `position` | `array` | No | Anchor [x, y] position in pixels (default lower-left [260, 880]) | - |
| `width` | `integer` | No | Width in pixels (default 1920) | `1920` |
| `height` | `integer` | No | Height in pixels (default 1080) | `1080` |
| `duration` | `number` | No | Duration in seconds (default 6) | `6` |
| `frameRate` | `number` | No | Frame rate in fps (default 30) | `30` |
| `animate` | `boolean` | No | Whether to generate intro wipe, hold, and outro resolve animations | `true` |

### `ae_apply_title_preset`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Titles & Lower Thirds

Apply high-level title styling or motion preset to a text layer ('fadeIn', 'fadeOut', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown', 'scalePop', 'spinIn', 'blurIn', 'typewriter', 'cinematicPush', 'trackingOut').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target text layer | - |
| `preset` | `"fadeUpChars" \| "blurReveal" \| "trackingCollapse" \| "popWords" \| "typewriter" \| "flip3D" \| "slideMaskUp" \| "glitchIn" \| "scaleDownSettle" \| "lineByLine" \| "fadeIn" \| "fadeOut" \| "slideInLeft" \| "slideInRight" \| "slideInUp" \| "slideInDown" \| "scalePop" \| "spinIn" \| "blurIn" \| "cinematicPush" \| "trackingOut"` | **Yes** | Title motion preset | - |
| `startTime` | `number` | No | Start time in seconds (default 0) | `0` |
| `duration` | `number` | No | Duration in seconds (default 0.6) | `0.6` |
| `options` | `object` | No | Optional animation tuning parameters (e.g. tracking, blur, rotations) | - |

### `ae_add_text_animator`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Titles & Lower Thirds

Add an After Effects Text Animator group with custom animated properties (opacity, tracking, position, scale, rotation, blur, color) and Range, Wiggly, or Expression selectors.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target text layer | - |
| `name` | `string` | No | Name of the animator group | `Text Animator` |
| `properties` | `object` | **Yes** | Map of animator properties to add | - |
| `selectorType` | `"range" \| "wiggly" \| "expression"` | No | Selector type ('range', 'wiggly', or 'expression') | `range` |
| `basedOn` | `"characters" \| "charactersExcludingSpaces" \| "words" \| "lines"` | No | Units selection basis | `characters` |
| `start` | `number` | No | Selector start percentage (0-100) | - |
| `end` | `number` | No | Selector end percentage (0-100) | - |
| `offset` | `number` | No | Selector offset percentage (-100 to 100) | - |
| `expression` | `string` | No | Expression for the Expression Selector's Amount property (used when selectorType is 'expression') | - |
| `amount` | `number \| array` | No | Static Amount value for the Expression Selector (used when selectorType is 'expression') | - |
| `animate` | `object` | No | Optional keyframed selector animation specification | - |

### `ae_get_text_document`

**Toolset**: `text` · **Classification**: Read-Only · **Category**: Text & Typography

Read the full TextDocument attributes of a text layer (text, font, fontSize, fill/stroke colors and flags, strokeWidth, strokeOverFill, tracking, leading, autoLeading, baselineShift, justification, fauxBold, fauxItalic, allCaps, smallCaps, boxText, boxTextSize).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target text layer to inspect | - |
| `time` | `number` | No | Optional composition time in seconds to sample keyframed Source Text | - |

### `ae_update_text`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Text & Typography

Update any subset of TextDocument character and paragraph attributes on an existing text layer without recreating it.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target text layer to update | - |
| `time` | `number` | No | Optional composition time in seconds to set a Source Text keyframe | - |
| `text` | `string` | No | Updated text string content | - |
| `font` | `string` | No | Font PostScript name (e.g. 'Arial-BoldMT') | - |
| `fontSize` | `number` | No | Font size in points | - |
| `fillColor` | `array \| string` | No | Text fill color (automatically sets applyFill=true unless applyFill=false is passed) | - |
| `applyFill` | `boolean` | No | Enable or disable text fill | - |
| `strokeColor` | `any` | No | Text stroke color (automatically sets applyStroke=true unless applyStroke=false is passed) | - |
| `applyStroke` | `boolean` | No | Enable or disable text stroke | - |
| `strokeWidth` | `number` | No | Stroke width in pixels | - |
| `strokeOverFill` | `boolean` | No | Render stroke over fill (true) or fill over stroke (false) | - |
| `tracking` | `number` | No | Tracking (letter spacing) value | - |
| `leading` | `number` | No | Manual line leading in points (disables autoLeading unless autoLeading=true) | - |
| `autoLeading` | `boolean` | No | Enable or disable automatic line leading | - |
| `baselineShift` | `number` | No | Baseline shift offset in pixels | - |
| `justification` | `"left" \| "center" \| "right" \| "fullJustifyLastLineLeft" \| "fullJustifyLastLineRight" \| "fullJustifyLastLineCenter" \| "fullJustifyLastLineFull"` | No | Paragraph text alignment / justification | - |
| `fauxBold` | `boolean` | No | Enable or disable faux bold (write requires AE 24.0+) | - |
| `fauxItalic` | `boolean` | No | Enable or disable faux italic (write requires AE 24.0+) | - |
| `allCaps` | `boolean` | No | Enable or disable All Caps (requires AE 24.0+ FontCapsOption) | - |
| `smallCaps` | `boolean` | No | Enable or disable Small Caps (requires AE 24.0+ FontCapsOption) | - |
| `boxTextSize` | `array` | No | Paragraph box text dimensions [width, height] in pixels (box text layers only) | - |
| `perCharacter3D` | `boolean` | No | Enable or disable per-character 3D transforms (layer.threeDPerChar) | - |

### `ae_list_fonts`

**Toolset**: `text` · **Classification**: Read-Only · **Category**: Text & Typography

List installed system fonts or missing/substituted project fonts via AE 24.0+ app.fonts, with optional search, family filter, and missingOnly toggle.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `search` | `string` | No | Case-insensitive substring matching postScriptName, familyName, styleName, or fullName | - |
| `family` | `string` | No | Case-insensitive filter matching font familyName | - |
| `missingOnly` | `boolean` | No | When true, list only missing or substituted fonts referenced by the active project | `false` |
| `limit` | `integer` | No | Optional maximum number of font entries to return | - |

### `ae_set_text_path`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Text & Typography

Configure Text Path Options (ADBE Text Path Options) on a text layer to bind text to a mask path and adjust reverse, perpendicular, force align, and margin settings.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target text layer | - |
| `maskIndex` | `integer` | No | 1-based mask index on the text layer to attach to, or 0 for None | - |
| `maskName` | `string` | No | Name of a mask on the text layer to attach to (alternative to maskIndex) | - |
| `reversePath` | `boolean` | No | Reverse text direction along the path (ADBE Text Reverse Path) | - |
| `perpendicularToPath` | `boolean` | No | Keep characters perpendicular to the path (ADBE Text Perpendicular To Path) | - |
| `forceAlignPath` | `boolean` | No | Force-align characters along the path between margins (ADBE Text Force Align Path) | - |
| `firstMargin` | `number` | No | First margin offset along the path in pixels (ADBE Text First Margin) | - |
| `lastMargin` | `number` | No | Last margin offset along the path in pixels (ADBE Text Last Margin) | - |

### `ae_style_text_range`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Text & Typography

Style a per-character sub-range on a text layer via TextDocument.characterRange (requires AE 24.2+/24.3+, guarded at runtime).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target text layer | - |
| `startIndex` | `integer` | **Yes** | 0-based inclusive starting character index | - |
| `count` | `integer` | **Yes** | Number of characters to style starting from startIndex | - |
| `text` | `string` | No | Optional replacement text for the selected character range | - |
| `font` | `string` | No | Font PostScript name for the range | - |
| `fontSize` | `number` | No | Font size in points for the range | - |
| `fillColor` | `array \| string` | No | Fill color for the range | - |
| `applyFill` | `boolean` | No | Enable or disable fill for the range | - |
| `strokeColor` | `any` | No | Stroke color for the range | - |
| `applyStroke` | `boolean` | No | Enable or disable stroke for the range | - |
| `strokeWidth` | `number` | No | Stroke width in pixels for the range | - |
| `strokeOverFill` | `boolean` | No | Render stroke over fill for the range | - |
| `tracking` | `number` | No | Tracking value for the range | - |
| `leading` | `number` | No | Manual leading in points for the range | - |
| `autoLeading` | `boolean` | No | Enable or disable auto leading for the range | - |
| `baselineShift` | `number` | No | Baseline shift in pixels for the range | - |
| `fauxBold` | `boolean` | No | Enable or disable faux bold for the range | - |
| `fauxItalic` | `boolean` | No | Enable or disable faux italic for the range | - |
| `allCaps` | `boolean` | No | Enable or disable All Caps for the range | - |
| `smallCaps` | `boolean` | No | Enable or disable Small Caps for the range | - |

### `ae_transcribe_audio`

**Toolset**: `text` · **Classification**: Read-Only · **Category**: Audio Transcription & Captions

Extract speech timestamps from an audio/video file or format raw transcript text/SRT into structured kinetic caption segments.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `filePath` | `string` | No | Path to local audio or video media file to transcribe | - |
| `rawTranscript` | `string` | No | Pre-existing raw transcript, SRT, or VTT string to parse without Whisper | - |
| `language` | `string` | No | Audio language code (default 'en') | `en` |

### `ae_kinetic_captions`

**Toolset**: `text` · **Classification**: Mutating · **Category**: Audio Transcription & Captions

Generate animated word-by-word or phrase-by-phrase kinetic typography captions in After Effects with customizable styling (word_pop, bounce, typewriter).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `captions` | `array \| string` | **Yes** | Caption segments or SRT string to animate | - |
| `style` | `"word_pop" \| "bounce" \| "typewriter"` | No | Kinetic animation style | `word_pop` |
| `fontSize` | `number` | No | Caption font size in points (default 72) | `72` |
| `fillColor` | `array \| string` | No | Base text fill color (defaults to white) | - |
| `highlightColor` | `any` | No | Highlighted word color (defaults to yellow/gold) | - |
| `position` | `array` | No | 2D position [x, y] in comp coordinates (defaults to bottom center) | - |

---

## Toolset: `shapes`

**Shapes & Masks** — Vector shape layers, parametric primitives, Bezier paths, shape operators, and layer masks.

**Default Enabled**: Yes · **Tools**: 8

| Tool | Classification | Description |
|---|---|---|
| [`ae_add_shape`](#ae_add_shape) | Mutating | Add a parametric shape layer (rectangle, ellipse, star, or polygon) with optional fill, stroke, and roundness. |
| [`ae_list_masks`](#ae_list_masks) | Read-Only | List all masks on a layer including index, name, maskMode, inverted, opacity, feather, expansion, Bezier vertices, tangents, and closed state. |
| [`ae_add_mask`](#ae_add_mask) | Mutating | Add a mask to a layer via ADBE Mask Parade supporting rectangle, ellipse, or custom Bezier path geometry with mode, inversion, feather, expansion, opacity, and name. |
| [`ae_update_mask`](#ae_update_mask) | Mutating | Update an existing mask on a layer by index or name (Bezier vertices/tangents/closed, maskMode, inverted, feather, expansion, opacity, or name). |
| [`ae_remove_mask`](#ae_remove_mask) | Mutating (Destructive) | Permanently remove a mask from a layer by index or name. Destructive action: requires confirm=true. |
| [`ae_add_shape_path`](#ae_add_shape_path) | Mutating | Add a custom Bezier vector path on a new Shape Layer (or as a new ADBE Vector Group on an existing Shape Layer when layerRef is provided) with optional fill and stroke (including lineCap, lineJoin, and dashes). |
| [`ae_add_shape_operator`](#ae_add_shape_operator) | Mutating | Add and configure a Shape Layer path operator (trim, repeater, merge, wiggle, offset, roundCorners, zigZag, puckerBloat, twist, or wiggleTransform) at the Shape Layer root or inside a named ADBE Vector Group. |
| [`ae_add_shape_gradient`](#ae_add_shape_gradient) | Mutating | Add a linear or radial Gradient Fill (ADBE Vector Graphic - G-Fill) or Gradient Stroke (ADBE Vector Graphic - G-Stroke) to a Shape Layer root or named vector group. |

### `ae_add_shape`

**Toolset**: `shapes` · **Classification**: Mutating · **Category**: Layers & Transform

Add a parametric shape layer (rectangle, ellipse, star, or polygon) with optional fill, stroke, and roundness.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | **Yes** | Name of the shape layer | - |
| `shape` | `"rectangle" \| "ellipse" \| "star" \| "polygon"` | **Yes** | Parametric shape geometry | - |
| `size` | `array` | **Yes** | Shape dimensions [width, height] in pixels | - |
| `fillColor` | `array \| string` | No | Shape fill color | - |
| `strokeColor` | `any` | No | Shape stroke color | - |
| `strokeWidth` | `number` | No | Stroke width in pixels | - |
| `roundness` | `number` | No | Corner roundness in pixels | - |

### `ae_list_masks`

**Toolset**: `shapes` · **Classification**: Read-Only · **Category**: Shapes & Masks

List all masks on a layer including index, name, maskMode, inverted, opacity, feather, expansion, Bezier vertices, tangents, and closed state.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer whose masks will be listed | - |
| `time` | `number` | No | Optional comp time in seconds at which to evaluate animated mask properties (defaults to current comp time) | - |

### `ae_add_mask`

**Toolset**: `shapes` · **Classification**: Mutating · **Category**: Shapes & Masks

Add a mask to a layer via ADBE Mask Parade supporting rectangle, ellipse, or custom Bezier path geometry with mode, inversion, feather, expansion, opacity, and name.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to add the mask to | - |
| `shapeType` | `"rectangle" \| "ellipse" \| "path"` | No | Mask shape geometry: 'rectangle', 'ellipse', or custom Bezier 'path' | `rectangle` |
| `bounds` | `object` | No | Bounding box { x, y, width, height } in layer coordinates for 'rectangle' or 'ellipse' masks | - |
| `vertices` | `array` | No | 2D [x, y] vertices in layer coordinates (required when shapeType is 'path') | - |
| `inTangents` | `array` | No | Optional incoming Bezier tangent offsets [dx, dy] per vertex (must match vertices length) | - |
| `outTangents` | `array` | No | Optional outgoing Bezier tangent offsets [dx, dy] per vertex (must match vertices length) | - |
| `closed` | `boolean` | No | Whether the mask path is closed (default true) | `true` |
| `maskMode` | `"ADD" \| "SUBTRACT" \| "INTERSECT" \| "LIGHTEN" \| "DARKEN" \| "DIFFERENCE" \| "NONE"` | No | Mask blending mode | `ADD` |
| `inverted` | `boolean` | No | Whether the mask is inverted | `false` |
| `feather` | `number \| array` | No | Mask feather in pixels: scalar (uniform) or [featherX, featherY] | - |
| `expansion` | `number` | No | Mask expansion in pixels (positive expands, negative contracts) | - |
| `opacity` | `number` | No | Mask opacity percentage (0-100) | - |
| `name` | `string` | No | Optional display name for the mask | - |

### `ae_update_mask`

**Toolset**: `shapes` · **Classification**: Mutating · **Category**: Shapes & Masks

Update an existing mask on a layer by index or name (Bezier vertices/tangents/closed, maskMode, inverted, feather, expansion, opacity, or name).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer containing the mask | - |
| `maskRef` | `integer \| string \| object` | **Yes** | Reference to a mask by 1-based index, exact name, or { maskIndex, maskName } | - |
| `name` | `string` | No | New display name for the mask | - |
| `vertices` | `array` | No | Updated 2D [x, y] path vertices in layer coordinates | - |
| `inTangents` | `array` | No | Updated incoming Bezier tangent offsets [dx, dy] per vertex | - |
| `outTangents` | `array` | No | Updated outgoing Bezier tangent offsets [dx, dy] per vertex | - |
| `closed` | `boolean` | No | Whether the mask path is closed | - |
| `maskMode` | `"ADD" \| "SUBTRACT" \| "INTERSECT" \| "LIGHTEN" \| "DARKEN" \| "DIFFERENCE" \| "NONE"` | No | Mask blending mode | - |
| `inverted` | `boolean` | No | Whether the mask is inverted | - |
| `feather` | `number \| array` | No | Mask feather in pixels: scalar (uniform) or [featherX, featherY] | - |
| `expansion` | `number` | No | Mask expansion in pixels | - |
| `opacity` | `number` | No | Mask opacity percentage (0-100) | - |

### `ae_remove_mask`

**Toolset**: `shapes` · **Classification**: Mutating (Destructive) · **Category**: Shapes & Masks

Permanently remove a mask from a layer by index or name. Destructive action: requires confirm=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer containing the mask | - |
| `maskRef` | `integer \| string \| object` | **Yes** | Reference to a mask by 1-based index, exact name, or { maskIndex, maskName } | - |
| `confirm` | `boolean` | No | Must be set to true to confirm permanently removing the mask | - |

### `ae_add_shape_path`

**Toolset**: `shapes` · **Classification**: Mutating · **Category**: Shapes & Masks

Add a custom Bezier vector path on a new Shape Layer (or as a new ADBE Vector Group on an existing Shape Layer when layerRef is provided) with optional fill and stroke (including lineCap, lineJoin, and dashes).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Existing Shape Layer to append a new ADBE Vector Group to; omit to create a new Shape Layer | - |
| `name` | `string` | No | Layer name when creating a new Shape Layer (ignored when layerRef is provided) | - |
| `groupName` | `string` | No | Name for the created ADBE Vector Group | - |
| `vertices` | `array` | **Yes** | Array of 2D [x, y] Bezier vertices in shape layer coordinates | - |
| `inTangents` | `array` | No | Optional incoming Bezier tangent offsets [dx, dy] per vertex | - |
| `outTangents` | `array` | No | Optional outgoing Bezier tangent offsets [dx, dy] per vertex | - |
| `closed` | `boolean` | No | Whether the vector path is closed (default true) | `true` |
| `fill` | `object` | No | Vector shape fill configuration | - |
| `stroke` | `object` | No | Vector shape stroke configuration | - |

### `ae_add_shape_operator`

**Toolset**: `shapes` · **Classification**: Mutating · **Category**: Shapes & Masks

Add and configure a Shape Layer path operator (trim, repeater, merge, wiggle, offset, roundCorners, zigZag, puckerBloat, twist, or wiggleTransform) at the Shape Layer root or inside a named ADBE Vector Group.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target Shape Layer | - |
| `groupName` | `string` | No | Optional name of an ADBE Vector Group inside the Shape Layer; omit to add at the Shape Layer root | - |
| `name` | `string` | No | Optional custom display name for the operator | - |
| `operator` | `"trim" \| "repeater" \| "merge" \| "wiggle" \| "offset" \| "roundCorners" \| "zigZag" \| "puckerBloat" \| "twist" \| "wiggleTransform"` | **Yes** | Shape Layer path operator type | - |
| `settings` | `object` | No | Operator-specific settings validated strictly against the chosen operator type | - |

### `ae_add_shape_gradient`

**Toolset**: `shapes` · **Classification**: Mutating · **Category**: Shapes & Masks

Add a linear or radial Gradient Fill (ADBE Vector Graphic - G-Fill) or Gradient Stroke (ADBE Vector Graphic - G-Stroke) to a Shape Layer root or named vector group.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target Shape Layer | - |
| `groupName` | `string` | No | Optional vector group name inside the Shape Layer | - |
| `name` | `string` | No | Optional display name for the gradient property | - |
| `target` | `"fill" \| "stroke"` | No | Gradient Fill ('fill') or Gradient Stroke ('stroke') | `fill` |
| `gradientType` | `"linear" \| "radial"` | No | Gradient geometry ('linear' or 'radial') | `linear` |
| `startPoint` | `array` | No | Gradient start point [x, y] in shape coordinates | - |
| `endPoint` | `any` | No | Gradient end point [x, y] in shape coordinates | - |
| `highlightLength` | `number` | No | Radial gradient highlight length (-100 to 100) | - |
| `highlightAngle` | `number` | No | Radial gradient highlight angle in degrees | - |
| `opacity` | `number` | No | Gradient opacity percentage (0-100) | - |
| `strokeWidth` | `number` | No | Stroke width in pixels (when target='stroke') | - |

---

## Toolset: `effects`

**Effects, Color & Finishing** — Native effects, Lumetri color grading, LUTs, cinematic look stacks, distortions, optical light effects, particle systems, procedural backgrounds, and compositing finish passes.

**Default Enabled**: Yes · **Tools**: 24

| Tool | Classification | Description |
|---|---|---|
| [`ae_list_installed_effects`](#ae_list_installed_effects) | Read-Only | List all installed After Effects plugins and effects with display names, matchNames, and categories. |
| [`ae_add_effect`](#ae_add_effect) | Mutating | Add an effect to a layer in After Effects and optionally initialize its property values. |
| [`ae_set_effect_property`](#ae_set_effect_property) | Mutating | Set the value of an effect parameter on a layer (supports numbers, arrays, booleans, hex colors, LAYER_INDEX, and MASK_INDEX; returns a clear error on CUSTOM_VALUE/NO_VALUE properties). |
| [`ae_list_layer_effects`](#ae_list_layer_effects) | Read-Only | List all effects applied to a layer including their enabled state, parameter values, and PropertyValueType safety metadata (unreadable CUSTOM_VALUE/NO_VALUE properties never throw). |
| [`ae_apply_preset`](#ae_apply_preset) | Mutating | Apply an After Effects .ffx Animation Preset file to a target layer via layer.applyPreset() (unlocks Layer Styles presets, complex Curves/Levels setups, and reusable effect stacks). |
| [`ae_update_effect`](#ae_update_effect) | Mutating | Update an existing effect inside a layer's Effect Parade: toggle enabled state, rename the effect, or reorder its stack index via effect.moveTo(newIndex). |
| [`ae_remove_effect`](#ae_remove_effect) | Mutating (Destructive) | Remove an effect from a layer by name or 1-based index. |
| [`ae_key_screen`](#ae_key_screen) | Mutating | Apply a multi-stage VFX chroma-keying rig (Keylight 1.2 with Linear Color Key fallback, Advanced Spill Suppressor, and optional Simple Choker) to cleanly remove green, blue, or custom screen backgrounds. |
| [`ae_add_light_wrap`](#ae_add_light_wrap) | Mutating | Create a native VFX light-wrap layer above a keyed foreground subject that bleeds blurred background illumination softly around the subject silhouette edges using Screen blend and Set Matte. |
| [`ae_color_grade`](#ae_color_grade) | Mutating | Apply cinematic Lumetri color grading parameters (exposure, contrast, highlights, shadows, saturation, temperature, tint, vibrance) to any clip or adjustment layer. |
| [`ae_apply_lut`](#ae_apply_lut) | Mutating | Load and apply a 3D LUT (.cube, .3dl, .look) file to a layer using After Effects' native Apply Color LUT effect. |
| [`ae_add_adjustment_grade`](#ae_add_adjustment_grade) | Mutating | Add a master adjustment layer on top of the composition with a curated cinematic color look preset. |
| [`ae_match_color`](#ae_match_color) | Mutating | Automatically color-match a target layer to a reference layer, reference comp frame, or local reference image by measuring optical RGB/luminance statistics with sharp and applying calibrated Lumetri Color offsets. |
| [`ae_apply_look`](#ae_apply_look) | Mutating | Apply a polished stylistic look or film emulation effect stack to a layer, or across the whole composition as a top adjustment layer ('filmGrain', 'vignette', 'chromaticAberration', 'vhs', 'glitch', 'neonGlow', 'dreamy', 'lightLeak', 'filmBurn', 'halftone', 'posterizeTime', 'scanlines', 'bloom', 'cinemaBars'). |
| [`ae_list_looks`](#ae_list_looks) | Read-Only | List all available stylistic visual looks, film emulations, descriptions, and the effects used by each stack. |
| [`ae_add_particles`](#ae_add_particles) | Mutating | Generate a procedural particle system solid layer using CC Particle World / Systems II (or Trapcode Particular if installed and requested). Presets: 'dust', 'sparks', 'snow', 'rain', 'bokeh', 'embers', 'confetti', 'magicTrail', 'explosion', 'starfield'. |
| [`ae_list_particle_presets`](#ae_list_particle_presets) | Read-Only | List all available particle presets with physics descriptions, particle types, and recommended usage. |
| [`ae_create_background`](#ae_create_background) | Mutating | Generate an animated procedural motion graphic background layer ('gradient', 'radialGlow', 'fractalClouds', 'liquid', 'grid', 'stripes', 'noiseTexture', 'aurora') placed at the bottom of the layer stack. |
| [`ae_apply_distortion`](#ae_apply_distortion) | Mutating | Apply animated optical warping, liquid displacement, wave ripples, twirls, shatter, or mosaic pixelation to a layer ('waveWarp', 'turbulent', 'ripple', 'bulge', 'twirl', 'heatHaze', 'liquify-style displace', 'shatter', 'pixelate'). |
| [`ae_add_light_effect`](#ae_add_light_effect) | Mutating | Add cinematic volumetric light rays, optical lens flares, metallic light sweeps, god rays, or radial shines ('lightRays', 'lensFlare', 'lightSweep', 'godRays', 'shine'). |
| [`ae_finish_pass`](#ae_finish_pass) | Mutating | Apply a high-end compositing finishing pass on top of a composition in a toggleable 'FINISH' group (depth haze, light wrap, bloom & glow, chromatic aberration, film grain matched to resolution, vignette, color grade matching style palette, optional halation and anamorphic streak flare, foreground dust particles and background atmosphere). |
| [`ae_remove_finish_pass`](#ae_remove_finish_pass) | Mutating (Destructive) | Remove all finishing pass adjustment layers, particles, and controllers from a composition. |
| [`ae_list_presets`](#ae_list_presets) | Read-Only | List curated built-in studio effect presets (Glassmorphism, Neon Tube Glow, Kodak 2383 Film, VHS CRT, Liquid Chrome, Editorial Polish) plus any discovered .ffx presets in ~/.ae-bridge/presets or a custom directory. |
| [`ae_apply_studio_preset`](#ae_apply_studio_preset) | Mutating | Apply a curated studio preset from the AE Bridge Preset Vault (or a matching .ffx file from ~/.ae-bridge/presets) onto a layer with optional intensity scaling. |

### `ae_list_installed_effects`

**Toolset**: `effects` · **Classification**: Read-Only · **Category**: Effects

List all installed After Effects plugins and effects with display names, matchNames, and categories.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `filter` | `string` | No | Case-insensitive keyword to filter effect names, matchNames, or categories | - |

### `ae_add_effect`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Effects

Add an effect to a layer in After Effects and optionally initialize its property values.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `effect` | `string` | **Yes** | Effect display name or matchName (e.g. 'Gaussian Blur' or 'ADBE Gaussian Blur 2') | - |
| `properties` | `object` | No | Initial property values to assign (e.g. { 'Blurriness': 25 }) | - |

### `ae_set_effect_property`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Effects

Set the value of an effect parameter on a layer (supports numbers, arrays, booleans, hex colors, LAYER_INDEX, and MASK_INDEX; returns a clear error on CUSTOM_VALUE/NO_VALUE properties).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `effect` | `string \| number` | **Yes** | Effect display name, matchName, or 1-based index | - |
| `property` | `string` | **Yes** | Property name on the effect (e.g. 'Blurriness' or 'Color') | - |
| `value` | `number \| string \| boolean \| array` | **Yes** | Value to assign (scalar, array, hex color, or 0/1-based integer for LAYER_INDEX/MASK_INDEX) | - |

### `ae_list_layer_effects`

**Toolset**: `effects` · **Classification**: Read-Only · **Category**: Effects

List all effects applied to a layer including their enabled state, parameter values, and PropertyValueType safety metadata (unreadable CUSTOM_VALUE/NO_VALUE properties never throw).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |

### `ae_apply_preset`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Effects

Apply an After Effects .ffx Animation Preset file to a target layer via layer.applyPreset() (unlocks Layer Styles presets, complex Curves/Levels setups, and reusable effect stacks).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to apply the .ffx preset to | - |
| `presetPath` | `string` | **Yes** | Path to an After Effects .ffx Animation Preset file | - |

### `ae_update_effect`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Effects

Update an existing effect inside a layer's Effect Parade: toggle enabled state, rename the effect, or reorder its stack index via effect.moveTo(newIndex).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `effect` | `string \| integer` | **Yes** | Effect display name, matchName, or 1-based index | - |
| `enabled` | `boolean` | No | Enable (true) or disable/bypass (false) the effect | - |
| `name` | `string` | No | New display name for the effect | - |
| `newIndex` | `integer` | No | New 1-based stacking index in the layer's Effect Parade (uses effect.moveTo) | - |

### `ae_remove_effect`

**Toolset**: `effects` · **Classification**: Mutating (Destructive) · **Category**: Effects

Remove an effect from a layer by name or 1-based index.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `effect` | `string \| number` | **Yes** | Effect name, matchName, or 1-based index to remove | - |

### `ae_key_screen`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Effects

Apply a multi-stage VFX chroma-keying rig (Keylight 1.2 with Linear Color Key fallback, Advanced Spill Suppressor, and optional Simple Choker) to cleanly remove green, blue, or custom screen backgrounds.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Foreground footage layer to chroma-key | - |
| `screenColor` | `string \| any` | No | Backdrop color preset ('green', 'blue') or exact hex/[r,g,b] screen color | `green` |
| `screenGain` | `number` | No | Keylight screen gain (default 100) | `100` |
| `screenBalance` | `number` | No | Keylight screen balance (default 50) | `50` |
| `clipBlack` | `number` | No | Matte clip black threshold (0-100, default 8) | `8` |
| `clipWhite` | `number` | No | Matte clip white threshold (0-100, default 92) | `92` |
| `screenShrinkGrow` | `number` | No | Matte shrink/grow in pixels (default -0.5) | `-0.5` |
| `screenSoftness` | `number` | No | Matte edge softness in pixels (default 0.5) | `0.5` |
| `despill` | `boolean` | No | Add Advanced Spill Suppressor after the keyer (default true) | `true` |
| `edgeChoke` | `number` | No | Optional Simple Choker edge choke pixels (0 = disabled) | `0` |

### `ae_add_light_wrap`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Effects

Create a native VFX light-wrap layer above a keyed foreground subject that bleeds blurred background illumination softly around the subject silhouette edges using Screen blend and Set Matte.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `foregroundLayerRef` | `object` | **Yes** | Keyed / transparent foreground subject layer | - |
| `backgroundLayerRef` | `object` | **Yes** | Background plate layer providing ambient edge spill | - |
| `name` | `string` | No | Optional custom name for the created light wrap layer | - |
| `intensity` | `number` | No | Light wrap layer opacity percentage (0-100, default 45) | `45` |
| `blurRadius` | `number` | No | Background pre-blur radius in pixels (default 35) | `35` |
| `edgeSoftness` | `number` | No | Inward edge wrap feather radius in pixels (default 18) | `18` |

### `ae_color_grade`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Color Grading & Looks

Apply cinematic Lumetri color grading parameters (exposure, contrast, highlights, shadows, saturation, temperature, tint, vibrance) to any clip or adjustment layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target video clip or adjustment layer to grade | - |
| `exposure` | `number` | No | Exposure compensation in stops (e.g. -1.0 to +1.0) | - |
| `contrast` | `number` | No | Contrast adjustment (-100 to +100) | - |
| `highlights` | `number` | No | Highlight recovery/boost (-100 to +100) | - |
| `shadows` | `number` | No | Shadow lift/crush (-100 to +100) | - |
| `saturation` | `number` | No | Color saturation percentage (0 = black & white, 100 = neutral, 200 = hyper-saturated) | - |
| `temperature` | `number` | No | White balance color temperature (-100 cool/blue to +100 warm/amber) | - |
| `tint` | `number` | No | White balance tint (-100 green to +100 magenta) | - |
| `vibrance` | `number` | No | Smart skin-tone protective vibrance (-100 to +100) | - |

### `ae_apply_lut`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Color Grading & Looks

Load and apply a 3D LUT (.cube, .3dl, .look) file to a layer using After Effects' native Apply Color LUT effect.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target video clip or adjustment layer | - |
| `lutPath` | `string` | **Yes** | Absolute file path to the 3D LUT file (.cube, .3dl) | - |

### `ae_add_adjustment_grade`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Color Grading & Looks

Add a master adjustment layer on top of the composition with a curated cinematic color look preset.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `look` | `"cinematic" \| "tealOrange" \| "warm" \| "cool" \| "bw" \| "vintage" \| "highContrast"` | **Yes** | Curated color grading aesthetic preset | - |

### `ae_match_color`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Color Grading & Looks

Automatically color-match a target layer to a reference layer, reference comp frame, or local reference image by measuring optical RGB/luminance statistics with sharp and applying calibrated Lumetri Color offsets.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `targetLayerRef` | `object` | **Yes** | Target clip/layer to color-match | - |
| `referenceLayerRef` | `object` | No | Reference layer in the comp to match against | - |
| `referenceCompRef` | `any` | No | Optional separate reference composition (defaults to compRef) | - |
| `referenceImagePath` | `string` | No | Optional local reference image (.png/.jpg) instead of a comp layer | - |
| `time` | `number` | No | Timestamp in seconds to sample target and reference frames | `0` |
| `strength` | `number` | No | Color match blend strength (0.0 = none, 1.0 = full match, default 0.85) | `0.85` |
| `dryRun` | `boolean` | No | When true, computes and reports matched Lumetri values without mutating the layer | `false` |

### `ae_apply_look`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Cinematic Looks & Presets

Apply a polished stylistic look or film emulation effect stack to a layer, or across the whole composition as a top adjustment layer ('filmGrain', 'vignette', 'chromaticAberration', 'vhs', 'glitch', 'neonGlow', 'dreamy', 'lightLeak', 'filmBurn', 'halftone', 'posterizeTime', 'scanlines', 'bloom', 'cinemaBars').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Target layer to style. If omitted, generates a new full-comp adjustment layer on top | - |
| `look` | `"filmGrain" \| "vignette" \| "chromaticAberration" \| "vhs" \| "glitch" \| "neonGlow" \| "dreamy" \| "lightLeak" \| "filmBurn" \| "halftone" \| "posterizeTime" \| "scanlines" \| "bloom" \| "cinemaBars"` | **Yes** | Stylistic look preset name | - |
| `intensity` | `number` | No | Multiplier for effect parameters and intensity (default 1) | `1` |

### `ae_list_looks`

**Toolset**: `effects` · **Classification**: Read-Only · **Category**: Cinematic Looks & Presets

List all available stylistic visual looks, film emulations, descriptions, and the effects used by each stack.

*No parameters required.*

### `ae_add_particles`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Particle Systems

Generate a procedural particle system solid layer using CC Particle World / Systems II (or Trapcode Particular if installed and requested). Presets: 'dust', 'sparks', 'snow', 'rain', 'bokeh', 'embers', 'confetti', 'magicTrail', 'explosion', 'starfield'.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `preset` | `"dust" \| "sparks" \| "snow" \| "rain" \| "bokeh" \| "embers" \| "confetti" \| "magicTrail" \| "explosion" \| "starfield"` | **Yes** | Particle physics and aesthetic preset | - |
| `color` | `array \| string` | No | Primary tint color for birth/sparks | - |
| `amount` | `number` | No | Particle quantity multiplier (default 1) | `1` |
| `startTime` | `number` | No | In-point time on comp timeline (seconds) | `0` |
| `duration` | `number` | No | Duration in seconds (default: remaining comp length) | - |
| `options` | `object` | No | Additional configuration options | - |

### `ae_list_particle_presets`

**Toolset**: `effects` · **Classification**: Read-Only · **Category**: Particle Systems

List all available particle presets with physics descriptions, particle types, and recommended usage.

*No parameters required.*

### `ae_create_background`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Procedural Backgrounds

Generate an animated procedural motion graphic background layer ('gradient', 'radialGlow', 'fractalClouds', 'liquid', 'grid', 'stripes', 'noiseTexture', 'aurora') placed at the bottom of the layer stack.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `type` | `"gradient" \| "radialGlow" \| "fractalClouds" \| "liquid" \| "grid" \| "stripes" \| "noiseTexture" \| "aurora"` | **Yes** | Motion graphic background type | - |
| `colors` | `object` | No | Custom color palette overrides | - |
| `animated` | `boolean` | No | Whether to animate procedural evolution, drift, or scrolling (default true) | `true` |
| `duration` | `number` | No | Duration in seconds (default: composition duration) | - |

### `ae_apply_distortion`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Distortion & Glitch

Apply animated optical warping, liquid displacement, wave ripples, twirls, shatter, or mosaic pixelation to a layer ('waveWarp', 'turbulent', 'ripple', 'bulge', 'twirl', 'heatHaze', 'liquify-style displace', 'shatter', 'pixelate').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to distort | - |
| `type` | `"waveWarp" \| "turbulent" \| "ripple" \| "bulge" \| "twirl" \| "heatHaze" \| "liquify-style displace" \| "shatter" \| "pixelate"` | **Yes** | Distortion effect algorithm | - |
| `amount` | `number` | No | Intensity multiplier for distortion parameters (default 1) | `1` |
| `animate` | `boolean` | No | Whether to animate procedural evolution, wave phase, or turbulence (default true) | `true` |

### `ae_add_light_effect`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Distortion & Glitch

Add cinematic volumetric light rays, optical lens flares, metallic light sweeps, god rays, or radial shines ('lightRays', 'lensFlare', 'lightSweep', 'godRays', 'shine').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Layer to apply effect directly to. If omitted, generates an adjustment layer on top | - |
| `type` | `"lightRays" \| "lensFlare" \| "lightSweep" \| "godRays" \| "shine"` | **Yes** | Optical light effect preset | - |
| `position` | `array` | No | 2D position coordinates [x, y] in pixels | - |
| `color` | `array \| string` | No | Light tint or glow color | - |

### `ae_finish_pass`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Finishing Pass & Compositing

Apply a high-end compositing finishing pass on top of a composition in a toggleable 'FINISH' group (depth haze, light wrap, bloom & glow, chromatic aberration, film grain matched to resolution, vignette, color grade matching style palette, optional halation and anamorphic streak flare, foreground dust particles and background atmosphere).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `level` | `"subtle" \| "rich" \| "extreme"` | No | Finishing intensity level: 'subtle' for refined minimalism, 'rich' for balanced broadcast master, 'extreme' for heavy stylized look | `rich` |
| `style` | `string` | No | Style identifier (e.g. 'cinematicNoir', 'neonCyber', 'minimalPremium'). If omitted, the currently active style is used. | - |

### `ae_remove_finish_pass`

**Toolset**: `effects` · **Classification**: Mutating (Destructive) · **Category**: Finishing Pass & Compositing

Remove all finishing pass adjustment layers, particles, and controllers from a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_list_presets`

**Toolset**: `effects` · **Classification**: Read-Only · **Category**: Studio Preset Vault & Components

List curated built-in studio effect presets (Glassmorphism, Neon Tube Glow, Kodak 2383 Film, VHS CRT, Liquid Chrome, Editorial Polish) plus any discovered .ffx presets in ~/.ae-bridge/presets or a custom directory.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `category` | `string` | No | Optional preset category filter ('ui', 'stylize', 'color', 'retro', 'metallic', 'finishing') | - |
| `search` | `string` | No | Optional case-insensitive keyword filter | - |
| `extraDir` | `string` | No | Optional additional directory path to scan for .ffx preset files | - |

### `ae_apply_studio_preset`

**Toolset**: `effects` · **Classification**: Mutating · **Category**: Studio Preset Vault & Components

Apply a curated studio preset from the AE Bridge Preset Vault (or a matching .ffx file from ~/.ae-bridge/presets) onto a layer with optional intensity scaling.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to receive the studio preset | - |
| `preset` | `string` | **Yes** | Studio preset ID ('glassmorphismCard', 'neonTubeGlow', 'kodak2383Film', 'vhsCrtRetro', 'liquidChromeText', 'editorialCleanPolish') or .ffx preset ID | - |
| `intensity` | `number` | No | Effect intensity multiplier (default 1.0) | `1` |

---

## Toolset: `animation`

**Animation, Motion & Rigs** — Property introspection, keyframes, expressions, motion presets, easing curves, layer staggering, expression controls/rigs, transitions, and time remapping/speed ramping.

**Default Enabled**: Yes · **Tools**: 26

| Tool | Classification | Description |
|---|---|---|
| [`ae_list_properties`](#ae_list_properties) | Read-Only | List animatable properties and groups of a layer in After Effects up to a given depth. |
| [`ae_get_property`](#ae_get_property) | Read-Only | Get detailed information, current value, keyframe list (including spatial tangents and roving for spatial properties), expression, expressionEnabled, and expressionError for a property. |
| [`ae_set_property`](#ae_set_property) | Mutating | Set the static value of an After Effects property (number, array, hex color, boolean, or string). |
| [`ae_add_keyframes`](#ae_add_keyframes) | Mutating | Add or update keyframes on a property with easing curves (linear, easeIn, easeOut, easyEase, hold, bezier), optional separate inType/outType interpolation, and optional spatial tangents and roving. |
| [`ae_set_spatial_keyframe`](#ae_set_spatial_keyframe) | Mutating | Configure spatial motion-path tangents, auto-Bezier, continuous handles, and roving on an existing keyframe of a spatial property (TwoD_SPATIAL or ThreeD_SPATIAL). |
| [`ae_remove_keyframes`](#ae_remove_keyframes) | Mutating (Destructive) | Remove keyframes from an After Effects property by times or clear all keyframes. |
| [`ae_set_expression`](#ae_set_expression) | Mutating | Set, remove, or enable/disable an expression on an After Effects property. Pass an empty string to remove, or pass only 'enabled' to toggle prop.expressionEnabled without wiping the expression text. |
| [`ae_autofix_expressions`](#ae_autofix_expressions) | Mutating | Repair broken expressions project-wide using After Effects' app.project.autoFixExpressions(oldText, newText) and optionally scan for remaining expressionError properties. |
| [`ae_animate`](#ae_animate) | Mutating | Apply quick professional motion presets ('fadeIn', 'fadeOut', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown', 'scalePop', 'spinIn', 'blurIn', 'typewriter') with snappy ease-out curves. |
| [`ae_describe_property_tree`](#ae_describe_property_tree) | Read-Only | Deeply inspect and introspect a layer's entire property hierarchy: match names, types, current values, expressions, keyframe counts, modification states, and property paths. |
| [`ae_loop_property`](#ae_loop_property) | Mutating | Apply a verified After Effects loopOut() or loopIn() expression ('cycle', 'pingpong', 'offset', or 'continue') to any keyframed property. |
| [`ae_add_transition`](#ae_add_transition) | Mutating | Add a smooth, high-impact motion graphic transition between two overlapping or adjacent layers in a composition. |
| [`ae_list_transitions`](#ae_list_transitions) | Read-Only | List all available video transition types with categories and animation descriptions. |
| [`ae_set_speed`](#ae_set_speed) | Mutating | Change layer playback speed percentage using stretch (e.g. 100 for normal, 200 for 2x fast-motion, 50 for slow-motion, -100 for reverse). |
| [`ae_enable_time_remap`](#ae_enable_time_remap) | Mutating | Enable time remapping on a layer to allow non-linear retiming, freeze frames, and variable speed ramps. |
| [`ae_speed_ramp`](#ae_speed_ramp) | Mutating | Apply a smooth multi-point speed ramp curve (e.g. fast-to-slow-to-fast) using time remapping with bezier easing. |
| [`ae_freeze_frame`](#ae_freeze_frame) | Mutating | Freeze video playback at a specific timestamp using a hold time-remapping keyframe. |
| [`ae_set_frame_blending`](#ae_set_frame_blending) | Mutating | Configure frame blending on a retimed or stretched layer for ultra-smooth optical flow or frame mix interpolation. |
| [`ae_add_expression_control`](#ae_add_expression_control) | Mutating | Add an expression control effect to a layer ('slider', 'angle', 'checkbox', 'color', 'point', 'point3d', 'layer', 'dropdown') to drive dynamic rigs and parameters. For 'dropdown' controls (AE 17.0.1+), optionally populate menu option labels via 'items'. |
| [`ae_set_dropdown_items`](#ae_set_dropdown_items) | Mutating | Configure the menu option labels of an existing Dropdown Menu Control effect (ADBE Dropdown Control) via setPropertyParameters (requires AE 17.0.1+). |
| [`ae_link_property`](#ae_link_property) | Mutating | Create a pick-whip dynamic link connecting targetLayer's property to sourceLayer's property with optional multiplier and offset. |
| [`ae_apply_rig`](#ae_apply_rig) | Mutating | Apply a modular dynamic animation expression rig with exposed UI slider controls ('wiggle', 'smoothWiggle', 'loop', 'bounce', 'elastic', 'pendulum', 'orbit', 'flicker', 'counter', 'typeCursor', 'delayFollow', 'audioReact', 'autoFade', 'lookAt', 'breathing', 'scaleToBeat'). |
| [`ae_list_rigs`](#ae_list_rigs) | Read-Only | List all available procedural expression rigs with descriptions, applicable properties, and UI controls added. |
| [`ae_bake_expression`](#ae_bake_expression) | Mutating | Bake an active expression into explicit keyframes across the layer duration, then remove the expression for performance and stability. |
| [`ae_apply_motion_curve`](#ae_apply_motion_curve) | Mutating | Re-ease existing keyframes on a layer property using high-end named motion curves ('expoOut', 'expoInOut', 'quintOut', 'backOut' with overshoot, 'snap', 'smooth', 'heavy', 'elasticOut', 'linear'). |
| [`ae_stagger`](#ae_stagger) | Mutating | Offset layer start times in sequence for natural cascading visual entrance and rhythmic motion choreography. |

### `ae_list_properties`

**Toolset**: `animation` · **Classification**: Read-Only · **Category**: Animation & Keyframes

List animatable properties and groups of a layer in After Effects up to a given depth.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to inspect | - |
| `path` | `string \| array` | No | Optional property or group path to start from | - |
| `depth` | `integer` | No | Traversal depth for child groups (default 2) | `2` |

### `ae_get_property`

**Toolset**: `animation` · **Classification**: Read-Only · **Category**: Animation & Keyframes

Get detailed information, current value, keyframe list (including spatial tangents and roving for spatial properties), expression, expressionEnabled, and expressionError for a property.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path (e.g. ['Transform', 'Position'] or shortcut 'position') | - |

### `ae_set_property`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Animation & Keyframes

Set the static value of an After Effects property (number, array, hex color, boolean, or string).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path (e.g. ['Transform', 'Opacity'] or shortcut 'opacity') | - |
| `value` | `number \| string \| boolean \| array` | **Yes** | Value to assign (scalar, number array, or hex color string) | - |

### `ae_add_keyframes`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Animation & Keyframes

Add or update keyframes on a property with easing curves (linear, easeIn, easeOut, easyEase, hold, bezier), optional separate inType/outType interpolation, and optional spatial tangents and roving.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path (e.g. ['Transform', 'Position'] or 'scale') | - |
| `keyframes` | `array` | **Yes** | List of keyframes to set with time, value, and optional easing, split inType/outType, or spatial parameters | - |

### `ae_set_spatial_keyframe`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Animation & Keyframes

Configure spatial motion-path tangents, auto-Bezier, continuous handles, and roving on an existing keyframe of a spatial property (TwoD_SPATIAL or ThreeD_SPATIAL).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Spatial property path (e.g. 'position', 'anchorPoint', or ['Transform', 'Position']) | - |
| `keyIndex` | `integer` | No | 1-based keyframe index on the property (provide keyIndex or time) | - |
| `time` | `number` | No | Keyframe time in seconds matched within 0.001s (provide keyIndex or time) | - |
| `inTangent` | `array` | No | Incoming spatial motion-path tangent vector [x, y] (2D) or [x, y, z] (3D) | - |
| `outTangent` | `any` | No | Outgoing spatial motion-path tangent vector [x, y] (2D) or [x, y, z] (3D) | - |
| `autoBezier` | `boolean` | No | Enable or disable spatial auto-Bezier on the keyframe | - |
| `continuous` | `boolean` | No | Enable or disable continuous (collinear) spatial tangents on the keyframe | - |
| `roving` | `boolean` | No | Enable or disable roving across time (spatial intermediate keyframes only; invalid on first or last keyframe) | - |

### `ae_remove_keyframes`

**Toolset**: `animation` · **Classification**: Mutating (Destructive) · **Category**: Animation & Keyframes

Remove keyframes from an After Effects property by times or clear all keyframes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path | - |
| `times` | `array` | No | Optional array of keyframe times in seconds to delete. If omitted, all keyframes are removed. | - |

### `ae_set_expression`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Animation & Keyframes

Set, remove, or enable/disable an expression on an After Effects property. Pass an empty string to remove, or pass only 'enabled' to toggle prop.expressionEnabled without wiping the expression text.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path | - |
| `expression` | `string` | No | Expression script string to assign, or empty string to remove. Omit when only toggling 'enabled'. | - |
| `enabled` | `boolean` | No | Optional toggle for prop.expressionEnabled without wiping existing expression text | - |

### `ae_autofix_expressions`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Animation & Keyframes

Repair broken expressions project-wide using After Effects' app.project.autoFixExpressions(oldText, newText) and optionally scan for remaining expressionError properties.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `oldText` | `string` | **Yes** | Substring in broken expressions to replace | - |
| `newText` | `string` | **Yes** | Replacement text to test in broken expressions | - |
| `scanErrors` | `boolean` | No | Scan compositions for remaining expressionError properties before and after auto-fix (default true) | `true` |
| `compRef` | `object` | No | Optional composition to scope the post-fix expressionError scan (defaults to all compositions in the project) | - |

### `ae_animate`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Animation & Keyframes

Apply quick professional motion presets ('fadeIn', 'fadeOut', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown', 'scalePop', 'spinIn', 'blurIn', 'typewriter') with snappy ease-out curves.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to animate | - |
| `preset` | `"fadeIn" \| "fadeOut" \| "slideInLeft" \| "slideInRight" \| "slideInUp" \| "slideInDown" \| "scalePop" \| "spinIn" \| "blurIn" \| "typewriter"` | **Yes** | Motion graphics animation preset | - |
| `startTime` | `number` | No | Animation start time in seconds (default 0) | `0` |
| `duration` | `number` | No | Animation duration in seconds (default 0.6) | `0.6` |
| `options` | `object` | No | Optional preset parameters (e.g. { distance: 1920, rotations: 2, blurriness: 80 }) | - |

### `ae_describe_property_tree`

**Toolset**: `animation` · **Classification**: Read-Only · **Category**: Animation & Keyframes

Deeply inspect and introspect a layer's entire property hierarchy: match names, types, current values, expressions, keyframe counts, modification states, and property paths.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to inspect | - |
| `path` | `string \| array` | No | Optional property or group path to start from (e.g. ['Transform'] or ['Effects']) | - |
| `maxDepth` | `integer` | No | Maximum recursion depth (default 5) | `5` |

### `ae_loop_property`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Animation & Keyframes

Apply a verified After Effects loopOut() or loopIn() expression ('cycle', 'pingpong', 'offset', or 'continue') to any keyframed property.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer containing the animated property | - |
| `path` | `string \| array` | **Yes** | Property path (e.g. 'position', 'rotation', 'scale', or ['Transform', 'Opacity']) | - |
| `direction` | `"out" \| "in"` | No | Loop direction: 'out' (loopOut after last keyframe) or 'in' (loopIn before first keyframe) | `out` |
| `type` | `"cycle" \| "pingpong" \| "offset" \| "continue"` | No | Loop interpolation mode | `cycle` |
| `numKeyframes` | `integer` | No | Number of keyframe segments to loop (0 = all keyframes) | `0` |

### `ae_add_transition`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Transitions

Add a smooth, high-impact motion graphic transition between two overlapping or adjacent layers in a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerA` | `object` | **Yes** | Outgoing layer | - |
| `layerB` | `object` | **Yes** | Incoming layer | - |
| `type` | `"crossDissolve" \| "dipToBlack" \| "dipToWhite" \| "slideLeft" \| "slideRight" \| "pushUp" \| "zoomIn" \| "zoomBlur" \| "linearWipe" \| "radialWipe" \| "glitchCut" \| "whipPan"` | **Yes** | Transition type preset | - |
| `duration` | `number` | No | Transition duration in seconds (default 0.5) | `0.5` |

### `ae_list_transitions`

**Toolset**: `animation` · **Classification**: Read-Only · **Category**: Transitions

List all available video transition types with categories and animation descriptions.

*No parameters required.*

### `ae_set_speed`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Time Remapping & Speed

Change layer playback speed percentage using stretch (e.g. 100 for normal, 200 for 2x fast-motion, 50 for slow-motion, -100 for reverse).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to change speed | - |
| `speed` | `number` | **Yes** | Speed percentage (positive for forward, negative for reverse playback) | - |

### `ae_enable_time_remap`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Time Remapping & Speed

Enable time remapping on a layer to allow non-linear retiming, freeze frames, and variable speed ramps.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to enable time remapping | - |

### `ae_speed_ramp`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Time Remapping & Speed

Apply a smooth multi-point speed ramp curve (e.g. fast-to-slow-to-fast) using time remapping with bezier easing.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to speed ramp | - |
| `points` | `array` | **Yes** | Array of keyframe points defining the speed curve | - |

### `ae_freeze_frame`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Time Remapping & Speed

Freeze video playback at a specific timestamp using a hold time-remapping keyframe.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to freeze | - |
| `time` | `number` | **Yes** | Timestamp in seconds to freeze | - |
| `duration` | `number` | No | Optional duration to extend the held frame | - |

### `ae_set_frame_blending`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Time Remapping & Speed

Configure frame blending on a retimed or stretched layer for ultra-smooth optical flow or frame mix interpolation.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `mode` | `"off" \| "frameMix" \| "pixelMotion"` | **Yes** | Frame blending mode ('pixelMotion' uses optical flow vector interpolation) | - |

### `ae_add_expression_control`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Motion & Physics Rigs

Add an expression control effect to a layer ('slider', 'angle', 'checkbox', 'color', 'point', 'point3d', 'layer', 'dropdown') to drive dynamic rigs and parameters. For 'dropdown' controls (AE 17.0.1+), optionally populate menu option labels via 'items'.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to receive the expression control | - |
| `type` | `"slider" \| "angle" \| "checkbox" \| "color" \| "point" \| "point3d" \| "layer" \| "dropdown"` | **Yes** | Type of expression control | - |
| `name` | `string` | **Yes** | User-facing label/name of the control | - |
| `value` | `number \| boolean \| string \| array` | No | Initial control value | - |
| `items` | `array` | No | Optional dropdown menu option labels when type is 'dropdown' (AE 17.0.1+; non-empty strings, no duplicates, no '\|') | - |

### `ae_set_dropdown_items`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Motion & Physics Rigs

Configure the menu option labels of an existing Dropdown Menu Control effect (ADBE Dropdown Control) via setPropertyParameters (requires AE 17.0.1+).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer containing the Dropdown Menu Control | - |
| `control` | `string \| integer` | No | Dropdown Menu Control effect name or 1-based effect index on the layer (provide control or path) | - |
| `path` | `string \| array` | No | Optional property path to the Dropdown Menu Control effect or its Menu property (provide control or path) | - |
| `items` | `array` | **Yes** | Ordered list of dropdown menu option labels (non-empty strings, no duplicates, no '\|' delimiter) | - |
| `value` | `integer` | No | Optional 1-based menu item index to select after updating items | - |

### `ae_link_property`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Motion & Physics Rigs

Create a pick-whip dynamic link connecting targetLayer's property to sourceLayer's property with optional multiplier and offset.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `sourceLayer` | `object` | **Yes** | Source layer being observed | - |
| `sourcePath` | `string \| array` | **Yes** | Property path on source layer | - |
| `targetLayer` | `object` | **Yes** | Target layer receiving the expression | - |
| `targetPath` | `any \| any` | **Yes** | Property path on target layer to be driven | - |
| `multiplier` | `number` | No | Multiplier scalar for the driven property | `1` |
| `offset` | `number` | No | Constant offset added to the driven property | `0` |

### `ae_apply_rig`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Motion & Physics Rigs

Apply a modular dynamic animation expression rig with exposed UI slider controls ('wiggle', 'smoothWiggle', 'loop', 'bounce', 'elastic', 'pendulum', 'orbit', 'flicker', 'counter', 'typeCursor', 'delayFollow', 'audioReact', 'autoFade', 'lookAt', 'breathing', 'scaleToBeat').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path or shortcut (e.g. 'position', 'scale', 'rotation', 'opacity', 'Source Text') | - |
| `rig` | `"wiggle" \| "smoothWiggle" \| "loop" \| "bounce" \| "elastic" \| "pendulum" \| "orbit" \| "flicker" \| "counter" \| "typeCursor" \| "delayFollow" \| "audioReact" \| "autoFade" \| "lookAt" \| "breathing" \| "scaleToBeat"` | **Yes** | Animation rig algorithm to apply | - |
| `options` | `object` | No | Rig-specific configuration options | - |

### `ae_list_rigs`

**Toolset**: `animation` · **Classification**: Read-Only · **Category**: Motion & Physics Rigs

List all available procedural expression rigs with descriptions, applicable properties, and UI controls added.

*No parameters required.*

### `ae_bake_expression`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Motion & Physics Rigs

Bake an active expression into explicit keyframes across the layer duration, then remove the expression for performance and stability.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Layer containing the expression | - |
| `path` | `string \| array` | **Yes** | Property path or shortcut with active expression to bake | - |

### `ae_apply_motion_curve`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Motion Language & Easing

Re-ease existing keyframes on a layer property using high-end named motion curves ('expoOut', 'expoInOut', 'quintOut', 'backOut' with overshoot, 'snap', 'smooth', 'heavy', 'elasticOut', 'linear').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer possessing keyframes | - |
| `path` | `string \| array` | **Yes** | Property path (e.g. 'position', 'scale', 'opacity', or ['Transform', 'Position']) | - |
| `curve` | `"expoOut" \| "expoInOut" \| "quintOut" \| "backOut" \| "snap" \| "smooth" \| "heavy" \| "elasticOut" \| "linear"` | **Yes** | Named motion curve to apply | - |

### `ae_stagger`

**Toolset**: `animation` · **Classification**: Mutating · **Category**: Motion Language & Easing

Offset layer start times in sequence for natural cascading visual entrance and rhythmic motion choreography.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | Ordered array of layer references to stagger | - |
| `delay` | `number` | No | Time delay offset in seconds between consecutive layers (default 0.06s) | `0.06` |
| `order` | `"forward" \| "reverse" \| "center" \| "random"` | No | Staggering cascade order: 'forward' (top to bottom), 'reverse', 'center' (midpoint radiating out), or 'random' | `forward` |

---

## Toolset: `3D`

**3D, Cameras & Lighting** — 3D renderers, layer extrusion, PBR materials, 3D model import, 3D primitives, cameras/rigs/DoF, lighting rigs, environment lights, and preset 3D scenes.

**Default Enabled**: No (opt-in via `AE_BRIDGE_TOOLSETS`) · **Tools**: 25

| Tool | Classification | Description |
|---|---|---|
| [`ae_add_camera`](#ae_add_camera) | Mutating | Add a 3D camera layer to a composition with an optional lens preset and 3D position. |
| [`ae_add_light`](#ae_add_light) | Mutating | Add a light layer (point, spot, parallel, or ambient) to illuminate 3D layers in a composition. |
| [`ae_set_3d_renderer`](#ae_set_3d_renderer) | Mutating | Configure composition 3D rendering engine ('classic' for Classic 3D, 'advanced' for Advanced 3D with extrusions, 'cinema4d' for C4D engine). |
| [`ae_make_3d`](#ae_make_3d) | Mutating | Toggle 3D layer switch on one or multiple layers in a composition. |
| [`ae_set_extrusion`](#ae_set_extrusion) | Mutating | Set 3D geometric extrusion depth and bevel parameters on text or shape layers (auto-switches comp renderer to Advanced 3D if needed). |
| [`ae_set_material`](#ae_set_material) | Mutating | Set 3D physical material options (shadow casting, light reception, ambient, diffuse, specular, shininess, metal, reflection) on any 3D layer. |
| [`ae_import_3d_model`](#ae_import_3d_model) | Mutating | Import an external 3D model (.glb, .gltf, .obj) into the After Effects project and place it in a 3D composition (After Effects 2024+). |
| [`ae_create_3d_primitive`](#ae_create_3d_primitive) | Mutating | Create a procedural 3D geometric primitive ('box', 'cylinder', 'plane', 'ring') as an extruded shape layer. |
| [`ae_arrange_3d`](#ae_arrange_3d) | Mutating | Arrange multiple 3D layers in space according to geometric patterns ('grid', 'circle', 'spiral', 'depthStack', 'random', 'helix'). |
| [`ae_set_3d_geometry`](#ae_set_3d_geometry) | Mutating | Configure 3D Geometry Options on a 3D layer: curved plane options (ADBE Plane Options Group: curvature, subdivision) on 3D solid/footage/precomp layers, and extrusion/bevel options (ADBE Extrsn Options Group / ADBE Extrsn Opts Group) on 3D shape/text layers. Fails clearly if the comp's current 3D renderer (such as Classic 3D) does not expose geometry options. |
| [`ae_create_parallax_scene`](#ae_create_parallax_scene) | Mutating | Transform layered 2D artwork or PSD cutouts into a 2.5D photo parallax 3D scene: distributes layers across Z-depth with exact camera-frustum scale compensation so initial framing stays identical, and adds an animated parallax camera with optional depth of field. |
| [`ae_camera_rig`](#ae_camera_rig) | Mutating | Build a professional cinematography camera rig in a composition (creates camera if missing, attached to a 3D null controller for orbital and dolly maneuvers). |
| [`ae_camera_move`](#ae_camera_move) | Mutating | Execute an authored 3D camera cinematic move ('orbit', 'orbitHalf', 'dollyIn', 'dollyOut', 'truckLeft', 'truckRight', 'craneUp', 'craneDown', 'pushIn', 'flyThrough', 'spiral', 'parallaxDrift', 'dutchRoll', 'whipTo'). |
| [`ae_camera_look_at`](#ae_camera_look_at) | Mutating | Dynamically bind camera Point of Interest (look-at target) to a 3D layer using an automated expression link. |
| [`ae_set_depth_of_field`](#ae_set_depth_of_field) | Mutating | Configure camera optical depth of field (DoF), aperture, blur level, and optional dynamic focal tracking to a subject layer. |
| [`ae_add_camera_shake`](#ae_add_camera_shake) | Mutating | Add organic handheld camera shake or action tremor using a continuous procedural expression on the camera rig. |
| [`ae_update_camera`](#ae_update_camera) | Mutating | Update full 3D camera options (ADBE Camera Options Group: zoom, depthOfField, focusDistance, aperture, blurLevel, iris and bokeh highlight parameters), layer autoOrient, and optional 3D orientation / pointOfInterest. |
| [`ae_get_camera_options`](#ae_get_camera_options) | Read-Only | Inspect current 3D camera options (ADBE Camera Options Group), autoOrient mode, 3D orientation, pointOfInterest, and transform values without modifying the composition. |
| [`ae_setup_lighting`](#ae_setup_lighting) | Mutating | Deploy a complete 3D lighting rig preset ('threePoint', 'dramatic', 'neon', 'studio', 'sunset', 'moody', 'soft') with configured key, fill, rim lights and shadow parameters. |
| [`ae_set_light`](#ae_set_light) | Mutating | Fine-tune light parameters (intensity, color, cone angle, cone feather, shadows, shadow darkness, shadow diffusion) on any light layer. |
| [`ae_add_environment_light`](#ae_add_environment_light) | Mutating | Add an Image-Based Lighting (IBL) Environment Light to illuminate 3D models and extruded objects with HDR reflections (requires After Effects 24.0+ Advanced 3D; footage lightSource binding requires AE 24.3+). |
| [`ae_setup_hdri_lighting`](#ae_setup_hdri_lighting) | Mutating | One-click Image-Based Lighting (IBL) for After Effects Advanced 3D (AE 24.0+/24.3+): resolves or downloads a CC0 Poly Haven HDRI (or uses a local .hdr/.exr), switches the comp to Advanced 3D GPU ('ADBE Calder'), imports the HDRI map, and binds it to an Environment Light layer. |
| [`ae_create_3d_text`](#ae_create_3d_text) | Mutating | Generate a complete cinematic 3D extruded text scene with typography, bevels, physical materials, lighting rig, camera animation, and shadow-catching floor. |
| [`ae_create_3d_scene`](#ae_create_3d_scene) | Mutating | Generate an authored high-level 3D motion graphics scene ('extrudedLogoReveal', 'floatingCards', 'cubeGrid', 'infiniteTunnel', 'layeredParallax', 'orbitingShowcase', 'helixText'). |
| [`ae_list_3d_presets`](#ae_list_3d_presets) | Read-Only | List all available high-level 3D motion graphics scene presets with their design descriptions. |

### `ae_add_camera`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Layers & Transform

Add a 3D camera layer to a composition with an optional lens preset and 3D position.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | **Yes** | Name of the camera layer | - |
| `preset` | `"35mm" \| "50mm" \| "85mm"` | No | Lens focal length preset | - |
| `cameraType` | `"twoNode" \| "oneNode"` | No | Camera rig mode: 'twoNode' (Point of Interest target) or 'oneNode' (free pan/tilt rotation) | `twoNode` |
| `position` | `array` | No | Initial 3D position [x, y, z] in pixels | - |

### `ae_add_light`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Layers & Transform

Add a light layer (point, spot, parallel, or ambient) to illuminate 3D layers in a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | **Yes** | Name of the light layer | - |
| `type` | `"point" \| "spot" \| "parallel" \| "ambient"` | **Yes** | Type of light | - |
| `color` | `array \| string` | No | Color of emitted light | - |
| `intensity` | `number` | No | Light intensity percentage (default 100) | - |

### `ae_set_3d_renderer`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Configure composition 3D rendering engine ('classic' for Classic 3D, 'advanced' for Advanced 3D with extrusions, 'cinema4d' for C4D engine).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `renderer` | `"classic" \| "advanced" \| "cinema4d"` | **Yes** | Target 3D rendering engine | - |

### `ae_make_3d`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Toggle 3D layer switch on one or multiple layers in a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | List of target layers to toggle 3D | - |
| `enabled` | `boolean` | No | Whether 3D should be enabled or disabled | `true` |

### `ae_set_extrusion`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Set 3D geometric extrusion depth and bevel parameters on text or shape layers (auto-switches comp renderer to Advanced 3D if needed).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target text or shape layer | - |
| `depth` | `number` | **Yes** | Extrusion depth in pixels | - |
| `bevelStyle` | `"none" \| "angular" \| "concave" \| "convex"` | No | Bevel edge profile style | - |
| `bevelDepth` | `number` | No | Bevel edge depth in pixels | - |
| `holeBevelDepth` | `number` | No | Bevel depth for interior holes (e.g. letters 'O', 'A') | - |

### `ae_set_material`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Set 3D physical material options (shadow casting, light reception, ambient, diffuse, specular, shininess, metal, reflection) on any 3D layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target 3D layer | - |
| `castsShadows` | `boolean` | No | Whether layer casts shadows (on/off) | - |
| `acceptsShadows` | `boolean` | No | Whether layer receives shadows from other objects | - |
| `acceptsLights` | `boolean` | No | Whether layer is illuminated by scene lights | - |
| `ambient` | `number` | No | Ambient light reflection percentage (0-100) | - |
| `diffuse` | `number` | No | Diffuse light reflection percentage (0-100) | - |
| `specular` | `number` | No | Specular highlight intensity percentage (0-100) | - |
| `shininess` | `number` | No | Specular shininess/roughness percentage (0-100) | - |
| `metal` | `number` | No | Metallic specular reflection percentage (0-100) | - |
| `reflection` | `number` | No | Surface environment reflection intensity percentage (0-100) | - |

### `ae_import_3d_model`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Import an external 3D model (.glb, .gltf, .obj) into the After Effects project and place it in a 3D composition (After Effects 2024+).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `path` | `string` | **Yes** | Absolute file path to the 3D model file (.glb, .gltf, .obj) | - |
| `compRef` | `object` | No | Optional composition to add the 3D model into | - |
| `position` | `array` | No | 3D position [x, y, z] in pixels | - |
| `scale` | `array` | No | 3D scale [x, y, z] percentage | - |

### `ae_create_3d_primitive`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Create a procedural 3D geometric primitive ('box', 'cylinder', 'plane', 'ring') as an extruded shape layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `type` | `"box" \| "cylinder" \| "plane" \| "ring"` | **Yes** | Primitive geometry type | - |
| `size` | `array` | **Yes** | Dimensions [width, height, depth] in pixels | - |
| `color` | `array \| string` | No | Surface color (hex string or [r, g, b] array) | - |
| `name` | `string` | No | Custom layer name | - |

### `ae_arrange_3d`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Arrange multiple 3D layers in space according to geometric patterns ('grid', 'circle', 'spiral', 'depthStack', 'random', 'helix').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | Ordered list of 3D layers to arrange | - |
| `pattern` | `"grid" \| "circle" \| "spiral" \| "depthStack" \| "random" \| "helix"` | **Yes** | Spatial arrangement pattern | - |
| `spacing` | `number` | No | Distance/spacing between layers in pixels | `200` |
| `radius` | `number` | No | Radius for circular, spiral, or helix patterns | `500` |

### `ae_set_3d_geometry`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Configure 3D Geometry Options on a 3D layer: curved plane options (ADBE Plane Options Group: curvature, subdivision) on 3D solid/footage/precomp layers, and extrusion/bevel options (ADBE Extrsn Options Group / ADBE Extrsn Opts Group) on 3D shape/text layers. Fails clearly if the comp's current 3D renderer (such as Classic 3D) does not expose geometry options.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target 3D layer | - |
| `curvature` | `number` | No | Plane curvature percentage (-100 to 100, ADBE Plane Curvature) | - |
| `subdivision` | `integer` | No | Plane curve segments / subdivision count (1 to 256, ADBE Plane Subdivision) | - |
| `extrusionDepth` | `number` | No | 3D extrusion depth in pixels for text/shape layers (ADBE Extrsn Depth) | - |
| `bevelStyle` | `"none" \| "angular" \| "concave" \| "convex"` | No | Bevel edge profile style for text/shape layers (ADBE Bevel Styles) | - |
| `bevelDepth` | `number` | No | Bevel edge depth in pixels (ADBE Bevel Depth) | - |
| `holeBevelDepth` | `number` | No | Interior hole bevel depth (ADBE Hole Bevel Depth) | - |

### `ae_create_parallax_scene`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Layers & Extrusions

Transform layered 2D artwork or PSD cutouts into a 2.5D photo parallax 3D scene: distributes layers across Z-depth with exact camera-frustum scale compensation so initial framing stays identical, and adds an animated parallax camera with optional depth of field.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | No | Optional ordered layers from foreground (index 0) to background (last). Defaults to all enabled visual layers in stack order. | - |
| `zNear` | `number` | No | Z-depth in pixels for the foreground layer (default -220) | `-220` |
| `zFar` | `number` | No | Z-depth in pixels for the background layer (default 880) | `880` |
| `cameraPreset` | `"35mm" \| "50mm" \| "85mm"` | No | Camera lens focal length preset | `50mm` |
| `cameraName` | `string` | No | Name of the generated 3D camera | `Parallax Camera` |
| `cameraMove` | `"pushIn" \| "pullOut" \| "panRight" \| "panLeft" \| "orbit" \| "craneUp" \| "subtleFloat"` | No | Parallax camera trajectory preset | `pushIn` |
| `moveIntensity` | `number` | No | Camera travel amplitude multiplier (default 1.0) | `1` |
| `enableDof` | `boolean` | No | Enable optical Depth of Field focused on the hero depth plane | `false` |
| `aperture` | `number` | No | Camera aperture in pixels when enableDof=true | `120` |
| `startTime` | `number` | No | Camera animation start time in seconds | `0` |
| `duration` | `number` | No | Camera animation duration in seconds (defaults to remaining comp duration) | - |

### `ae_camera_rig`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Cameras & Motion

Build a professional cinematography camera rig in a composition (creates camera if missing, attached to a 3D null controller for orbital and dolly maneuvers).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `cameraRef` | `object` | No | Optional reference to an existing camera layer | - |
| `type` | `"orbitNull" \| "twoNode"` | No | Rig architecture | `orbitNull` |

### `ae_camera_move`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Cameras & Motion

Execute an authored 3D camera cinematic move ('orbit', 'orbitHalf', 'dollyIn', 'dollyOut', 'truckLeft', 'truckRight', 'craneUp', 'craneDown', 'pushIn', 'flyThrough', 'spiral', 'parallaxDrift', 'dutchRoll', 'whipTo').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `cameraRef` | `object` | No | Reference to a layer (by 1-based index or name) | - |
| `move` | `"orbit" \| "orbitHalf" \| "dollyIn" \| "dollyOut" \| "truckLeft" \| "truckRight" \| "craneUp" \| "craneDown" \| "pushIn" \| "flyThrough" \| "spiral" \| "parallaxDrift" \| "dutchRoll" \| "whipTo"` | **Yes** | Camera motion preset | - |
| `startTime` | `number` | No | Timeline start time in seconds (default 0) | `0` |
| `duration` | `number` | No | Move duration in seconds (default 4) | `4` |
| `amount` | `number` | No | Movement intensity / speed multiplier (default 1.0) | `1` |
| `options` | `object` | No | Additional move options (e.g. targetLayer for 'whipTo') | - |

### `ae_camera_look_at`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Cameras & Motion

Dynamically bind camera Point of Interest (look-at target) to a 3D layer using an automated expression link.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `cameraRef` | `object` | No | Reference to a layer (by 1-based index or name) | - |
| `targetLayer` | `object` | **Yes** | Target layer for camera to track and look at | - |

### `ae_set_depth_of_field`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Cameras & Motion

Configure camera optical depth of field (DoF), aperture, blur level, and optional dynamic focal tracking to a subject layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `cameraRef` | `object` | No | Reference to a layer (by 1-based index or name) | - |
| `enabled` | `boolean` | No | Enable or disable depth of field | `true` |
| `focusLayer` | `any` | No | Optional target layer to automatically track focal plane distance to | - |
| `aperture` | `number` | No | Lens aperture in pixels (higher = shallower depth of field / more blur) | - |
| `blurLevel` | `number` | No | Bokeh blur level percentage (default 100%) | - |

### `ae_add_camera_shake`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Cameras & Motion

Add organic handheld camera shake or action tremor using a continuous procedural expression on the camera rig.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `cameraRef` | `object` | No | Reference to a layer (by 1-based index or name) | - |
| `amount` | `number` | No | Camera shake displacement magnitude in pixels (default 5) | `5` |
| `frequency` | `number` | No | Camera shake oscillations per second in Hz (default 1.5) | `1.5` |

### `ae_update_camera`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Cameras & Motion

Update full 3D camera options (ADBE Camera Options Group: zoom, depthOfField, focusDistance, aperture, blurLevel, iris and bokeh highlight parameters), layer autoOrient, and optional 3D orientation / pointOfInterest.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `cameraRef` | `object` | No | Target camera layer (defaults to first camera in comp) | - |
| `zoom` | `number` | No | Camera zoom distance in pixels (ADBE Camera Zoom) | - |
| `depthOfField` | `boolean` | No | Enable or disable optical Depth of Field (ADBE Camera Depth of Field) | - |
| `focusDistance` | `number` | No | Focal plane distance in pixels (ADBE Camera Focus Distance) | - |
| `aperture` | `number` | No | Lens aperture in pixels (ADBE Camera Aperture) | - |
| `blurLevel` | `number` | No | Depth of field blur level percentage (0-1000, ADBE Camera Blur Level) | - |
| `irisShape` | `integer` | No | Aperture iris blade shape index (1-10, ADBE Iris Shape) | - |
| `irisRotation` | `number` | No | Iris blade rotation angle in degrees (ADBE Iris Rotation) | - |
| `irisRoundness` | `number` | No | Iris blade roundness percentage (0-100, ADBE Iris Roundness) | - |
| `irisAspectRatio` | `number` | No | Iris aspect ratio (ADBE Iris Aspect Ratio) | - |
| `irisDiffractionFringe` | `number` | No | Iris diffraction fringe percentage (0-500, ADBE Iris Diffraction Fringe) | - |
| `highlightGain` | `number` | No | Specular bokeh highlight gain percentage (0-100, ADBE Iris Highlight Gain) | - |
| `highlightThreshold` | `number` | No | Highlight bloom threshold (ADBE Iris Highlight Threshold; range depends on project bpc) | - |
| `highlightSaturation` | `number` | No | Highlight color saturation percentage (0-100, ADBE Iris Hightlight Saturation) | - |
| `autoOrient` | `"NO_AUTO_ORIENT" \| "ALONG_PATH" \| "CAMERA_OR_POINT_OF_INTEREST" \| "CHARACTERS_TOWARD_CAMERA"` | No | Layer auto-orientation mode (AutoOrientType) | - |
| `orientation` | `array` | No | 3D orientation [x, y, z] in degrees (ADBE Orientation) | - |
| `pointOfInterest` | `array` | No | 3D Point of Interest [x, y, z] in pixels (two-node cameras only) | - |

### `ae_get_camera_options`

**Toolset**: `3D` · **Classification**: Read-Only · **Category**: Cameras & Motion

Inspect current 3D camera options (ADBE Camera Options Group), autoOrient mode, 3D orientation, pointOfInterest, and transform values without modifying the composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `cameraRef` | `object` | No | Target camera layer (defaults to first camera in comp) | - |

### `ae_setup_lighting`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Lighting & Shading

Deploy a complete 3D lighting rig preset ('threePoint', 'dramatic', 'neon', 'studio', 'sunset', 'moody', 'soft') with configured key, fill, rim lights and shadow parameters.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `preset` | `"threePoint" \| "dramatic" \| "neon" \| "studio" \| "sunset" \| "moody" \| "soft"` | **Yes** | Lighting aesthetic preset | - |
| `shadows` | `boolean` | No | Whether scene lights should cast physical shadows | `true` |

### `ae_set_light`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Lighting & Shading

Fine-tune light parameters (intensity, color, cone angle, cone feather, shadows, shadow darkness, shadow diffusion) on any light layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target light layer | - |
| `intensity` | `number` | No | Light intensity percentage (default 100%) | - |
| `color` | `array \| string` | No | Light emission color (hex string or [r, g, b] array) | - |
| `coneAngle` | `number` | No | Spotlight cone angle in degrees (0 - 180) | - |
| `coneFeather` | `number` | No | Spotlight cone edge feather percentage (0 - 100) | - |
| `castsShadows` | `boolean` | No | Enable or disable shadow casting | - |
| `shadowDarkness` | `number` | No | Shadow density percentage (0 - 100) | - |
| `shadowDiffusion` | `number` | No | Soft shadow edge penumbra diffusion in pixels | - |

### `ae_add_environment_light`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Lighting & Shading

Add an Image-Based Lighting (IBL) Environment Light to illuminate 3D models and extruded objects with HDR reflections (requires After Effects 24.0+ Advanced 3D; footage lightSource binding requires AE 24.3+).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `name` | `string` | No | Optional custom name for the environment light layer (default 'Environment Light') | - |
| `hdriItemId` | `integer` | No | Backwards-compatible project item ID of an HDRI/EXR footage item to bind as lightSource (AE 24.3+) | - |
| `sourceItemId` | `integer` | No | Project item ID of a footage/comp item to bind to lightLayer.lightSource (AE 24.3+) | - |
| `sourceName` | `string` | No | Project item name (or existing 2D layer name in the comp) to bind to lightLayer.lightSource (AE 24.3+) | - |
| `intensity` | `number` | No | Environment lighting emission intensity percentage | `100` |
| `castsShadows` | `boolean` | No | Optional flag to enable shadow casting on the environment light | - |

### `ae_setup_hdri_lighting`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: Lighting & Shading

One-click Image-Based Lighting (IBL) for After Effects Advanced 3D (AE 24.0+/24.3+): resolves or downloads a CC0 Poly Haven HDRI (or uses a local .hdr/.exr), switches the comp to Advanced 3D GPU ('ADBE Calder'), imports the HDRI map, and binds it to an Environment Light layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `preset` | `string` | No | Studio HDRI alias ('studioSoft', 'studioDramatic', 'darkStudio', 'workshop', 'cityGlass', 'goldenSunset', 'naturalForest') or Poly Haven HDRI ID (e.g. 'studio_small_08') | `studio_small_08` |
| `hdriPath` | `string` | No | Optional local .hdr or .exr file path (overrides preset and skips network fetch) | - |
| `resolution` | `"1k" \| "2k"` | No | Poly Haven HDRI resolution when downloading | `1k` |
| `intensity` | `number` | No | Environment light intensity percentage | `100` |
| `castsShadows` | `boolean` | No | Enable soft HDR shadow casting on the environment light | `true` |
| `name` | `string` | No | Layer name for the created Environment Light | `HDRI Environment Light` |
| `ensureAdvanced3d` | `boolean` | No | Automatically switch the comp 3D renderer to Advanced 3D GPU ('ADBE Calder') | `true` |

### `ae_create_3d_text`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Motion Graphics Scenes

Generate a complete cinematic 3D extruded text scene with typography, bevels, physical materials, lighting rig, camera animation, and shadow-catching floor.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `text` | `string` | **Yes** | Main 3D text title content | - |
| `font` | `string` | No | Optional PostScript font name or family | - |
| `color` | `array \| string` | No | Text front face color (hex string or [r, g, b] array) | - |
| `depth` | `number` | No | Extrusion depth in pixels (default 40) | `40` |
| `bevel` | `boolean` | No | Whether to apply convex edge beveling | `true` |
| `metal` | `boolean` | No | Whether to apply a high-reflectivity metallic material finish | `false` |
| `lighting` | `"threePoint" \| "dramatic" \| "neon" \| "studio" \| "sunset" \| "moody" \| "soft"` | No | Lighting aesthetic rig | `dramatic` |
| `cameraMove` | `"orbit" \| "orbitHalf" \| "dollyIn" \| "pushIn" \| "flyThrough" \| "spiral" \| "parallaxDrift"` | No | Cinematic camera motion preset | `pushIn` |
| `floor` | `boolean` | No | Whether to generate a 3D reflective floor plate receiving shadows | `false` |
| `duration` | `number` | No | Scene duration in seconds (default 6) | `6` |

### `ae_create_3d_scene`

**Toolset**: `3D` · **Classification**: Mutating · **Category**: 3D Motion Graphics Scenes

Generate an authored high-level 3D motion graphics scene ('extrudedLogoReveal', 'floatingCards', 'cubeGrid', 'infiniteTunnel', 'layeredParallax', 'orbitingShowcase', 'helixText').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `preset` | `"extrudedLogoReveal" \| "floatingCards" \| "cubeGrid" \| "infiniteTunnel" \| "layeredParallax" \| "orbitingShowcase" \| "helixText"` | **Yes** | 3D scene design preset | - |
| `text` | `string` | No | Title or typography content for the scene | - |
| `colors` | `object` | No | Color palette overrides | - |
| `duration` | `number` | No | Scene duration in seconds (default 8) | `8` |

### `ae_list_3d_presets`

**Toolset**: `3D` · **Classification**: Read-Only · **Category**: 3D Motion Graphics Scenes

List all available high-level 3D motion graphics scene presets with their design descriptions.

*No parameters required.*

---

## Toolset: `render`

**Render, Export & Templates** — AME/Render Queue rendering, non-blocking headless aerender jobs, frame/GIF export, draft/final quality presets, Essential Graphics, MOGRTs, and CSV batch versioning.

**Default Enabled**: Yes · **Tools**: 23

| Tool | Classification | Description |
|---|---|---|
| [`ae_list_output_templates`](#ae_list_output_templates) | Read-Only | List all available After Effects Render Settings and Output Module templates, along with mapped export presets. |
| [`ae_render`](#ae_render) | Mutating | Render a composition via Adobe Media Encoder (mode='ame', non-blocking) or directly within After Effects (mode='ae', blocking, long timeout). Presets: 'mp4High', 'mp4Web', 'prores422', 'proresProxy', 'prores4444Alpha', 'pngSequence', 'pngAlphaSequence', 'wav'. Default output folder: <Videos>/ae-bridge-renders. |
| [`ae_render_status`](#ae_render_status) | Read-Only | Check status of a rendered or rendering file on disk (existence, file size, growth detection, and last modified timestamp). Useful for monitoring AME renders. |
| [`ae_batch_render`](#ae_batch_render) | Mutating | Queue multiple compositions in batch for rendering with individual preset mappings. |
| [`ae_render_job_start`](#ae_render_job_start) | Mutating | Launch a background headless aerender CLI job without blocking After Effects or the AI session. Tracks frame-by-frame progress in $AE_BRIDGE_HOME/render_jobs.json. |
| [`ae_render_job_status`](#ae_render_job_status) | Read-Only | Query the live status, frame progress, percent completion, elapsed time, and log output of an aerender background job (or a pending panel render approval 'apr_...'). |
| [`ae_render_job_cancel`](#ae_render_job_cancel) | Mutating (Destructive) | Cancel and terminate an active aerender background process. |
| [`ae_render_job_list`](#ae_render_job_list) | Read-Only | List all tracked background aerender jobs with their status, progress, and output paths. |
| [`ae_export_frame`](#ae_export_frame) | Mutating | Export a high-resolution still frame as PNG or JPG to disk and return as MCP image. |
| [`ae_export_gif`](#ae_export_gif) | Mutating | Export a sequence of frames from a composition and compile an animated GIF (or PNG sequence with instructions if animated GIF encoding is unsupported). |
| [`ae_list_render_queue`](#ae_list_render_queue) | Read-Only | Inspect the After Effects Render Queue (rendering state, AME readiness, and all RenderQueueItems with status enums, time spans, templates, and output modules). |
| [`ae_manage_render_queue`](#ae_manage_render_queue) | Mutating (Destructive) | Manage After Effects Render Queue items and render control: toggle queued state (setQueued), apply render/output templates, outputPath, or postRenderAction (applyTemplates), remove specific items (remove, confirm=true), clear all or finished items (clear, confirm=true), stop active rendering (stop, confirm=true), pause/resume rendering (pause), or send queued items to Adobe Media Encoder (queueInAME). |
| [`ae_save_output_template`](#ae_save_output_template) | Mutating | Save an existing RenderQueueItem OutputModule configuration as a reusable After Effects Output Module template via outputModule.saveAsTemplate(templateName). |
| [`ae_export_lottie`](#ae_export_lottie) | Mutating | Export an After Effects composition directly to web/mobile Lottie JSON (v5.9.6) without requiring Bodymovin/third-party plugins—serializing shapes (rect, ellipse, polystar, Bezier paths, fills, strokes, trim paths), text, solids, nulls, parenting, and eased transform keyframes. |
| [`ae_add_to_essential_graphics`](#ae_add_to_essential_graphics) | Mutating | Add a layer property (source text, color, slider, position, scale, opacity) or an AVLayer Media Replacement dropzone (AE 18.0+, by omitting path or setting mediaReplacement: true) into the composition's Essential Graphics panel, and optionally set comp.motionGraphicsTemplateName (AE 15.0+). |
| [`ae_list_essential_properties`](#ae_list_essential_properties) | Read-Only | Inspect Essential Properties (ADBE Layer Overrides) on a precomp AVLayer, returning structured index, name, matchName, value, valueType, isModified, canSetAlternateSource, and AE 22.0+ sourceLayerName/sourcePropertyName. |
| [`ae_set_essential_property`](#ae_set_essential_property) | Mutating | Override an Essential Property inside a precomp AVLayer's ADBE Layer Overrides by index or name: set a value, expression, expressionEnabled flag, or alternate footage/comp media source (AE 22.0+ setAlternateSource). |
| [`ae_export_mogrt`](#ae_export_mogrt) | Mutating | Export a composition packaged with Essential Graphics controls as a Motion Graphics Template (.mogrt) for Premiere Pro. |
| [`ae_replace_text_batch`](#ae_replace_text_batch) | Mutating | Perform atomic batch text replacement across multiple text layers within a composition in a single operation. |
| [`ae_generate_versions`](#ae_generate_versions) | Mutating | Data-driven versioning: duplicate a master composition per row, apply text and color overrides, organize into a 'Versions' folder, and optionally queue all versions for rendering. |
| [`ae_render_mogrt`](#ae_render_mogrt) | Mutating | Package and export a composition containing Essential Graphics controls into a Motion Graphics Template (.mogrt) file for Premiere Pro (backwards-compatible alias of ae_export_mogrt). |
| [`ae_batch_csv_replace`](#ae_batch_csv_replace) | Mutating | Data-driven video generation: parse a CSV table (string or file path), duplicate a master composition per row with text and color overrides, and optionally queue all variants for rendering. |
| [`ae_set_quality_mode`](#ae_set_quality_mode) | Mutating | Switch After Effects render quality mode between 'draft' (8bpc, 1/2 resolution factor, motion blur disabled for fast responsive scrubbing) and 'final' (32bpc or 16bpc deep color, linear blending enabled, motion blur enabled for comp + animated layers, 180 shutter angle, -90 shutter phase, 16 samples per frame, full resolution, Advanced 3D renderer). |

### `ae_list_output_templates`

**Toolset**: `render` · **Classification**: Read-Only · **Category**: Rendering & Export

List all available After Effects Render Settings and Output Module templates, along with mapped export presets.

*No parameters required.*

### `ae_render`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Render a composition via Adobe Media Encoder (mode='ame', non-blocking) or directly within After Effects (mode='ae', blocking, long timeout). Presets: 'mp4High', 'mp4Web', 'prores422', 'proresProxy', 'prores4444Alpha', 'pngSequence', 'pngAlphaSequence', 'wav'. Default output folder: <Videos>/ae-bridge-renders.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `preset` | `"mp4High" \| "mp4Web" \| "prores422" \| "proresProxy" \| "prores4444Alpha" \| "pngSequence" \| "pngAlphaSequence" \| "wav"` | **Yes** | Render preset mapping | - |
| `outputPath` | `string` | No | Explicit target file path. If omitted, generates inside <Videos>/ae-bridge-renders | - |
| `fileName` | `string` | No | Optional custom file name without directory | - |
| `workAreaOnly` | `boolean` | No | Whether to render only the composition work area (default true) | `true` |
| `mode` | `"ae" \| "ame" \| "aerender"` | No | Render engine: 'aerender' (default, non-blocking headless CLI background job), 'ame' (queues in Adobe Media Encoder), or 'ae' (automatically redirected to non-blocking 'aerender' in v2.2 so AE never blocks) | `aerender` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_render_status`

**Toolset**: `render` · **Classification**: Read-Only · **Category**: Rendering & Export

Check status of a rendered or rendering file on disk (existence, file size, growth detection, and last modified timestamp). Useful for monitoring AME renders.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `outputPath` | `string` | **Yes** | File path of the rendered output to inspect | - |

### `ae_batch_render`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Queue multiple compositions in batch for rendering with individual preset mappings.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `items` | `array` | **Yes** | List of render queue items | - |
| `mode` | `"aerender" \| "ame" \| "ae"` | No | Render engine ('aerender' default non-blocking background jobs, 'ame' queues in Adobe Media Encoder; 'ae' redirects to 'aerender' in v2.2) | `aerender` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_render_job_start`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Launch a background headless aerender CLI job without blocking After Effects or the AI session. Tracks frame-by-frame progress in $AE_BRIDGE_HOME/render_jobs.json.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `compName` | `string` | No | Composition name to render | - |
| `projectPath` | `string` | No | Path to .aep project file. If omitted, uses current AE project if saved | - |
| `outputPath` | `string` | No | Output destination file path | - |
| `preset` | `"mp4High" \| "mp4Web" \| "prores422" \| "proresProxy" \| "prores4444Alpha" \| "pngSequence" \| "pngAlphaSequence" \| "wav"` | No | Render preset mapping | - |
| `outputTemplate` | `string` | No | AE Output Module template name (e.g. 'AE Bridge H264 High') | - |
| `renderSettingsTemplate` | `string` | No | AE Render Settings template name (e.g. 'Best Settings') | - |
| `startFrame` | `integer` | No | Starting frame number | - |
| `endFrame` | `integer` | No | Ending frame number | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_render_job_status`

**Toolset**: `render` · **Classification**: Read-Only · **Category**: Rendering & Export

Query the live status, frame progress, percent completion, elapsed time, and log output of an aerender background job (or a pending panel render approval 'apr_...').

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `jobId` | `string` | **Yes** | ID of the render job (or panel approval ID 'apr_...') to query | - |

### `ae_render_job_cancel`

**Toolset**: `render` · **Classification**: Mutating (Destructive) · **Category**: Rendering & Export

Cancel and terminate an active aerender background process.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `jobId` | `string` | **Yes** | ID of the render job to cancel | - |

### `ae_render_job_list`

**Toolset**: `render` · **Classification**: Read-Only · **Category**: Rendering & Export

List all tracked background aerender jobs with their status, progress, and output paths.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `limit` | `integer` | No | Maximum number of jobs to return (default 20) | `20` |
| `status` | `"queued" \| "running" \| "completed" \| "failed" \| "cancelled"` | No | Filter by job status | - |

### `ae_export_frame`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Export a high-resolution still frame as PNG or JPG to disk and return as MCP image.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | No | Time in seconds to export. Defaults to current comp playhead | - |
| `format` | `"png" \| "jpg"` | No | Image output format: 'png' or 'jpg' | `png` |
| `outputPath` | `string` | No | Destination file path. If omitted, saved in <Videos>/ae-bridge-renders | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_export_gif`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Export a sequence of frames from a composition and compile an animated GIF (or PNG sequence with instructions if animated GIF encoding is unsupported).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `fps` | `integer` | No | Frames per second for GIF (default 15) | `15` |
| `width` | `integer` | No | Width in pixels for GIF (default 720) | `720` |
| `outputPath` | `string` | No | Destination .gif path. Default <Videos>/ae-bridge-renders/<comp>.gif | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_list_render_queue`

**Toolset**: `render` · **Classification**: Read-Only · **Category**: Rendering & Export

Inspect the After Effects Render Queue (rendering state, AME readiness, and all RenderQueueItems with status enums, time spans, templates, and output modules).

*No parameters required.*

### `ae_manage_render_queue`

**Toolset**: `render` · **Classification**: Mutating (Destructive) · **Category**: Rendering & Export

Manage After Effects Render Queue items and render control: toggle queued state (setQueued), apply render/output templates, outputPath, or postRenderAction (applyTemplates), remove specific items (remove, confirm=true), clear all or finished items (clear, confirm=true), stop active rendering (stop, confirm=true), pause/resume rendering (pause), or send queued items to Adobe Media Encoder (queueInAME).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `action` | `"setQueued" \| "applyTemplates" \| "remove" \| "clear" \| "cleanupOrphans" \| "stop" \| "pause" \| "queueInAME"` | **Yes** | Render Queue management action to perform | - |
| `itemIndex` | `integer` | No | 1-based RenderQueueItem index (for setQueued, applyTemplates, or single-item remove) | - |
| `itemIndices` | `array` | No | 1-based RenderQueueItem indices (for remove or multi-item setQueued; removed in descending order) | - |
| `outputModuleIndex` | `integer` | No | 1-based OutputModule index for applyTemplates (default 1) | `1` |
| `queued` | `boolean` | No | Target queued/render flag (true/false) for action='setQueued' | - |
| `renderSettingsTemplate` | `string` | No | Render Settings template name to apply for action='applyTemplates' | - |
| `outputModuleTemplate` | `string` | No | Output Module template name to apply for action='applyTemplates' | - |
| `outputPath` | `string` | No | Output file path for the OutputModule in action='applyTemplates' (validated against AE_BRIDGE_ALLOWED_DIRS) | - |
| `postRenderAction` | `"NONE" \| "IMPORT" \| "IMPORT_AND_REPLACE_USAGE" \| "SET_PROXY"` | No | Post-render action to configure on the OutputModule in action='applyTemplates' | - |
| `doneOnly` | `boolean` | No | For action='clear', when true removes only DONE, USER_STOPPED, and ERR_STOPPED items (default false removes all) | `false` |
| `paused` | `boolean` | No | For action='pause', true to pause rendering or false to resume (default true) | `true` |
| `renderImmediately` | `boolean` | No | For action='queueInAME', whether Adobe Media Encoder starts rendering immediately (default false) | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) for destructive actions: 'remove', 'clear', and 'stop' | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_save_output_template`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Save an existing RenderQueueItem OutputModule configuration as a reusable After Effects Output Module template via outputModule.saveAsTemplate(templateName).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemIndex` | `integer` | **Yes** | 1-based index of the RenderQueueItem in the Render Queue | - |
| `outputModuleIndex` | `integer` | No | 1-based index of the OutputModule on the RenderQueueItem (default 1) | `1` |
| `templateName` | `string` | **Yes** | Name for the saved reusable Output Module template | - |

### `ae_export_lottie`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Export an After Effects composition directly to web/mobile Lottie JSON (v5.9.6) without requiring Bodymovin/third-party plugins—serializing shapes (rect, ellipse, polystar, Bezier paths, fills, strokes, trim paths), text, solids, nulls, parenting, and eased transform keyframes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `outputPath` | `string` | No | Destination .json file path (defaults to <renderDir>/<compName>.lottie.json) | - |
| `pretty` | `boolean` | No | Pretty-print JSON output (default false for compact web bundles) | `false` |
| `includeHiddenLayers` | `boolean` | No | Include disabled/hidden layers in the exported Lottie JSON | `false` |

### `ae_add_to_essential_graphics`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Add a layer property (source text, color, slider, position, scale, opacity) or an AVLayer Media Replacement dropzone (AE 18.0+, by omitting path or setting mediaReplacement: true) into the composition's Essential Graphics panel, and optionally set comp.motionGraphicsTemplateName (AE 15.0+).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer containing the property, or AVLayer to expose as a Media Replacement dropzone | - |
| `path` | `string \| array` | No | Path to animatable property (e.g. ['Text', 'Source Text'] or 'opacity'). Omit (or set mediaReplacement: true) to add the AVLayer as an Essential Graphics Media Replacement dropzone (AE 18.0+). | - |
| `mediaReplacement` | `boolean` | No | When true (or when path is omitted), adds the target AVLayer as an Essential Graphics Media Replacement dropzone (AE 18.0+). | - |
| `label` | `string` | No | Display label in Essential Graphics panel (defaults to property name or layer name for media replacement) | - |
| `templateName` | `string` | No | Optional template name to assign to comp.motionGraphicsTemplateName (AE 15.0+). | - |

### `ae_list_essential_properties`

**Toolset**: `render` · **Classification**: Read-Only · **Category**: Essential Graphics & Templates

Inspect Essential Properties (ADBE Layer Overrides) on a precomp AVLayer, returning structured index, name, matchName, value, valueType, isModified, canSetAlternateSource, and AE 22.0+ sourceLayerName/sourcePropertyName.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target precomp AVLayer whose Essential Properties should be listed | - |

### `ae_set_essential_property`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Override an Essential Property inside a precomp AVLayer's ADBE Layer Overrides by index or name: set a value, expression, expressionEnabled flag, or alternate footage/comp media source (AE 22.0+ setAlternateSource).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target precomp AVLayer containing Essential Properties | - |
| `propertyIndex` | `integer` | No | 1-based index of the Essential Property inside ADBE Layer Overrides (provide propertyIndex or propertyName) | - |
| `propertyName` | `string` | No | Display name or matchName of the Essential Property inside ADBE Layer Overrides (provide propertyIndex or propertyName) | - |
| `value` | `number \| string \| boolean \| array` | No | Static override value to set on the Essential Property (numbers, arrays, hex/RGB colors, booleans, or text strings) | - |
| `expression` | `string` | No | Expression string to assign to the Essential Property (pass empty string '' to clear) | - |
| `expressionEnabled` | `boolean` | No | Optional flag to enable or disable the expression on the Essential Property | - |
| `alternateSource` | `object` | No | Project FootageItem or CompItem reference to assign via setAlternateSource (AE 22.0+) | - |

### `ae_export_mogrt`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Export a composition packaged with Essential Graphics controls as a Motion Graphics Template (.mogrt) for Premiere Pro.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `outputPath` | `string` | No | Target .mogrt file path. Defaults to <Videos>/ae-bridge-renders/<compName>.mogrt | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_replace_text_batch`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Perform atomic batch text replacement across multiple text layers within a composition in a single operation.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `replacements` | `array` | **Yes** | List of text layer replacements | - |

### `ae_generate_versions`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Data-driven versioning: duplicate a master composition per row, apply text and color overrides, organize into a 'Versions' folder, and optionally queue all versions for rendering.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `rows` | `array` | **Yes** | Data rows to generate versions for | - |
| `render` | `object` | No | Optional rendering configuration to queue all versions | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_render_mogrt`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Package and export a composition containing Essential Graphics controls into a Motion Graphics Template (.mogrt) file for Premiere Pro (backwards-compatible alias of ae_export_mogrt).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `outputPath` | `string` | No | Destination .mogrt file path. Defaults to <Videos>/ae-bridge-renders/<compName>.mogrt | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_batch_csv_replace`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Data-driven video generation: parse a CSV table (string or file path), duplicate a master composition per row with text and color overrides, and optionally queue all variants for rendering.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `csvData` | `string` | **Yes** | Raw CSV content or local .csv file path containing data columns | - |
| `suffixColumn` | `string` | No | Column name to use for comp name suffixing (default 'id') | `id` |
| `render` | `object` | No | Optional rendering configuration to queue all versions | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_set_quality_mode`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Render Quality & Standards

Switch After Effects render quality mode between 'draft' (8bpc, 1/2 resolution factor, motion blur disabled for fast responsive scrubbing) and 'final' (32bpc or 16bpc deep color, linear blending enabled, motion blur enabled for comp + animated layers, 180 shutter angle, -90 shutter phase, 16 samples per frame, full resolution, Advanced 3D renderer).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `mode` | `"draft" \| "final"` | **Yes** | Quality tier mode: 'draft' for fast editing previews, 'final' for master broadcast fidelity | - |

---

## Toolset: `audio`

**Audio & Markers** — Audio gain, fades, dialogue ducking, audio-to-keyframes, composition/layer markers, beat detection, and audio-reactive visualizers.

**Default Enabled**: No (opt-in via `AE_BRIDGE_TOOLSETS`) · **Tools**: 15

| Tool | Classification | Description |
|---|---|---|
| [`ae_set_audio_level`](#ae_set_audio_level) | Mutating | Set a layer's audio gain/volume level in decibels (scalar dB or stereo [leftDb, rightDb]) and/or toggle layer.audioEnabled. Returns structured audio state { hasAudio, audioEnabled, audioActive, levelDb }. |
| [`ae_get_audio_levels`](#ae_get_audio_levels) | Read-Only | Read-only inspection of a layer's audio state (hasAudio, audioEnabled, audioActive), current stereo ADBE Audio Levels [leftDb, rightDb], and any audio level keyframes. Does not read raw PCM waveforms (not exposed by ExtendScript). |
| [`ae_fade_audio`](#ae_fade_audio) | Mutating | Apply smooth audio fade-in and/or fade-out ramps to a layer using -48 dB threshold keyframes. |
| [`ae_duck_audio`](#ae_duck_audio) | Mutating | Automatically duck background music volume while a dialogue, narration, or voiceover layer is actively speaking. |
| [`ae_audio_to_keyframes`](#ae_audio_to_keyframes) | Mutating | Convert audio amplitude waveform into animated keyframe slider values (Both Channels, Left, Right) for audio-reactive motion graphics. |
| [`ae_add_markers`](#ae_add_markers) | Mutating | Add timeline or beat markers to a composition or specific layer with comments, durations, chapter/URL/cuePoint metadata, and custom key-value MarkerValue parameters. |
| [`ae_list_markers`](#ae_list_markers) | Read-Only | Read-only listing of all markers on a composition (default) or specific layer, returning index, time, duration, comment, chapter, url, frameTarget, cuePointName, and MarkerValue parameters. |
| [`ae_remove_markers`](#ae_remove_markers) | Mutating (Destructive) | Destructively remove markers from a composition or specific layer by 1-based indices, inclusive time range (startTime/endTime), or all=true. Requires confirm=true. |
| [`ae_cut_to_markers`](#ae_cut_to_markers) | Mutating | Automatically snap and sequence an array of video clips to composition markers (rhythm/beat synchronization). |
| [`ae_analyze_audio_pcm`](#ae_analyze_audio_pcm) | Mutating | Locale-independent native PCM/FFT audio analysis (WAV natively, or MP3/M4A/AAC/MP4 via FFmpeg). Extracts exact BPM, beat timestamps, major drop instants, and sub-bass/mid/high frequency band curves without relying on After Effects UI menu strings. Optionally writes beat markers into a composition. |
| [`ae_generate_sfx`](#ae_generate_sfx) | Mutating | Synthesize a broadcast-quality 48kHz stereo 16-bit WAV cinema sound effect ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer') directly to disk with zero external dependencies. |
| [`ae_spot_sfx`](#ae_spot_sfx) | Mutating | Automatically generate and spot synchronized procedural cinema sound effects ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer') onto an After Effects composition timeline—either from explicit cues or automatically detected from animated layer landings/entrances. |
| [`ae_add_audio_effect`](#ae_add_audio_effect) | Mutating | Apply a native After Effects audio effect (Parametric EQ, Reverb, High-Low Pass, Delay, Bass & Treble, Flange & Chorus, Stereo Mixer, Tone) with optional broadcast sound-design presets. |
| [`ae_add_audio_visualizer`](#ae_add_audio_visualizer) | Mutating | Generate an animated reactive audio visualizer ('spectrum', 'waveform', or 'circularSpectrum') synchronized to an audio or video track. |
| [`ae_detect_beats`](#ae_detect_beats) | Mutating | Perform volume peak detection and rhythmic beat analysis on an audio track. Estimates BPM, extracts beat timestamps using adaptive standard-deviation thresholding, and optionally creates After Effects comp markers on every detected beat. |

### `ae_set_audio_level`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Set a layer's audio gain/volume level in decibels (scalar dB or stereo [leftDb, rightDb]) and/or toggle layer.audioEnabled. Returns structured audio state { hasAudio, audioEnabled, audioActive, levelDb }.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target audio or video layer | - |
| `levelDb` | `number \| array` | No | Audio level in dB: scalar number for both channels or stereo [leftDb, rightDb] tuple | - |
| `db` | `number \| array` | No | Backwards-compatible alias for levelDb (scalar dB or stereo [leftDb, rightDb]) | - |
| `enabled` | `boolean` | No | Optional toggle for layer.audioEnabled (true = unmuted, false = muted) | - |

### `ae_get_audio_levels`

**Toolset**: `audio` · **Classification**: Read-Only · **Category**: Audio Management

Read-only inspection of a layer's audio state (hasAudio, audioEnabled, audioActive), current stereo ADBE Audio Levels [leftDb, rightDb], and any audio level keyframes. Does not read raw PCM waveforms (not exposed by ExtendScript).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to inspect | - |
| `time` | `number` | No | Optional composition time in seconds at which to evaluate ADBE Audio Levels | - |

### `ae_fade_audio`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Apply smooth audio fade-in and/or fade-out ramps to a layer using -48 dB threshold keyframes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target audio or video layer | - |
| `fadeIn` | `number` | No | Fade-in duration in seconds from layer in-point | - |
| `fadeOut` | `number` | No | Fade-out duration in seconds leading to layer out-point | - |

### `ae_duck_audio`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Automatically duck background music volume while a dialogue, narration, or voiceover layer is actively speaking.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `musicLayer` | `object` | **Yes** | Background music layer to be ducked | - |
| `voiceLayer` | `object` | **Yes** | Dialogue or voiceover reference layer controlling the duck timing | - |
| `duckDb` | `number` | No | Ducked attenuation level in dB (default -12 dB) | `-12` |

### `ae_audio_to_keyframes`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Convert audio amplitude waveform into animated keyframe slider values (Both Channels, Left, Right) for audio-reactive motion graphics.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Source audio layer to analyze | - |

### `ae_add_markers`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Add timeline or beat markers to a composition or specific layer with comments, durations, chapter/URL/cuePoint metadata, and custom key-value MarkerValue parameters.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Target layer (if omitted, markers are added to the composition timeline) | - |
| `markers` | `array` | **Yes** | List of markers to create | - |

### `ae_list_markers`

**Toolset**: `audio` · **Classification**: Read-Only · **Category**: Audio Management

Read-only listing of all markers on a composition (default) or specific layer, returning index, time, duration, comment, chapter, url, frameTarget, cuePointName, and MarkerValue parameters.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Target layer (if omitted, reads composition markers) | - |

### `ae_remove_markers`

**Toolset**: `audio` · **Classification**: Mutating (Destructive) · **Category**: Audio Management

Destructively remove markers from a composition or specific layer by 1-based indices, inclusive time range (startTime/endTime), or all=true. Requires confirm=true.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Target layer (if omitted, removes composition markers) | - |
| `indices` | `array` | No | 1-based marker keyframe indices to remove (deleted in descending order) | - |
| `startTime` | `number` | No | Inclusive start of time range in seconds for range-based removal | - |
| `endTime` | `number` | No | Inclusive end of time range in seconds for range-based removal | - |
| `all` | `boolean` | No | Set true to remove all markers from the target | - |
| `confirm` | `boolean` | No | Required destructive confirmation flag: must be true to proceed | - |

### `ae_cut_to_markers`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Automatically snap and sequence an array of video clips to composition markers (rhythm/beat synchronization).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | Ordered array of video clip layers to snap to comp beat markers | - |

### `ae_analyze_audio_pcm`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Locale-independent native PCM/FFT audio analysis (WAV natively, or MP3/M4A/AAC/MP4 via FFmpeg). Extracts exact BPM, beat timestamps, major drop instants, and sub-bass/mid/high frequency band curves without relying on After Effects UI menu strings. Optionally writes beat markers into a composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `filePath` | `string` | **Yes** | Absolute path to the audio or video file to analyze (.wav natively, or .mp3/.m4a/.mp4 via FFmpeg) | - |
| `sensitivity` | `number` | No | Onset detection sensitivity 0.05-1.0 (default 0.5) | `0.5` |
| `minGapSec` | `number` | No | Minimum spacing between detected beats in seconds (default 0.22) | `0.22` |
| `maxCurvePoints` | `integer` | No | Maximum frequency-band curve samples to return (default 120) | `120` |
| `applyMarkers` | `boolean` | No | When true, automatically adds detected beat markers to compRef via ae_add_markers | `false` |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_generate_sfx`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Synthesize a broadcast-quality 48kHz stereo 16-bit WAV cinema sound effect ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer') directly to disk with zero external dependencies.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `type` | `"subDrop" \| "whoosh" \| "riser" \| "hit" \| "click" \| "shimmer"` | **Yes** | Procedural SFX archetype ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer') | - |
| `duration` | `number` | No | Optional duration in seconds | - |
| `outputDir` | `string` | No | Optional output directory (defaults to $AE_BRIDGE_HOME/sfx) | - |
| `fileName` | `string` | No | Optional output filename (.wav) | - |
| `seed` | `integer` | No | Optional deterministic PRNG seed | - |

### `ae_spot_sfx`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Automatically generate and spot synchronized procedural cinema sound effects ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer') onto an After Effects composition timeline—either from explicit cues or automatically detected from animated layer landings/entrances.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `autoDetect` | `boolean` | No | When true and cues are omitted, scans animated layers in the comp to auto-detect impact/entrance timestamps | `true` |
| `cues` | `array` | No | Explicit SFX cue list. If omitted and autoDetect=true, cues are discovered from comp animations. | - |
| `defaultLevelDb` | `number` | No | Default audio gain in dB for auto-detected cues (default -6 dB) | `-6` |
| `maxAutoCues` | `integer` | No | Maximum number of auto-detected cues to spot (default 16) | `16` |
| `outputDir` | `string` | No | Optional directory for generated WAV files (defaults to $AE_BRIDGE_HOME/sfx) | - |

### `ae_add_audio_effect`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Apply a native After Effects audio effect (Parametric EQ, Reverb, High-Low Pass, Delay, Bass & Treble, Flange & Chorus, Stereo Mixer, Tone) with optional broadcast sound-design presets.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target audio or AV layer | - |
| `effect` | `"parametricEq" \| "reverb" \| "highLowPass" \| "delay" \| "bassTreble" \| "flangeChorus" \| "stereoMixer" \| "tone"` | No | Native AE audio effect type (automatically inferred if preset is provided) | - |
| `preset` | `"none" \| "voiceBroadcast" \| "cinematicRoom" \| "underwaterMuffle" \| "telephoneRadio" \| "subBoost" \| "wideEcho"` | No | Curated audio effect preset | `none` |
| `name` | `string` | No | Optional display name for the audio effect | - |
| `properties` | `object` | No | Optional direct parameter overrides (e.g. { 'Wet Out': 25, 'Cutoff Frequency': 500 }) | - |

### `ae_add_audio_visualizer`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Distortion & Glitch

Generate an animated reactive audio visualizer ('spectrum', 'waveform', or 'circularSpectrum') synchronized to an audio or video track.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `audioLayer` | `object` | **Yes** | Audio or footage layer containing audio to drive the visualizer | - |
| `type` | `"spectrum" \| "waveform" \| "circularSpectrum"` | No | Visualizer geometry aesthetic | `spectrum` |
| `color` | `array \| string` | No | Primary wave/frequency band color (hex string or [r, g, b] array) | - |
| `position` | `array` | No | Center origin position [x, y] in pixels (default comp center) | - |

### `ae_detect_beats`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Asset & Beat Analysis

Perform volume peak detection and rhythmic beat analysis on an audio track. Estimates BPM, extracts beat timestamps using adaptive standard-deviation thresholding, and optionally creates After Effects comp markers on every detected beat.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemId` | `integer` | No | Optional project item ID of audio footage asset | - |
| `compRef` | `object` | No | Composition reference containing the audio layer | - |
| `layerRef` | `object` | No | Audio layer reference within the composition | - |
| `sensitivity` | `number` | No | Beat detection sensitivity (0.0 to 1.0, default 0.5) | `0.5` |
| `minGap` | `number` | No | Minimum time gap in seconds between consecutive beats (default 0.25) | `0.25` |
| `addMarkers` | `boolean` | No | Whether to automatically add After Effects comp markers at each detected beat (default true) | `true` |

---

## Toolset: `qa`

**QA, Preview & Vision** — Automated QA diagnostics, bounding boxes, timeline summaries, preview frames/contact sheets, computer vision optical metrics, and reference palette matching.

**Default Enabled**: Yes · **Tools**: 18

| Tool | Classification | Description |
|---|---|---|
| [`ae_preview_frame`](#ae_preview_frame) | Read-Only | Capture and inspect a rendered frame from After Effects at a specific time (or current playhead). Returns visual image content along with composition dimensions. |
| [`ae_contact_sheet`](#ae_contact_sheet) | Read-Only | Render multiple frames evenly across the composition (or work area) and combine them into a single contact sheet grid image with time stamps for visual QA. |
| [`ae_preview_layer_isolated`](#ae_preview_layer_isolated) | Read-Only | Temporarily solo a single layer, render a preview frame, and cleanly restore all layer solo switches. Useful for inspecting titles, masks, shapes or particle elements in isolation. |
| [`ae_set_preview_time`](#ae_set_preview_time) | Mutating | Move the After Effects composition timeline playhead (current time) to a specific time in seconds. |
| [`ae_get_layer_bounds`](#ae_get_layer_bounds) | Read-Only | Calculate composition-space 2D bounding boxes (left, top, right, bottom, width, height) and opacity for all visible/active layers at a specific time (or current playhead). 3D layers are flagged with approximate bounding box. |
| [`ae_qa_check`](#ae_qa_check) | Read-Only | Run an automated quality assurance inspection across a composition: checks action-safe (90% / 5% inset) and title-safe (80% / 10% inset) margins, off-screen or clipped typography, overlapping text layers, broken expressions, missing footage assets, AE 24.0+ missing/substituted fonts, comp delivery specs (pixelAspect, resolutionFactor, optional expectedFps/expectedResolution), disabled effects, wasted 0-opacity layers, out-of-bounds keyframes, rapid flicker (<4 frames), tiny text (<24px at 1080p), low contrast (<3:1), and static openings. Returns a structured report with severity, category, and actionable suggested fixes. |
| [`ae_timeline_summary`](#ae_timeline_summary) | Read-Only | Generate a structured, human-readable timeline summary of the composition: layers in stacking order with their in/out times, layer types, 3D status, keyframed properties and ranges, active effects, and expressions. Provides a quick mental model of the entire composition. |
| [`ae_lint_expressions`](#ae_lint_expressions) | Read-Only | Recursively walk all layer properties across a single composition or the entire project (read-only, no undo group or mutation) to audit expressions and report expression errors, enabled/disabled counts, property paths, matchNames, and expression snippets. |
| [`ae_compare_frames`](#ae_compare_frames) | Read-Only | Compare two rendered frames pixel-by-pixel using sharp optical diff metrics (meanAbsDiff, rmse, psnr, changedPixelPercent, brightnessDelta, contrastDelta, dimensionMismatch). Compare two timestamps (timeA/timeB) of a comp, two comps (compRefA/compRefB), or two local image files (imagePathA/imagePathB validated against AE_BRIDGE_ALLOWED_DIRS). Optionally returns a diff heatmap or side-by-side image. |
| [`ae_audit_comp`](#ae_audit_comp) | Read-Only | Read-only composition linter that renders ZERO frames. Detects silent misconfigurations: non-Full resolutionFactor, Draft 3D, unlinked layer-input effects (Camera Lens Blur, Displacement Map, Set Matte, Compound Blur), alpha-keyed Glow on opaque footage, broken track mattes, disabled/zero-opacity/trimmed layers, missing footage, and expression errors with suggested one-call fixes. |
| [`ae_preview_clip`](#ae_preview_clip) | Read-Only | Sample a specific footage item or video asset across its full duration, producing a multi-frame contact sheet grid labeled with timestamps. |
| [`ae_analyze_reference`](#ae_analyze_reference) | Read-Only | Analyze a reference image: extracts dominant 6-color palette via k-means clustering, computes average luminance, contrast, saturation, and warm/cool bias, recommends the closest matching built-in style, and generates a ready-to-use custom style JSON. |
| [`ae_compare_to_reference`](#ae_compare_to_reference) | Read-Only | Create a side-by-side composite comparison between a reference image and the current composition render at a given timestamp. Returns visual comparison file for agent review. |
| [`ae_create_style_from_reference`](#ae_create_style_from_reference) | Mutating | Analyze a reference image and author a new persistent style JSON in the /styles directory conforming to the style schema. |
| [`ae_measure_frame`](#ae_measure_frame) | Read-Only | Perform optical computer vision analysis on a rendered composition frame: mean brightness, RMS contrast, perceptual blur detection, clipping percentages, and dominant colors. |
| [`ae_measure_comp`](#ae_measure_comp) | Read-Only | Evaluate temporal optical stability and dynamic range across multiple sample times of a composition, flagging flicker, clipped frames, and contrast drops. |
| [`ae_preview_motion`](#ae_preview_motion) | Read-Only | Capture a motion burst across a composition time span, analyze frame-to-frame optical motion deltas (detecting frozen holds, pacing smoothness, and abrupt flicker/pops), render a horizontal motion filmstrip (returned inline as an image), and optionally encode a lightweight MP4 preview clip when FFmpeg is installed. |
| [`ae_auto_expose_3d`](#ae_auto_expose_3d) | Mutating | Closed-loop automated 3D scene exposure calibrator. Captures a frame, measures perceptual luminance and highlight clipping, inspects active 3D lights, and scales scene light intensities toward a target aesthetic profile ('darkCinematic', 'balanced', 'brightStudio'). Supports dryRun preview. |

### `ae_preview_frame`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Vision & Preview

Capture and inspect a rendered frame from After Effects at a specific time (or current playhead). Returns visual image content along with composition dimensions.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | No | Time in seconds to preview. If omitted, uses current comp playhead time | - |
| `maxWidth` | `integer` | No | Maximum image width in pixels for the preview (default 960) | `960` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_contact_sheet`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Vision & Preview

Render multiple frames evenly across the composition (or work area) and combine them into a single contact sheet grid image with time stamps for visual QA.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `count` | `integer` | No | Number of frames to sample evenly across duration (default 6, overridden by times) | `6` |
| `times` | `array` | No | Explicit array of sample times in seconds to capture | - |
| `columns` | `integer` | No | Number of columns in contact sheet grid (default 3) | `3` |
| `maxWidth` | `integer` | No | Maximum width of contact sheet grid in pixels (default 1600) | `1600` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_preview_layer_isolated`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Vision & Preview

Temporarily solo a single layer, render a preview frame, and cleanly restore all layer solo switches. Useful for inspecting titles, masks, shapes or particle elements in isolation.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to isolate and preview | - |
| `time` | `number` | No | Time in seconds to preview. If omitted, uses current comp playhead time | - |
| `maxWidth` | `integer` | No | Maximum image width in pixels (default 960) | `960` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_set_preview_time`

**Toolset**: `qa` · **Classification**: Mutating · **Category**: Vision & Preview

Move the After Effects composition timeline playhead (current time) to a specific time in seconds.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | **Yes** | Target playhead time in seconds | - |

### `ae_get_layer_bounds`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Quality Assurance (QA)

Calculate composition-space 2D bounding boxes (left, top, right, bottom, width, height) and opacity for all visible/active layers at a specific time (or current playhead). 3D layers are flagged with approximate bounding box.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | No | Time in seconds to evaluate layer boundaries. If omitted, uses current comp playhead time | - |

### `ae_qa_check`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Quality Assurance (QA)

Run an automated quality assurance inspection across a composition: checks action-safe (90% / 5% inset) and title-safe (80% / 10% inset) margins, off-screen or clipped typography, overlapping text layers, broken expressions, missing footage assets, AE 24.0+ missing/substituted fonts, comp delivery specs (pixelAspect, resolutionFactor, optional expectedFps/expectedResolution), disabled effects, wasted 0-opacity layers, out-of-bounds keyframes, rapid flicker (<4 frames), tiny text (<24px at 1080p), low contrast (<3:1), and static openings. Returns a structured report with severity, category, and actionable suggested fixes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `checkTimes` | `integer \| array` | No | Sample times for layout and collision checks (defaults to 5 evenly spaced sample points) | - |
| `expectedFps` | `number` | No | Optional expected delivery frame rate in fps (e.g. 24, 29.97, 30, 60). Flags an error if composition frameRate does not match | - |
| `expectedResolution` | `array` | No | Optional expected delivery resolution [width, height] in pixels (e.g. [1920, 1080]). Flags an error if composition dimensions do not match | - |
| `includePreview` | `boolean` | No | If true, captures a rendered preview frame of the composition and includes it as an MCP image payload alongside the QA report | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_timeline_summary`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Quality Assurance (QA)

Generate a structured, human-readable timeline summary of the composition: layers in stacking order with their in/out times, layer types, 3D status, keyframed properties and ranges, active effects, and expressions. Provides a quick mental model of the entire composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_lint_expressions`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Quality Assurance (QA)

Recursively walk all layer properties across a single composition or the entire project (read-only, no undo group or mutation) to audit expressions and report expression errors, enabled/disabled counts, property paths, matchNames, and expression snippets.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `scope` | `"comp" \| "project"` | No | Scan scope: 'comp' (single composition) or 'project' (all compositions in project). Defaults to 'comp' when compRef is provided, otherwise 'project' | - |
| `includeDisabled` | `boolean` | No | If true, includes a 'disabled' array of all disabled expressions (expressionEnabled === false). Expressions with non-empty expressionError are always reported in 'errors' | - |
| `includeAll` | `boolean` | No | If true, includes an 'expressions' array listing all inspected expressions across the scanned scope (pass includeDisabled: false to limit to enabled expressions) | - |

### `ae_compare_frames`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Quality Assurance (QA)

Compare two rendered frames pixel-by-pixel using sharp optical diff metrics (meanAbsDiff, rmse, psnr, changedPixelPercent, brightnessDelta, contrastDelta, dimensionMismatch). Compare two timestamps (timeA/timeB) of a comp, two comps (compRefA/compRefB), or two local image files (imagePathA/imagePathB validated against AE_BRIDGE_ALLOWED_DIRS). Optionally returns a diff heatmap or side-by-side image.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Shared composition reference when comparing two timestamps (timeA vs timeB). Uses active composition if omitted | - |
| `compRefA` | `any` | No | First composition reference for two-comp comparison (overrides compRef for frame A) | - |
| `compRefB` | `any` | No | Second composition reference for two-comp comparison (overrides compRef for frame B) | - |
| `timeA` | `number` | No | Timestamp in seconds for frame A when capturing from After Effects | - |
| `timeB` | `number` | No | Timestamp in seconds for frame B when capturing from After Effects | - |
| `imagePathA` | `string` | No | File path to image A on disk (validated against AE_BRIDGE_ALLOWED_DIRS) | - |
| `imagePathB` | `string` | No | File path to image B on disk (validated against AE_BRIDGE_ALLOWED_DIRS) | - |
| `pixelThreshold` | `number` | No | Per-pixel mean RGB absolute difference threshold (0-255) above which a pixel counts as changed (default 5) | `5` |
| `includeDiffImage` | `boolean` | No | If true, attaches a PNG diff heatmap or side-by-side composite image alongside the JSON metrics | `false` |
| `diffImageMode` | `"diff" \| "sideBySide"` | No | Visual output mode when includeDiffImage is true: 'diff' (amplified heatmap) or 'sideBySide' (Frame A \| Frame B) | `diff` |
| `maxWidth` | `integer` | No | Maximum width in pixels for the optional diff/side-by-side output image (default 1280) | `1280` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_audit_comp`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Quality Assurance (QA)

Read-only composition linter that renders ZERO frames. Detects silent misconfigurations: non-Full resolutionFactor, Draft 3D, unlinked layer-input effects (Camera Lens Blur, Displacement Map, Set Matte, Compound Blur), alpha-keyed Glow on opaque footage, broken track mattes, disabled/zero-opacity/trimmed layers, missing footage, and expression errors with suggested one-call fixes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `expectFinalQuality` | `boolean` | No | Flag non-Full comp resolution or Draft 3D mode (default true) | `true` |
| `checkTimes` | `array` | No | Optional key timestamps (seconds) to sample layer opacity against; defaults to 5 evenly spaced times | - |

### `ae_preview_clip`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Asset & Beat Analysis

Sample a specific footage item or video asset across its full duration, producing a multi-frame contact sheet grid labeled with timestamps.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemId` | `integer` | **Yes** | Project item ID of the video or footage asset | - |
| `count` | `integer` | No | Number of frames to sample evenly across duration (default 6) | `6` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_analyze_reference`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Reference Matching & Palette

Analyze a reference image: extracts dominant 6-color palette via k-means clustering, computes average luminance, contrast, saturation, and warm/cool bias, recommends the closest matching built-in style, and generates a ready-to-use custom style JSON.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `imagePath` | `string` | **Yes** | Absolute file path to the reference image (PNG, JPG, WebP) | - |

### `ae_compare_to_reference`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Reference Matching & Palette

Create a side-by-side composite comparison between a reference image and the current composition render at a given timestamp. Returns visual comparison file for agent review.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | No | Timestamp in seconds to capture from comp. If omitted, uses playhead time | - |
| `imagePath` | `string` | **Yes** | Absolute file path to the reference target image | - |

### `ae_create_style_from_reference`

**Toolset**: `qa` · **Classification**: Mutating · **Category**: Reference Matching & Palette

Analyze a reference image and author a new persistent style JSON in the /styles directory conforming to the style schema.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `imagePath` | `string` | **Yes** | Absolute file path to the reference image | - |
| `name` | `string` | **Yes** | Unique style identifier (e.g. 'cyberObsidian', 'sunsetWarmth') | - |

### `ae_measure_frame`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Computer Vision & Quality

Perform optical computer vision analysis on a rendered composition frame: mean brightness, RMS contrast, perceptual blur detection, clipping percentages, and dominant colors.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | No | Time in seconds to measure. If omitted, uses current comp playhead time | - |
| `imagePath` | `string` | No | Optional path to an existing image file on disk to analyze directly | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_measure_comp`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Computer Vision & Quality

Evaluate temporal optical stability and dynamic range across multiple sample times of a composition, flagging flicker, clipped frames, and contrast drops.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `sampleCount` | `integer` | No | Number of sample points across composition duration (default 5) | `5` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_preview_motion`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Computer Vision & Quality

Capture a motion burst across a composition time span, analyze frame-to-frame optical motion deltas (detecting frozen holds, pacing smoothness, and abrupt flicker/pops), render a horizontal motion filmstrip (returned inline as an image), and optionally encode a lightweight MP4 preview clip when FFmpeg is installed.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `startTime` | `number` | No | Start time in seconds (defaults to 0) | - |
| `endTime` | `number` | No | End time in seconds (defaults to comp duration) | - |
| `frameCount` | `integer` | No | Number of frames to sample in the motion burst (default 8) | `8` |
| `thumbWidth` | `integer` | No | Width of each filmstrip frame in pixels (default 320) | `320` |
| `format` | `"strip" \| "mp4"` | No | Output format: 'strip' (zero-dependency PNG motion filmstrip) or 'mp4' (requires FFmpeg, falls back to strip) | `strip` |
| `outputPath` | `string` | No | Optional output path for the rendered filmstrip or MP4 clip | - |
| `fps` | `number` | No | Playback FPS when encoding an MP4 micro-clip (default 8) | `8` |
| `includeImage` | `boolean` | No | Return the motion filmstrip inline as an MCP image payload (default true) | `true` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `ae_auto_expose_3d`

**Toolset**: `qa` · **Classification**: Mutating · **Category**: Computer Vision & Quality

Closed-loop automated 3D scene exposure calibrator. Captures a frame, measures perceptual luminance and highlight clipping, inspects active 3D lights, and scales scene light intensities toward a target aesthetic profile ('darkCinematic', 'balanced', 'brightStudio'). Supports dryRun preview.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | No | Composition timestamp in seconds to evaluate exposure (defaults to comp midpoint) | - |
| `profile` | `"darkCinematic" \| "balanced" \| "brightStudio"` | No | Target exposure profile (default 'darkCinematic') | `darkCinematic` |
| `maxIterations` | `integer` | No | Maximum calibration iterations (default 2) | `2` |
| `dryRun` | `boolean` | No | When true, measures exposure and computes recommended multiplier without mutating AE lights | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

---

## Toolset: `blender`

**Blender 3D & Sync** — Headless Blender photoreal 3D rendering, SceneSpec validation, Poly Haven HDRIs, and Blender-to-AE depth/camera synchronization.

**Default Enabled**: No (opt-in via `AE_BRIDGE_TOOLSETS`) · **Tools**: 17

| Tool | Classification | Description |
|---|---|---|
| [`blender_status`](#blender_status) | Read-Only | Inspect Blender executable detection, hardware GPU acceleration, active version, and asset folders. |
| [`blender_set_path`](#blender_set_path) | Mutating | Explicitly configure and persist the path to the Blender executable in ~/.ae-bridge/state.json. |
| [`blender_preview`](#blender_preview) | Read-Only | Render an instant EEVEE GPU single frame preview at 960px width, returning the image directly to the agent for visual inspection. |
| [`blender_render`](#blender_render) | Mutating | Dispatch an asynchronous photoreal Blender 3D render job. Returns immediately with jobId for non-blocking monitoring. |
| [`blender_job_status`](#blender_job_status) | Read-Only | Check live progress percentage, estimated frames, compute hardware, and output file paths for an active or finished Blender render job. |
| [`blender_cancel_job`](#blender_cancel_job) | Mutating (Destructive) | Abort an in-progress Blender background rendering job and terminate its process. |
| [`blender_save_blend`](#blender_save_blend) | Mutating | Build the 3D scene from a SceneSpec and save it as an editable .blend project file for manual user tweaking. |
| [`blender_list_presets`](#blender_list_presets) | Read-Only | List available PBR material shaders, studio lighting rigs, cinematic camera moves, physics simulations, and procedural Geometry Nodes presets. |
| [`blender_3d_title`](#blender_3d_title) | Mutating | High-level generator: Produce a photoreal 3D title card animation with studio lighting, camera move, and seamless cyclorama floor. |
| [`blender_logo_reveal`](#blender_logo_reveal) | Mutating | High-level generator: Import an SVG vector logo, extrude to 3D, apply reflective PBR materials, and render with dynamic reveal animation. |
| [`blender_product_shot`](#blender_product_shot) | Mutating | High-level generator: Import a 3D model (.glb/.gltf/.obj/.fbx) and render an Apple-style commercial turntable or floating orbit showcase. |
| [`blender_physics_shot`](#blender_physics_shot) | Mutating | High-level generator: Simulate dynamic physical interactions (dropAndBounce, shatter, clothReveal, scatterFall, windFlag) and render. |
| [`blender_hdri_fetch`](#blender_hdri_fetch) | Mutating | Download CC0 HDRIs from the public Poly Haven API into ~/.ae-bridge/hdri (or list available local and recommended HDRIs). |
| [`blender_validate_spec`](#blender_validate_spec) | Read-Only | Pre-validate a Blender SceneSpec JSON payload against the full schema before launching a render job, checking object definitions, materials, lighting, and camera paths. |
| [`ae_import_blender_render`](#ae_import_blender_render) | Mutating | Import an exported Blender 3D multi-pass render sequence (color pass + optional depth, shadow, motion vector, and cryptomatte passes) into After Effects, sync camera trajectory keyframes from camera.json, and bind 3D tracking nulls. |
| [`ae_depth_effects`](#ae_depth_effects) | Mutating | Apply cinematic atmospheric depth effects (depth of field optical lens blur, distance fog, or depth mapping) driven by a Blender Z-depth pass layer. |
| [`ae_import_3d_asset`](#ae_import_3d_asset) | Mutating | Import a 3D model asset (glTF/GLB, USD/USDA/USDC/USDZ, FBX, or OBJ) into After Effects or the Blender 3D pipeline with material extraction, lighting, and camera sync. |

### `blender_status`

**Toolset**: `blender` · **Classification**: Read-Only · **Category**: Blender 3D Photoreal Engine

Inspect Blender executable detection, hardware GPU acceleration, active version, and asset folders.

*No parameters required.*

### `blender_set_path`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

Explicitly configure and persist the path to the Blender executable in ~/.ae-bridge/state.json.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `path` | `string` | **Yes** | Absolute file path to blender.exe (Windows) or blender (macOS/Linux) | - |

### `blender_preview`

**Toolset**: `blender` · **Classification**: Read-Only · **Category**: Blender 3D Photoreal Engine

Render an instant EEVEE GPU single frame preview at 960px width, returning the image directly to the agent for visual inspection.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `spec` | `object` | **Yes** | Scene specification to preview | - |
| `frame` | `integer` | No | Frame number to render (defaults to start frame) | - |
| `maxWidth` | `integer` | No | Maximum preview image width in pixels (default 960) | `960` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `blender_render`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

Dispatch an asynchronous photoreal Blender 3D render job. Returns immediately with jobId for non-blocking monitoring.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `spec` | `object` | **Yes** | Complete SceneSpec definition | - |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `blender_job_status`

**Toolset**: `blender` · **Classification**: Read-Only · **Category**: Blender 3D Photoreal Engine

Check live progress percentage, estimated frames, compute hardware, and output file paths for an active or finished Blender render job.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `jobId` | `string` | **Yes** | Unique job ID returned by blender_render | - |

### `blender_cancel_job`

**Toolset**: `blender` · **Classification**: Mutating (Destructive) · **Category**: Blender 3D Photoreal Engine

Abort an in-progress Blender background rendering job and terminate its process.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `jobId` | `string` | **Yes** | Unique job ID to cancel | - |

### `blender_save_blend`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

Build the 3D scene from a SceneSpec and save it as an editable .blend project file for manual user tweaking.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `spec` | `object` | **Yes** | Scene specification to serialize | - |
| `path` | `string` | No | Destination file path for .blend project. If omitted, saved into render folder | - |

### `blender_list_presets`

**Toolset**: `blender` · **Classification**: Read-Only · **Category**: Blender 3D Photoreal Engine

List available PBR material shaders, studio lighting rigs, cinematic camera moves, physics simulations, and procedural Geometry Nodes presets.

*No parameters required.*

### `blender_3d_title`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

High-level generator: Produce a photoreal 3D title card animation with studio lighting, camera move, and seamless cyclorama floor.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `text` | `string` | **Yes** | Headline title text string | - |
| `font` | `string` | No | Font family name (e.g. 'Montserrat', 'Inter', 'Cinzel') to search in system fonts | - |
| `material` | `"chrome" \| "gold" \| "brushedAluminum" \| "glass" \| "frostedGlass" \| "glossyPlastic" \| "matteClay" \| "ceramic" \| "rubber" \| "carbonFiber" \| "holographic" \| "neonEmission" \| "liquidMetal" \| "marble"` | No | PBR material preset ('chrome', 'gold', 'glass', etc.) | `chrome` |
| `lighting` | `string` | No | Lighting preset ('studioDramatic', 'rimNeon', 'darkLuxury') | `studioDramatic` |
| `cameraMove` | `"orbit" \| "orbitHalf" \| "pushIn" \| "pullOut" \| "craneUp" \| "flyThrough" \| "turntable" \| "heroReveal" \| "dollyZoom"` | No | Cinematic camera trajectory ('heroReveal', 'pushIn', 'orbit') | `heroReveal` |
| `duration` | `number` | No | Duration in seconds (default 5s) | `5` |
| `floor` | `boolean` | No | Whether to include infinite seamless studio cyclorama backdrop | `true` |
| `perCharacter` | `boolean` | No | Whether to stagger drop individual characters kinetic style | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `blender_logo_reveal`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

High-level generator: Import an SVG vector logo, extrude to 3D, apply reflective PBR materials, and render with dynamic reveal animation.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `svgPath` | `string` | **Yes** | Absolute file path to the SVG vector file | - |
| `material` | `"chrome" \| "gold" \| "brushedAluminum" \| "glass" \| "frostedGlass" \| "glossyPlastic" \| "matteClay" \| "ceramic" \| "rubber" \| "carbonFiber" \| "holographic" \| "neonEmission" \| "liquidMetal" \| "marble"` | No | PBR material preset ('gold', 'chrome', 'liquidMetal') | `gold` |
| `lighting` | `string` | No | Studio lighting rig | `studioDramatic` |
| `style` | `"spinSettle" \| "riseFromFloor" \| "lightSweep"` | No | Logo reveal choreography style | `spinSettle` |
| `duration` | `number` | No | Total duration in seconds | `4` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `blender_product_shot`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

High-level generator: Import a 3D model (.glb/.gltf/.obj/.fbx) and render an Apple-style commercial turntable or floating orbit showcase.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `modelPath` | `string` | **Yes** | Absolute file path to 3D model file | - |
| `style` | `"turntable" \| "heroOrbit" \| "floatingReveal"` | No | Showcase trajectory style | `heroOrbit` |
| `background` | `"cyclorama" \| "transparent"` | No | Background setting | `cyclorama` |
| `lighting` | `string` | No | Lighting setup ('productWhite', 'studioDramatic', 'darkLuxury') | `productWhite` |
| `duration` | `number` | No | Duration in seconds | `5` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `blender_physics_shot`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

High-level generator: Simulate dynamic physical interactions (dropAndBounce, shatter, clothReveal, scatterFall, windFlag) and render.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `preset` | `"dropAndBounce" \| "shatter" \| "clothReveal" \| "windFlag" \| "scatterFall"` | **Yes** | Physical simulation preset | - |
| `text` | `string` | No | Optional text for shatter or drop target | - |
| `modelPath` | `string` | No | Optional 3D model path to simulate | - |
| `material` | `"chrome" \| "gold" \| "brushedAluminum" \| "glass" \| "frostedGlass" \| "glossyPlastic" \| "matteClay" \| "ceramic" \| "rubber" \| "carbonFiber" \| "holographic" \| "neonEmission" \| "liquidMetal" \| "marble"` | No | PBR material preset | `chrome` |
| `duration` | `number` | No | Duration in seconds | `4` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `approvalId` | `string` | No | One-time panel approval token (apr_...) granted when the user clicks 'Approve Render' in the AE Bridge panel for full output renders. | - |

### `blender_hdri_fetch`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

Download CC0 HDRIs from the public Poly Haven API into ~/.ae-bridge/hdri (or list available local and recommended HDRIs).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `name` | `string` | No | Poly Haven HDRI identifier (e.g. 'studio_small_08', 'aerodynamics_workshop', 'modern_buildings_2'). If omitted, lists available local and popular HDRIs | - |

### `blender_validate_spec`

**Toolset**: `blender` · **Classification**: Read-Only · **Category**: Blender 3D Photoreal Engine

Pre-validate a Blender SceneSpec JSON payload against the full schema before launching a render job, checking object definitions, materials, lighting, and camera paths.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `spec` | `object` | **Yes** | SceneSpec dictionary to validate | - |

### `ae_import_blender_render`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender AE Compositing & Sync

Import an exported Blender 3D multi-pass render sequence (color pass + optional depth, shadow, motion vector, and cryptomatte passes) into After Effects, sync camera trajectory keyframes from camera.json, and bind 3D tracking nulls.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `jobId` | `string` | No | Blender job ID to import from | - |
| `folder` | `string` | No | Direct output directory containing color/ and camera.json | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `fps` | `number` | No | Playback frame rate conforming | - |
| `addDepthPass` | `boolean` | No | Whether to import and link the normalized Z-depth pass | `true` |
| `addShadowPass` | `boolean` | No | Whether to import shadow/shadow-catcher pass (Multiply blend) when present | `true` |
| `addVectorPass` | `boolean` | No | Whether to import 32-bit motion vector EXR pass when present | `true` |
| `addCryptomattePass` | `boolean` | No | Whether to import 32-bit cryptomatte EXR pass when present | `true` |
| `syncCamera` | `boolean` | No | Whether to construct an AE 3D camera matching the Blender lens and trajectory | `true` |
| `startTime` | `number` | No | In-point start time in comp (seconds) | `0` |

### `ae_depth_effects`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender AE Compositing & Sync

Apply cinematic atmospheric depth effects (depth of field optical lens blur, distance fog, or depth mapping) driven by a Blender Z-depth pass layer.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `depthLayerRef` | `object` | **Yes** | Reference to the imported Blender Depth Pass layer | - |
| `targetLayerRef` | `object` | No | Target layer to receive optical lens blur (defaults to color pass layer) | - |
| `effects` | `array` | No | Depth effects to configure | `dof` |
| `dofRadius` | `number` | No | Maximum optical blur radius for Camera Lens Blur | `15` |
| `fogColor` | `array \| string` | No | Atmospheric fog tint color | - |

### `ae_import_3d_asset`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender AE Compositing & Sync

Import a 3D model asset (glTF/GLB, USD/USDA/USDC/USDZ, FBX, or OBJ) into After Effects or the Blender 3D pipeline with material extraction, lighting, and camera sync.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `filePath` | `string` | **Yes** | Path to local 3D model asset (.glb, .gltf, .usd, .usdz, .fbx, .obj) | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `renderMode` | `"ae_native" \| "blender"` | No | Import pipeline: 'ae_native' for direct After Effects 3D layer (AE 2024+ for glTF/OBJ) or 'blender' for photoreal PBR rendered sequence with depth pass | `blender` |
| `materialPreset` | `string` | No | Optional PBR material override for Blender pipeline | - |
| `cameraMove` | `string` | No | Camera move for Blender pipeline ('turntable', 'pushIn', 'orbit') | `turntable` |
| `frames` | `integer` | No | Number of frames to render if using Blender pipeline | `60` |

---

## Toolset: `gui`

**Direct GUI Operator (Windows)** — Opt-in OS-level visual window capture and DPI-aware Win32 mouse/keyboard operator strictly locked to AfterFX.exe with corner/key failsafes.

**Default Enabled**: No (opt-in via `AE_BRIDGE_TOOLSETS`) · **Tools**: 5

| Tool | Classification | Description |
|---|---|---|
| [`gui_focus_ae`](#gui_focus_ae) | Mutating | Locate and focus the active Adobe After Effects (AfterFX.exe) window, restoring it if minimized, and verify foreground process lock + Per-Monitor DPI v2 bounds before dispatching GUI actions. |
| [`gui_capture_ae_window`](#gui_capture_ae_window) | Read-Only | Capture the live Adobe After Effects window (or active modal dialog) using DPI-aware DWM visible frame bounds, optionally cropping a sub-region and overlaying a normalized [0..1000] coordinate grid. |
| [`gui_mouse_action`](#gui_mouse_action) | Mutating | Dispatch a DPI-aware Win32 mouse event inside the locked AfterFX.exe window using normalized [0..1000] coordinates. Enforces AfterFX.exe foreground lock, window-bounds clamping, and (0,0)/Esc/Pause failsafes. |
| [`gui_keyboard_action`](#gui_keyboard_action) | Mutating | Send hardware scan-code keyboard shortcuts, Unicode text input, or modifier hold/release events strictly to the focused AfterFX.exe window. Aborts immediately if focus leaves AfterFX.exe or a failsafe triggers. |
| [`gui_reset_failsafe`](#gui_reset_failsafe) | Mutating | Inspect or clear a tripped GUI Operator safety failsafe (after moving cursor away from screen corner (0,0)). |

### `gui_focus_ae`

**Toolset**: `gui` · **Classification**: Mutating · **Category**: Direct GUI Operator

Locate and focus the active Adobe After Effects (AfterFX.exe) window, restoring it if minimized, and verify foreground process lock + Per-Monitor DPI v2 bounds before dispatching GUI actions.

*No parameters required.*

### `gui_capture_ae_window`

**Toolset**: `gui` · **Classification**: Read-Only · **Category**: Direct GUI Operator

Capture the live Adobe After Effects window (or active modal dialog) using DPI-aware DWM visible frame bounds, optionally cropping a sub-region and overlaying a normalized [0..1000] coordinate grid.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `region` | `object` | No | Optional normalized [0..1000] sub-region crop of the AE window | - |
| `grid` | `boolean` | No | Overlay a normalized [0..1000] coordinate grid with global labels (default true) | `true` |
| `maxWidth` | `integer` | No | Maximum image width in pixels (default 1280) | `1280` |
| `activeDialogOnly` | `boolean` | No | Capture only the currently active AE modal dialog instead of the main AE frame | `false` |

### `gui_mouse_action`

**Toolset**: `gui` · **Classification**: Mutating · **Category**: Direct GUI Operator

Dispatch a DPI-aware Win32 mouse event inside the locked AfterFX.exe window using normalized [0..1000] coordinates. Enforces AfterFX.exe foreground lock, window-bounds clamping, and (0,0)/Esc/Pause failsafes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `action` | `"move" \| "click" \| "doubleClick" \| "rightClick" \| "drag" \| "scroll"` | **Yes** | Mouse operation to execute | - |
| `x` | `number` | **Yes** | Target X coordinate in normalized [0..1000] AE window space | - |
| `y` | `number` | **Yes** | Target Y coordinate in normalized [0..1000] AE window space | - |
| `toX` | `number` | No | Destination X coordinate in [0..1000] space (required for action='drag') | - |
| `toY` | `number` | No | Destination Y coordinate in [0..1000] space (required for action='drag') | - |
| `steps` | `integer` | No | Interpolation steps for smooth drags on sliders or Bezier handles (default 20) | `20` |
| `durationMs` | `integer` | No | Total drag duration in milliseconds (default 320) | `320` |
| `scrollDelta` | `integer` | No | Wheel notches for action='scroll' (positive=up, negative=down) | `0` |
| `modifiers` | `array` | No | Optional modifier keys held during the mouse action and guaranteed released afterwards | - |
| `useActiveDialogBounds` | `boolean` | No | Interpret [0..1000] coordinates relative to the active AE modal dialog instead of main window | `false` |

### `gui_keyboard_action`

**Toolset**: `gui` · **Classification**: Mutating · **Category**: Direct GUI Operator

Send hardware scan-code keyboard shortcuts, Unicode text input, or modifier hold/release events strictly to the focused AfterFX.exe window. Aborts immediately if focus leaves AfterFX.exe or a failsafe triggers.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `action` | `"press" \| "type" \| "hold" \| "release"` | **Yes** | 'press' sends a key/chord (e.g. ['Ctrl','N']); 'type' enters Unicode text; 'hold'/'release' toggles modifiers | - |
| `keys` | `array` | No | Key names or chord sequence (e.g. ['Ctrl', 'N'], ['Ctrl', 'Y'], ['P'], ['T'], ['F9'], ['Space'], ['Enter']) | - |
| `text` | `string` | No | Text to type when action='type' | - |
| `delayMs` | `integer` | No | Per-character delay in milliseconds when action='type' (default 14) | `14` |

### `gui_reset_failsafe`

**Toolset**: `gui` · **Classification**: Mutating · **Category**: Direct GUI Operator

Inspect or clear a tripped GUI Operator safety failsafe (after moving cursor away from screen corner (0,0)).

*No parameters required.*

---

## Toolset: `design`

**Cinema Design & Art-Direction Engine** — Curated parametric cinema title templates, Knuth–Plass typesetting, 3D lighting rigs, clamped optics stacks, 13 motion choreography presets, preview budgets, and 7-criterion rubric iteration.

**Default Enabled**: Yes · **Tools**: 12

| Tool | Classification | Description |
|---|---|---|
| [`ae_request_preview_budget`](#ae_request_preview_budget) | Mutating | Request a scoped preview frame budget (1–60 frames, 5–60 min TTL) for iterative visual art-direction without per-frame consent prompts. Shows an approval banner in the AE Bridge panel when connected. |
| [`ae_list_title_templates`](#ae_list_title_templates) | Read-Only | List all 20 curated cinema title and motion-graphic templates with genre, mood, bestFor guidance, and font roles. |
| [`ae_get_title_template`](#ae_get_title_template) | Read-Only | Return the complete TitleSpec schema, default tokens, palette, typography roles, and optics configuration for a specific title template ID. |
| [`ae_design_title`](#ae_design_title) | Mutating | Compile and build a professionally crafted cinema title or motion graphic from a curated TitleSpec template (or custom spec) in After Effects, then run the zero-render 7-criterion DOM art-direction audit. |
| [`ae_title_variants`](#ae_title_variants) | Mutating | Generate 2–8 distinct, rule-compliant title design variants as separate comps, run zero-render DOM audits on each, and return them ranked by art-direction score (optional contactSheet requires preview consent/budget). |
| [`ae_typeset`](#ae_typeset) | Mutating | Auto-fit, Knuth–Plass balance lines (suppressing widows), apply A1 optical tracking and pair kerning to text layers inside title-safe bounds, returning verified measurements. |
| [`ae_apply_optics`](#ae_apply_optics) | Mutating | Apply an A1-clamped cinema optics stack ('restrained', 'filmic', 'blockbuster', 'vintage') as toggleable adjustment layers with a single intensity (0–1) control and optional protectText matte isolation. |
| [`ae_apply_choreography`](#ae_apply_choreography) | Mutating | Apply one of 13 cinema motion choreography presets using named non-linear curves, range-selector staggers, A1 reading-time holds, and optional syncTo beat/hit alignment. |
| [`ae_apply_lighting_rig`](#ae_apply_lighting_rig) | Mutating | Deploy a 3D title lighting rig ('softKeyRim', 'topDramatic', 'edgeGlint', 'practicalWarm', 'coldMoon') parented to AEB_LIGHT_RIG_NULL with an AEB Light Master intensity slider. |
| [`ae_design_audit`](#ae_design_audit) | Read-Only | Run the deterministic 7-criterion Art-Direction Rubric against a composition's DOM state without rendering any frames (0 frames captured). Checks hierarchy, WCAG contrast, safe areas, typography craft, optical restraint, and reading-time pacing. |
| [`ae_art_direct_score`](#ae_art_direct_score) | Read-Only | Score a composition using both DOM metrics and real pixel metrics (local WCAG contrast per text box, 64x64 spectral-residual saliency, CIEDE2000 palette harmony, highlight clipping) across 3–5 sample frames. Requires preview consent or a preview budgetId. |
| [`ae_art_direct_iterate`](#ae_art_direct_iterate) | Mutating | Closed-loop art-direction iteration: audits the comp, applies deterministic fixes from the A1 fix catalog, and re-scores until targetScore (default 85) is met or maxIterations is reached. Writes a markdown design log to ~/.ae-bridge/design-logs/. |

### `ae_request_preview_budget`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Request a scoped preview frame budget (1–60 frames, 5–60 min TTL) for iterative visual art-direction without per-frame consent prompts. Shows an approval banner in the AE Bridge panel when connected.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Target composition to scope the preview budget to | - |
| `maxFrames` | `integer` | No | Maximum preview frames allowed in this budget (1–60) | `12` |
| `expiresInMinutes` | `integer` | No | Budget lifetime in minutes (5–60) | `20` |
| `purpose` | `string` | **Yes** | Short explanation shown to the user (e.g. 'Art-direct NATH hero title') | - |
| `confirm` | `boolean` | No | Set true after user confirmation when no panel approval UI is connected | - |
| `approvalId` | `string` | No | Approval token returned by an earlier panel request once clicked | - |

### `ae_list_title_templates`

**Toolset**: `design` · **Classification**: Read-Only · **Category**: Cinema Design & Art-Direction Engine

List all 20 curated cinema title and motion-graphic templates with genre, mood, bestFor guidance, and font roles.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `genre` | `string` | No | Optional genre filter (e.g. 'drama', 'blockbuster', 'scifi', 'social', 'documentary') | - |
| `query` | `string` | No | Optional search substring matching name, mood, or bestFor | - |

### `ae_get_title_template`

**Toolset**: `design` · **Classification**: Read-Only · **Category**: Cinema Design & Art-Direction Engine

Return the complete TitleSpec schema, default tokens, palette, typography roles, and optics configuration for a specific title template ID.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `templateId` | `string` | **Yes** | Template ID (e.g. 'prestigeDrama', 'epicTrailerMetal', 'lowerThirdPro', 'endCardSocial') | - |

### `ae_design_title`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Compile and build a professionally crafted cinema title or motion graphic from a curated TitleSpec template (or custom spec) in After Effects, then run the zero-render 7-criterion DOM art-direction audit.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `text` | `string` | No | Primary headline / title text | - |
| `subtitle` | `string` | No | Optional secondary subtitle or role text | - |
| `kicker` | `string` | No | Optional kicker / top label text | - |
| `roles` | `object` | No | Optional explicit role-to-text map (e.g. { title: 'NATH', subtitle: 'A FILM' }) | - |
| `templateId` | `string` | No | Curated template ID (e.g. 'prestigeDrama', 'epicTrailerMetal', 'indieMinimal') | - |
| `genre` | `string` | No | Genre selector used when templateId is omitted | - |
| `styleName` | `string` | No | Optional active Design Engine style name to pull palette overrides from | - |
| `compRef` | `object` | No | Optional existing composition to update idempotently in place | - |
| `compName` | `string` | No | Optional name for a new composition | - |
| `duration` | `number` | No | Target duration in seconds (automatically extended if reading time requires) | - |
| `aspect` | `"16:9" \| "2.39:1" \| "9:16" \| "1:1" \| "4:5"` | No | Target aspect ratio preset | - |
| `syncTo` | `array` | No | Optional beat/hit timestamps in seconds to sync entrance peak and exit | - |
| `specOverride` | `object` | No | Optional full TitleSpec override | - |

### `ae_title_variants`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Generate 2–8 distinct, rule-compliant title design variants as separate comps, run zero-render DOM audits on each, and return them ranked by art-direction score (optional contactSheet requires preview consent/budget).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `text` | `string` | **Yes** | Hero title text | - |
| `subtitle` | `string` | No | Optional subtitle text | - |
| `genre` | `string` | No | Target genre for selecting candidate templates | - |
| `templateIds` | `array` | No | Explicit list of template IDs to compare | - |
| `count` | `integer` | No | Number of variants to build (2–8) | `3` |
| `seed` | `integer` | No | Deterministic seed for selecting variant pairings | `1` |
| `styleName` | `string` | No | Optional style override | - |
| `contactSheet` | `boolean` | No | Capture a comparison contact sheet of hold frames (preview-gated) | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_typeset`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Auto-fit, Knuth–Plass balance lines (suppressing widows), apply A1 optical tracking and pair kerning to text layers inside title-safe bounds, returning verified measurements.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Specific text layer to typeset (omit to typeset all text layers or by role) | - |
| `role` | `string` | No | Optional TitleSpec role name (e.g. 'title', 'subtitle') | - |
| `mode` | `"fit" \| "balance" \| "track" \| "all"` | No |  | `all` |
| `text` | `string` | No | Optional replacement text to Knuth–Plass balance before applying | - |
| `caseMode` | `"uppercase" \| "mixed" \| "titlecase" \| "lowercase"` | No |  | `mixed` |
| `maxLines` | `integer` | No |  | `2` |
| `constraints` | `object` | No |  | - |

### `ae_apply_optics`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Apply an A1-clamped cinema optics stack ('restrained', 'filmic', 'blockbuster', 'vintage') as toggleable adjustment layers with a single intensity (0–1) control and optional protectText matte isolation.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `profile` | `"none" \| "restrained" \| "filmic" \| "blockbuster" \| "vintage"` | No | Clamped optical finishing profile | `filmic` |
| `intensity` | `number` | No | Master intensity 0–1 | `0.65` |
| `compWidth` | `integer` | No | Comp width used to scale halation & grain caps | `1920` |
| `protectText` | `boolean` | No | Isolate text layers from chromatic aberration and heavy grain | `true` |

### `ae_apply_choreography`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Apply one of 13 cinema motion choreography presets using named non-linear curves, range-selector staggers, A1 reading-time holds, and optional syncTo beat/hit alignment.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Reference to a layer (by 1-based index or name) | - |
| `layerRefs` | `array` | No |  | - |
| `role` | `string` | No |  | - |
| `preset` | `"trackingIn" \| "trackingOut" \| "maskWipeUp" \| "lightReveal" \| "blurToFocus" \| "cascadeChars" \| "cascadeWords" \| "scaleDrift" \| "splitSlide" \| "strokeDrawOn" \| "glitchIn" \| "typeOn" \| "rollCredits"` | **Yes** | Choreography preset name | - |
| `curve` | `"expoOut" \| "expoInOut" \| "quintOut" \| "backOut" \| "snap" \| "smooth" \| "heavy" \| "elasticOut"` | No | Named easing curve (linear forbidden on hero text) | - |
| `textForReadingTime` | `string` | No | Text used to calculate minimum reading-time hold when timing='auto' | `TITLE` |
| `compDuration` | `number` | No |  | `6` |
| `timing` | `string \| object` | No |  | `auto` |
| `staggerMs` | `number` | No |  | - |
| `syncTo` | `array` | No | Optional beat/hit timestamps in seconds | - |

### `ae_apply_lighting_rig`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Deploy a 3D title lighting rig ('softKeyRim', 'topDramatic', 'edgeGlint', 'practicalWarm', 'coldMoon') parented to AEB_LIGHT_RIG_NULL with an AEB Light Master intensity slider.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `rig` | `"none" \| "softKeyRim" \| "topDramatic" \| "edgeGlint" \| "practicalWarm" \| "coldMoon"` | No |  | `softKeyRim` |
| `intensity` | `number` | No |  | `0.85` |

### `ae_design_audit`

**Toolset**: `design` · **Classification**: Read-Only · **Category**: Cinema Design & Art-Direction Engine

Run the deterministic 7-criterion Art-Direction Rubric against a composition's DOM state without rendering any frames (0 frames captured). Checks hierarchy, WCAG contrast, safe areas, typography craft, optical restraint, and reading-time pacing.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `genre` | `string` | No |  | - |
| `aspect` | `"16:9" \| "2.39:1" \| "9:16" \| "1:1" \| "4:5"` | No |  | - |
| `requiredRoles` | `array` | No |  | - |

### `ae_art_direct_score`

**Toolset**: `design` · **Classification**: Read-Only · **Category**: Cinema Design & Art-Direction Engine

Score a composition using both DOM metrics and real pixel metrics (local WCAG contrast per text box, 64x64 spectral-residual saliency, CIEDE2000 palette harmony, highlight clipping) across 3–5 sample frames. Requires preview consent or a preview budgetId.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `sampleFrames` | `integer` | No |  | `3` |
| `genre` | `string` | No |  | - |
| `aspect` | `"16:9" \| "2.39:1" \| "9:16" \| "1:1" \| "4:5"` | No |  | - |
| `targetPaletteHex` | `array` | No |  | - |
| `includeContactSheet` | `boolean` | No |  | `true` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

### `ae_art_direct_iterate`

**Toolset**: `design` · **Classification**: Mutating · **Category**: Cinema Design & Art-Direction Engine

Closed-loop art-direction iteration: audits the comp, applies deterministic fixes from the A1 fix catalog, and re-scores until targetScore (default 85) is met or maxIterations is reached. Writes a markdown design log to ~/.ae-bridge/design-logs/.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `targetScore` | `number` | No |  | `85` |
| `maxIterations` | `integer` | No |  | `4` |
| `domOnly` | `boolean` | No | Run purely on DOM audit with 0 frame captures | `false` |
| `usePixels` | `boolean` | No | Capture sample frames per pass (requires budgetId or preview consent) | `false` |
| `sampleFrames` | `integer` | No |  | `3` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |
| `budgetId` | `string` | No | Optional scoped preview budget ID (bgt_...) approved via ae_request_preview_budget allowing iterative frame captures until exhausted or expired. | - |

---

## Toolset: `edit`

**Auto-Editing & Media Intelligence** — Local media ingest, visual shot/saliency/dHash analysis, whisper.cpp speech cleanup, Ellis DP beat/section analysis, BS.1770 loudness, 6 CutPlan strategies, zero-render Edit QA, chunked AE assembly, polish, and OTIO/Premiere/FCPXML/EDL/SRT interchange.

**Default Enabled**: Yes · **Tools**: 23

| Tool | Classification | Description |
|---|---|---|
| [`media_ingest`](#media_ingest) | Mutating | Probe a folder or file list with ffprobe (codec, fps, VFR detection, duration, channels, color metadata), classify each asset (a_roll_candidate, b_roll, music, voiceover, sfx, still), update ~/.ae-bridge/media-index/, and optionally import into AE bins. |
| [`media_index_get`](#media_index_get) | Read-Only | Return the unified local media analysis index with per-file probe metadata and cached analysis artifact status (shots, transcript, music, loudness). |
| [`media_cache_status`](#media_cache_status) | Mutating | Inspect or clear the content-addressed media analysis cache (~/.ae-bridge/media-index/, default 5 GB LRU cap). |
| [`media_analyze_shots`](#media_analyze_shots) | Mutating | Detect shot boundaries (scdet/blackdetect/freezedetect), compute Laplacian sharpness, exposure, motion energy, 64-bit dHash, Lab color signature, smoothed saliency track, 3 cached thumbnails per shot, and 0–100 quality scores. |
| [`media_contact_sheet`](#media_contact_sheet) | Read-Only | Generate a numbered contact sheet PNG from cached shot thumbnails (up to 24 shots per sheet, zero AE render) for multimodal agent semantic tagging. |
| [`media_tag_shots`](#media_tag_shots) | Mutating | Store semantic visual labels (subjects, action, setting, shotSize, mood, keywords, usable) on analyzed shots inside cached shots.json files. |
| [`media_transcribe`](#media_transcribe) | Mutating | Transcribe speech with word-level timestamps via whisper.cpp (or parse SRT/VTT/whisper JSON) and run non-destructive filler, false-start, and long-pause speech clean-up analysis. |
| [`media_analyze_music`](#media_analyze_music) | Mutating | Analyze a music track for BPM, Ellis dynamic-programming beat times, 4/4 or 3/4 downbeats, Foote novelty sections (intro/build/drop/break/outro), normalized per-beat energy curve, and hit points. |
| [`media_loudness`](#media_loudness) | Read-Only | Measure integrated LUFS, loudness range (LRA), true peak (dBTP), and short-term loudness curve via native ITU-R BS.1770-4 (for WAV) or FFmpeg ebur128. |
| [`edit_plan_create`](#edit_plan_create) | Mutating | Generate a versioned CutPlan (tracks V1–V4, A1–A4) using one of 6 deterministic editing strategies ('talkingHead', 'musicMontage', 'trailer', 'socialShort', 'interviewDoc', 'highlightReel') or an explicit CutPlan payload, save v1.json in ~/.ae-bridge/edits/, and run zero-render Edit QA. |
| [`edit_plan_get`](#edit_plan_get) | Read-Only | Retrieve a saved CutPlan JSON by planId and optional version number (defaults to latest version), plus its version history list. |
| [`edit_plan_update`](#edit_plan_update) | Mutating | Apply one or more atomic patch operations (trim, slip, slide, ripple, swap, move, replace, lock, addTitle, addCaption, setTransition) to a CutPlan, persist a new immutable version, and re-run zero-render Edit QA. |
| [`edit_plan_diff`](#edit_plan_diff) | Read-Only | Diff two saved versions of a CutPlan to inspect added, removed, and modified clip IDs (also used by rebuild-changed incremental AE assembly). |
| [`edit_plan_validate`](#edit_plan_validate) | Read-Only | Run zero-render 12-rule Edit QA directly on a CutPlan (flash frames, jump cuts, dialogue gaps, music downbeat ending, 20s reuse, ASL bounds, caption CPS/lines, V3 TitleSpec rubric, black/frozen/low-quality shots, target duration, overlapping transitions). |
| [`edit_music_fit`](#edit_music_fit) | Read-Only | Plan bar-aligned music cuts or loops at downbeat/section boundaries with <= 1-beat crossfades so the music track fits targetDuration and lands cleanly on the final downbeat (pure data, zero audio render). |
| [`edit_export_interchange`](#edit_export_interchange) | Mutating | Export a CutPlan to pure-TypeScript NLE interchange formats: OpenTimelineIO (.otio for DaVinci Resolve), Premiere Pro XML (.xml xmeml v5), Final Cut Pro (.fcpxml 1.10), CMX3600 EDL (.edl), and SRT/VTT captions. |
| [`edit_export_captions`](#edit_export_captions) | Mutating | Export V4 captions from a CutPlan to .srt and/or .vtt subtitle files. |
| [`ae_assemble_edit`](#ae_assemble_edit) | Mutating | Assemble a CutPlan inside After Effects in non-blocking chunks of <= 25 clips (tracks V4 top -> V3 -> V2 -> V1 -> A1..A4, J/L offsets with 4-frame audio crossfades, section markers, aeb:clip=<id> tags). Supports 'full' and incremental 'rebuild-changed' modes with timing verification. |
| [`ae_edit_audit`](#ae_edit_audit) | Read-Only | Audit an assembled After Effects edit composition against its CutPlan without rendering any frames (0 frames captured), checking timing drift (±1 frame), missing clips, and all 12 Edit QA rules. |
| [`ae_edit_color_continuity`](#ae_edit_color_continuity) | Mutating | Normalize shot-to-shot exposure and white balance to a hero shot's Lab color signature, apply an optional global look layer, and report adjacent shot-to-shot ΔE2000 jumps > 8. |
| [`ae_edit_audio_mix`](#ae_edit_audio_mix) | Mutating | Balance dialogue gain against target loudness (youtube -14, podcast -16, broadcast -23, cinema -24 LUFS), duck music under speech (-18 to -22 dB relative), apply 4-frame cut fades, and report predicted integrated loudness. |
| [`ae_edit_captions`](#ae_edit_captions) | Mutating | Build styled V4 caption layers inside per-aspect safe zones in After Effects from a CutPlan's remapped captions (subtitle Netflix-style, social 1–4 word safe-zone burn-in, or karaoke). |
| [`ae_edit_reframe`](#ae_edit_reframe) | Mutating | Smart-reframe an edit into vertical/square social aspect ratios (9:16, 1:1, 4:5), tracking each shot's smoothed saliency centroid with critically-damped pans, cut snaps, and safe-zone title/caption adjustments. |

### `media_ingest`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Media Intelligence & Analysis

Probe a folder or file list with ffprobe (codec, fps, VFR detection, duration, channels, color metadata), classify each asset (a_roll_candidate, b_roll, music, voiceover, sfx, still), update ~/.ae-bridge/media-index/, and optionally import into AE bins.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `folder` | `string` | No | Directory path to scan for media assets | - |
| `files` | `array` | No | Explicit array of media file paths to ingest | - |
| `recursive` | `boolean` | No | Recurse into subdirectories when scanning folder | `true` |
| `kinds` | `array` | No |  | `video,audio,image` |
| `importToAE` | `boolean` | No | Also import discovered files into organized After Effects bins | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |

### `media_index_get`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Media Intelligence & Analysis

Return the unified local media analysis index with per-file probe metadata and cached analysis artifact status (shots, transcript, music, loudness).

*No parameters required.*

### `media_cache_status`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Media Intelligence & Analysis

Inspect or clear the content-addressed media analysis cache (~/.ae-bridge/media-index/, default 5 GB LRU cap).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `action` | `"status" \| "clear"` | No |  | `status` |
| `cacheKey` | `string` | No | Optional specific cacheKey to clear when action='clear' | - |

### `media_analyze_shots`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Media Intelligence & Analysis

Detect shot boundaries (scdet/blackdetect/freezedetect), compute Laplacian sharpness, exposure, motion energy, 64-bit dHash, Lab color signature, smoothed saliency track, 3 cached thumbnails per shot, and 0–100 quality scores.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `files` | `array` | No | Specific video/image files to analyze | - |
| `indexAll` | `boolean` | No | Analyze every video/image file currently in the unified media index | `false` |
| `sensitivity` | `number` | No |  | `0.5` |
| `forceRefresh` | `boolean` | No |  | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |

### `media_contact_sheet`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Media Intelligence & Analysis

Generate a numbered contact sheet PNG from cached shot thumbnails (up to 24 shots per sheet, zero AE render) for multimodal agent semantic tagging.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `cacheKeys` | `array` | No | Optional list of cacheKeys to include (defaults to all analyzed shots) | - |
| `columns` | `integer` | No |  | `4` |
| `thumbWidth` | `integer` | No |  | `240` |
| `batchOffset` | `integer` | No |  | `0` |
| `includeImage` | `boolean` | No |  | `true` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |

### `media_tag_shots`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Media Intelligence & Analysis

Store semantic visual labels (subjects, action, setting, shotSize, mood, keywords, usable) on analyzed shots inside cached shots.json files.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `tags` | `array` | **Yes** |  | - |

### `media_transcribe`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Media Intelligence & Analysis

Transcribe speech with word-level timestamps via whisper.cpp (or parse SRT/VTT/whisper JSON) and run non-destructive filler, false-start, and long-pause speech clean-up analysis.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `file` | `string` | No | Path to audio/video/JSON/SRT/VTT file | - |
| `rawTranscript` | `string` | No | Inline SRT, VTT, or whisper JSON string | - |
| `language` | `string` | No |  | `en` |
| `model` | `"turbo" \| "small"` | No |  | `turbo` |
| `vocabulary` | `array` | No | Custom names or technical jargon prompt | - |
| `includeCleanup` | `boolean` | No | Include filler/false-start/pause removal suggestions | `true` |
| `fps` | `number` | No |  | `24` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |

### `media_analyze_music`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Media Intelligence & Analysis

Analyze a music track for BPM, Ellis dynamic-programming beat times, 4/4 or 3/4 downbeats, Foote novelty sections (intro/build/drop/break/outro), normalized per-beat energy curve, and hit points.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `file` | `string` | **Yes** | Path to music audio file (.wav natively or .mp3/.m4a via FFmpeg) | - |
| `bpmHint` | `number` | No | Optional approximate BPM prior | - |
| `forceRefresh` | `boolean` | No |  | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |

### `media_loudness`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Media Intelligence & Analysis

Measure integrated LUFS, loudness range (LRA), true peak (dBTP), and short-term loudness curve via native ITU-R BS.1770-4 (for WAV) or FFmpeg ebur128.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `file` | `string` | **Yes** | Path to audio or video file | - |
| `forceRefresh` | `boolean` | No |  | `false` |
| `confirm` | `boolean` | No | Required (confirm: true) after receiving explicit user consent whenever this call triggers rendering, preview capture, or media analysis. | - |

### `edit_plan_create`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Generate a versioned CutPlan (tracks V1–V4, A1–A4) using one of 6 deterministic editing strategies ('talkingHead', 'musicMontage', 'trailer', 'socialShort', 'interviewDoc', 'highlightReel') or an explicit CutPlan payload, save v1.json in ~/.ae-bridge/edits/, and run zero-render Edit QA.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `strategy` | `"talkingHead" \| "musicMontage" \| "trailer" \| "socialShort" \| "interviewDoc" \| "highlightReel"` | No |  | `highlightReel` |
| `name` | `string` | No | Human-readable edit name | - |
| `targetDuration` | `number` | No | Desired edit duration in seconds | - |
| `fps` | `number` | No |  | `24` |
| `aspect` | `"16:9" \| "2.39:1" \| "9:16" \| "1:1" \| "4:5"` | No |  | `16:9` |
| `tone` | `string` | No |  | - |
| `mustInclude` | `array` | No |  | - |
| `avoid` | `array` | No |  | - |
| `musicRef` | `string` | No |  | - |
| `voRef` | `string` | No |  | - |
| `titleText` | `string` | No |  | - |
| `subtitleText` | `string` | No |  | - |
| `openerTemplate` | `string` | No |  | - |
| `speakerName` | `string` | No |  | - |
| `speakerRole` | `string` | No |  | - |
| `shotsOverride` | `array` | No | Optional explicit ShotRecord[] instead of reading cached index | - |
| `musicOverride` | `any` | No | Optional explicit MusicAnalysisResult | - |
| `transcriptOverride` | `any` | No | Optional explicit TranscriptResult | - |
| `explicitPlan` | `object` | No | Optional explicit CutPlan object to persist directly | - |

### `edit_plan_get`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Auto-Editing Pipeline & Interchange

Retrieve a saved CutPlan JSON by planId and optional version number (defaults to latest version), plus its version history list.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `version` | `integer` | No |  | - |

### `edit_plan_update`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Apply one or more atomic patch operations (trim, slip, slide, ripple, swap, move, replace, lock, addTitle, addCaption, setTransition) to a CutPlan, persist a new immutable version, and re-run zero-render Edit QA.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `ops` | `array` | **Yes** | Ordered array of CutPlan patch operations | - |
| `summary` | `string` | No | Optional changelog summary for the new plan version | - |

### `edit_plan_diff`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Auto-Editing Pipeline & Interchange

Diff two saved versions of a CutPlan to inspect added, removed, and modified clip IDs (also used by rebuild-changed incremental AE assembly).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `fromVersion` | `integer` | No |  | - |
| `toVersion` | `integer` | No |  | - |

### `edit_plan_validate`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Auto-Editing Pipeline & Interchange

Run zero-render 12-rule Edit QA directly on a CutPlan (flash frames, jump cuts, dialogue gaps, music downbeat ending, 20s reuse, ASL bounds, caption CPS/lines, V3 TitleSpec rubric, black/frozen/low-quality shots, target duration, overlapping transitions).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `version` | `integer` | No |  | - |

### `edit_music_fit`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Auto-Editing Pipeline & Interchange

Plan bar-aligned music cuts or loops at downbeat/section boundaries with <= 1-beat crossfades so the music track fits targetDuration and lands cleanly on the final downbeat (pure data, zero audio render).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `musicRef` | `string` | No | File path of an analyzed music track in cache (omit to use first analyzed music track) | - |
| `musicAnalysis` | `any` | No | Optional inline MusicAnalysisResult object | - |
| `targetDuration` | `number` | **Yes** |  | - |

### `edit_export_interchange`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Export a CutPlan to pure-TypeScript NLE interchange formats: OpenTimelineIO (.otio for DaVinci Resolve), Premiere Pro XML (.xml xmeml v5), Final Cut Pro (.fcpxml 1.10), CMX3600 EDL (.edl), and SRT/VTT captions.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `version` | `integer` | No |  | - |
| `formats` | `array` | No |  | `otio,xmeml,fcpxml,edl` |
| `outputDir` | `string` | **Yes** | Destination directory (validated against AE_BRIDGE_ALLOWED_DIRS) | - |

### `edit_export_captions`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Export V4 captions from a CutPlan to .srt and/or .vtt subtitle files.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `version` | `integer` | No |  | - |
| `formats` | `array` | No |  | `srt,vtt` |
| `outputDir` | `string` | **Yes** |  | - |

### `ae_assemble_edit`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Assemble a CutPlan inside After Effects in non-blocking chunks of <= 25 clips (tracks V4 top -> V3 -> V2 -> V1 -> A1..A4, J/L offsets with 4-frame audio crossfades, section markers, aeb:clip=<id> tags). Supports 'full' and incremental 'rebuild-changed' modes with timing verification.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `version` | `integer` | No |  | - |
| `previousVersion` | `integer` | No | Base version to diff against in 'rebuild-changed' mode | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `compName` | `string` | No |  | - |
| `mode` | `"full" \| "rebuild-changed"` | No |  | `full` |

### `ae_edit_audit`

**Toolset**: `edit` · **Classification**: Read-Only · **Category**: Auto-Editing Pipeline & Interchange

Audit an assembled After Effects edit composition against its CutPlan without rendering any frames (0 frames captured), checking timing drift (±1 frame), missing clips, and all 12 Edit QA rules.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `planId` | `string` | No |  | - |
| `version` | `integer` | No |  | - |

### `ae_edit_color_continuity`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Normalize shot-to-shot exposure and white balance to a hero shot's Lab color signature, apply an optional global look layer, and report adjacent shot-to-shot ΔE2000 jumps > 8.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `heroShotId` | `string` | No |  | - |
| `look` | `string` | No | Optional global look preset name (e.g. 'cinematic', 'warmFilmic') | - |

### `ae_edit_audio_mix`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Balance dialogue gain against target loudness (youtube -14, podcast -16, broadcast -23, cinema -24 LUFS), duck music under speech (-18 to -22 dB relative), apply 4-frame cut fades, and report predicted integrated loudness.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `target` | `"youtube" \| "podcast" \| "broadcast" \| "cinema"` | No |  | `youtube` |

### `ae_edit_captions`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Build styled V4 caption layers inside per-aspect safe zones in After Effects from a CutPlan's remapped captions (subtitle Netflix-style, social 1–4 word safe-zone burn-in, or karaoke).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `style` | `"subtitle" \| "social" \| "karaoke"` | No |  | `subtitle` |
| `maxCharsPerLine` | `integer` | No |  | - |
| `maxLines` | `integer` | No |  | `2` |

### `ae_edit_reframe`

**Toolset**: `edit` · **Classification**: Mutating · **Category**: Auto-Editing Pipeline & Interchange

Smart-reframe an edit into vertical/square social aspect ratios (9:16, 1:1, 4:5), tracking each shot's smoothed saliency centroid with critically-damped pans, cut snaps, and safe-zone title/caption adjustments.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `planId` | `string` | **Yes** |  | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `aspects` | `array` | No |  | `9:16` |

---
