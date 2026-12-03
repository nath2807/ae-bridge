# AE Bridge Tools Reference

> Auto-generated directly from the `ae-bridge` tool registry (`server/src/tools/registry.ts` + `server/src/tools/toolsets.ts`).
> Do not edit manually — run `npm --prefix server run docs:tools` (or `npm --prefix server run docs`) to regenerate.

Complete reference for all **191 MCP tools** organized across **12 domain toolsets**:
- **Read-Only**: 53 tools
- **Mutating**: 124 tools
- **Mutating (Destructive)**: 14 tools

## Toolset Selection (`AE_BRIDGE_TOOLSETS`)

Control which toolsets are exposed to MCP clients via the `AE_BRIDGE_TOOLSETS` environment variable:

- **Default (unset)**: Enables the core toolset selection (`core, project, layers, text, shapes, effects, animation, render, qa`).
- **Custom subset**: Comma-separated list of toolset names, e.g. `AE_BRIDGE_TOOLSETS=core,project,layers,text,shapes,qa`.
- **All tools**: `AE_BRIDGE_TOOLSETS=all` enables every toolset.
- **Always enabled**: `list_toolsets` is always available regardless of active toolsets or legacy profile.
- **Legacy compatibility**: If `AE_BRIDGE_TOOLSETS` is unset and `AE_BRIDGE_PROFILE` (`minimal`, `standard`, `blender`, `full`) is set, `AE_BRIDGE_PROFILE` is honored. When both are set, `AE_BRIDGE_TOOLSETS` takes precedence.

## Toolset Overview

| Toolset | Default | Tools | Read-Only | Mutating | Destructive | Description |
|---|:---:|---:|---:|---:|---:|---|
| [`core`](#toolset-core) | Yes | 9 | 6 | 1 | 2 | Bridge connectivity diagnostics, tool discovery (list_toolsets, ae_search_tools, ae_list_profiles), batching, undo, and raw ExtendScript fallback. |
| [`project`](#toolset-project) | Yes | 40 | 13 | 22 | 5 | Project lifecycle, checkpoints, footage/asset management, compositions, social aspect-ratio variants, scene graph import/export, and Director workflows (brand kits, styles, storyboards, recipes). |
| [`layers`](#toolset-layers) | Yes | 15 | 1 | 12 | 2 | Solid/null layer creation, layer switches, transforms, stacking order, and timeline editing (trim, split, sequence, ripple delete, fit, EDL assembly). |
| [`text`](#toolset-text) | Yes | 12 | 3 | 9 | 0 | Text layers, title cards, lower thirds, text animators, audio transcription, and kinetic captions. |
| [`shapes`](#toolset-shapes) | Yes | 1 | 0 | 1 | 0 | Vector shape layers, parametric primitives, Bezier paths, shape operators, and layer masks. |
| [`effects`](#toolset-effects) | Yes | 17 | 4 | 11 | 2 | Native effects, Lumetri color grading, LUTs, cinematic look stacks, distortions, optical light effects, particle systems, procedural backgrounds, and compositing finish passes. |
| [`animation`](#toolset-animation) | Yes | 22 | 5 | 16 | 1 | Property introspection, keyframes, expressions, motion presets, easing curves, layer staggering, expression controls/rigs, transitions, and time remapping/speed ramping. |
| [`3D`](#toolset-3d) | Opt-in | 20 | 1 | 19 | 0 | 3D renderers, layer extrusion, PBR materials, 3D model import, 3D primitives, cameras/rigs/DoF, lighting rigs, environment lights, and preset 3D scenes. |
| [`render`](#toolset-render) | Yes | 17 | 4 | 12 | 1 | AME/Render Queue rendering, non-blocking headless aerender jobs, frame/GIF export, draft/final quality presets, Essential Graphics, MOGRTs, and CSV batch versioning. |
| [`audio`](#toolset-audio) | Opt-in | 8 | 0 | 8 | 0 | Audio gain, fades, dialogue ducking, audio-to-keyframes, composition/layer markers, beat detection, and audio-reactive visualizers. |
| [`qa`](#toolset-qa) | Yes | 13 | 11 | 2 | 0 | Automated QA diagnostics, bounding boxes, timeline summaries, preview frames/contact sheets, computer vision optical metrics, and reference palette matching. |
| [`blender`](#toolset-blender) | Opt-in | 17 | 5 | 11 | 1 | Headless Blender photoreal 3D rendering, SceneSpec validation, Poly Haven HDRIs, and Blender-to-AE depth/camera synchronization. |

---

## Toolset: `core`

**Core & Bridge** — Bridge connectivity diagnostics, tool discovery (list_toolsets, ae_search_tools, ae_list_profiles), batching, undo, and raw ExtendScript fallback.

**Default Enabled**: Yes · **Tools**: 9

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

---

## Toolset: `project`

**Project, Comps & Media** — Project lifecycle, checkpoints, footage/asset management, compositions, social aspect-ratio variants, scene graph import/export, and Director workflows (brand kits, styles, storyboards, recipes).

**Default Enabled**: Yes · **Tools**: 40

| Tool | Classification | Description |
|---|---|---|
| [`ae_create_comp`](#ae_create_comp) | Mutating | Create a new composition in After Effects with custom dimensions, duration, and frame rate. |
| [`ae_list_comps`](#ae_list_comps) | Read-Only | List all compositions in the current After Effects project with their dimensions and layer counts. |
| [`ae_get_comp`](#ae_get_comp) | Read-Only | Get detailed composition settings, dimensions, frame rate, and summaries of all layers. |
| [`ae_update_comp`](#ae_update_comp) | Mutating | Update settings of an existing composition such as dimensions, duration, frame rate, or work area. |
| [`ae_open_comp`](#ae_open_comp) | Mutating | Open a composition in the active After Effects viewer panel. |
| [`ae_precompose`](#ae_precompose) | Mutating | Precompose selected layers into a new nested composition within After Effects. |
| [`ae_duplicate_comp`](#ae_duplicate_comp) | Mutating | Duplicate an existing composition in the project with an optional new name. |
| [`ae_delete_item`](#ae_delete_item) | Mutating (Destructive) | Delete a project item (composition, footage, or folder) from After Effects by its item ID. |
| [`ae_import_files`](#ae_import_files) | Mutating | Import one or more media files (video, audio, image, image sequence) into the After Effects project. |
| [`ae_import_folder`](#ae_import_folder) | Mutating | Import all supported media files from a local directory into a dedicated After Effects project bin folder. |
| [`ae_list_footage`](#ae_list_footage) | Read-Only | List all footage, media assets, and solids currently in the After Effects project with resolution, duration, and file paths. |
| [`ae_interpret_footage`](#ae_interpret_footage) | Mutating | Modify footage interpretation settings including frame rate conforming, alpha mode, and looping. |
| [`ae_replace_footage`](#ae_replace_footage) | Mutating | Replace a footage item's source file with a new file path while preserving all timeline uses and layer edits. |
| [`ae_create_comp_from_footage`](#ae_create_comp_from_footage) | Mutating | Create a new composition from one or multiple footage items, optionally sequencing them sequentially. |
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
| [`ae_export_scene_graph`](#ae_export_scene_graph) | Read-Only | Export an entire After Effects composition into a clean, portable JSON scene graph (comp settings, layer stack, types, transforms, text styles, solids, effects, and parenting relationships). |
| [`ae_apply_scene_graph`](#ae_apply_scene_graph) | Mutating | Construct or reconstruct a composition from a portable JSON scene graph schema inside a single undo group. |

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

Get detailed composition settings, dimensions, frame rate, and summaries of all layers.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_update_comp`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Update settings of an existing composition such as dimensions, duration, frame rate, or work area.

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

### `ae_open_comp`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Open a composition in the active After Effects viewer panel.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_precompose`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Compositions

Precompose selected layers into a new nested composition within After Effects.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | List of layer references to precompose | - |
| `name` | `string` | **Yes** | Name of the new precomposition | - |
| `moveAllAttributes` | `boolean` | No | Move all attributes into new comp (default true) | `true` |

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

Replace a footage item's source file with a new file path while preserving all timeline uses and layer edits.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemId` | `integer` | **Yes** | Project item ID of the footage to replace | - |
| `newPath` | `string` | **Yes** | Absolute path to the replacement file | - |

### `ae_create_comp_from_footage`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Footage & Media

Create a new composition from one or multiple footage items, optionally sequencing them sequentially.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemIds` | `array` | **Yes** | Array of project footage item IDs to add to the new comp | - |
| `name` | `string` | No | Composition name (defaults to first footage item name + ' Comp') | - |
| `sequence` | `boolean` | No | Whether to sequence layers back-to-back in timeline order | `false` |
| `useFootageSettings` | `boolean` | No | Whether to inherit composition dimensions and framerate from the lead footage | `true` |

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

Export an entire After Effects composition into a clean, portable JSON scene graph (comp settings, layer stack, types, transforms, text styles, solids, effects, and parenting relationships).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_apply_scene_graph`

**Toolset**: `project` · **Classification**: Mutating · **Category**: Scene Graph Architecture

Construct or reconstruct a composition from a portable JSON scene graph schema inside a single undo group.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `scene` | `object` | **Yes** | Scene graph payload describing the composition and its layers | - |

---

## Toolset: `layers`

**Layers & Timeline Editing** — Solid/null layer creation, layer switches, transforms, stacking order, and timeline editing (trim, split, sequence, ripple delete, fit, EDL assembly).

**Default Enabled**: Yes · **Tools**: 15

| Tool | Classification | Description |
|---|---|---|
| [`ae_add_solid`](#ae_add_solid) | Mutating | Add a colored solid or adjustment layer to a composition. |
| [`ae_add_null`](#ae_add_null) | Mutating | Add a null object layer to a composition for parenting, rigging, and motion control. |
| [`ae_list_layers`](#ae_list_layers) | Read-Only | List all layers in a composition with summaries of their types, switches, timing, and parent hierarchy. |
| [`ae_update_layer`](#ae_update_layer) | Mutating | Update layer properties including switches, timing, blend mode, label color, and parent link. |
| [`ae_set_transform`](#ae_set_transform) | Mutating | Set static transform values (anchorPoint, position, scale, rotation, opacity) on a layer. |
| [`ae_duplicate_layer`](#ae_duplicate_layer) | Mutating | Duplicate an existing layer within a composition. |
| [`ae_delete_layer`](#ae_delete_layer) | Mutating (Destructive) | Delete a layer from a composition. |
| [`ae_reorder_layer`](#ae_reorder_layer) | Mutating | Change the stacking order index of a layer in a composition. |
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

List all layers in a composition with summaries of their types, switches, timing, and parent hierarchy.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_update_layer`

**Toolset**: `layers` · **Classification**: Mutating · **Category**: Layers & Transform

Update layer properties including switches, timing, blend mode, label color, and parent link.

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
| `inPoint` | `number` | No | Layer in-point time in seconds | - |
| `outPoint` | `number` | No | Layer out-point time in seconds | - |
| `startTime` | `number` | No | Layer start time in seconds | - |
| `parent` | `object \| null` | No | Parent layer reference, or null to unparent | - |
| `blendMode` | `string` | No | Layer blending mode ('normal', 'add', 'screen', 'multiply', 'overlay', 'softLight', etc.) | - |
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

**Default Enabled**: Yes · **Tools**: 1

| Tool | Classification | Description |
|---|---|---|
| [`ae_add_shape`](#ae_add_shape) | Mutating | Add a parametric shape layer (rectangle, ellipse, star, or polygon) with optional fill, stroke, and roundness. |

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

---

## Toolset: `effects`

**Effects, Color & Finishing** — Native effects, Lumetri color grading, LUTs, cinematic look stacks, distortions, optical light effects, particle systems, procedural backgrounds, and compositing finish passes.

**Default Enabled**: Yes · **Tools**: 17

| Tool | Classification | Description |
|---|---|---|
| [`ae_list_installed_effects`](#ae_list_installed_effects) | Read-Only | List all installed After Effects plugins and effects with display names, matchNames, and categories. |
| [`ae_add_effect`](#ae_add_effect) | Mutating | Add an effect to a layer in After Effects and optionally initialize its property values. |
| [`ae_set_effect_property`](#ae_set_effect_property) | Mutating | Set the value of an effect parameter on a layer (supports numbers, arrays, booleans, and colors). |
| [`ae_list_layer_effects`](#ae_list_layer_effects) | Read-Only | List all effects applied to a layer including their enabled state and current parameter values. |
| [`ae_remove_effect`](#ae_remove_effect) | Mutating (Destructive) | Remove an effect from a layer by name or 1-based index. |
| [`ae_color_grade`](#ae_color_grade) | Mutating | Apply cinematic Lumetri color grading parameters (exposure, contrast, highlights, shadows, saturation, temperature, tint, vibrance) to any clip or adjustment layer. |
| [`ae_apply_lut`](#ae_apply_lut) | Mutating | Load and apply a 3D LUT (.cube, .3dl, .look) file to a layer using After Effects' native Apply Color LUT effect. |
| [`ae_add_adjustment_grade`](#ae_add_adjustment_grade) | Mutating | Add a master adjustment layer on top of the composition with a curated cinematic color look preset. |
| [`ae_apply_look`](#ae_apply_look) | Mutating | Apply a polished stylistic look or film emulation effect stack to a layer, or across the whole composition as a top adjustment layer ('filmGrain', 'vignette', 'chromaticAberration', 'vhs', 'glitch', 'neonGlow', 'dreamy', 'lightLeak', 'filmBurn', 'halftone', 'posterizeTime', 'scanlines', 'bloom', 'cinemaBars'). |
| [`ae_list_looks`](#ae_list_looks) | Read-Only | List all available stylistic visual looks, film emulations, descriptions, and the effects used by each stack. |
| [`ae_add_particles`](#ae_add_particles) | Mutating | Generate a procedural particle system solid layer using CC Particle World / Systems II (or Trapcode Particular if installed and requested). Presets: 'dust', 'sparks', 'snow', 'rain', 'bokeh', 'embers', 'confetti', 'magicTrail', 'explosion', 'starfield'. |
| [`ae_list_particle_presets`](#ae_list_particle_presets) | Read-Only | List all available particle presets with physics descriptions, particle types, and recommended usage. |
| [`ae_create_background`](#ae_create_background) | Mutating | Generate an animated procedural motion graphic background layer ('gradient', 'radialGlow', 'fractalClouds', 'liquid', 'grid', 'stripes', 'noiseTexture', 'aurora') placed at the bottom of the layer stack. |
| [`ae_apply_distortion`](#ae_apply_distortion) | Mutating | Apply animated optical warping, liquid displacement, wave ripples, twirls, shatter, or mosaic pixelation to a layer ('waveWarp', 'turbulent', 'ripple', 'bulge', 'twirl', 'heatHaze', 'liquify-style displace', 'shatter', 'pixelate'). |
| [`ae_add_light_effect`](#ae_add_light_effect) | Mutating | Add cinematic volumetric light rays, optical lens flares, metallic light sweeps, god rays, or radial shines ('lightRays', 'lensFlare', 'lightSweep', 'godRays', 'shine'). |
| [`ae_finish_pass`](#ae_finish_pass) | Mutating | Apply a high-end compositing finishing pass on top of a composition in a toggleable 'FINISH' group (depth haze, light wrap, bloom & glow, chromatic aberration, film grain matched to resolution, vignette, color grade matching style palette, optional halation and anamorphic streak flare, foreground dust particles and background atmosphere). |
| [`ae_remove_finish_pass`](#ae_remove_finish_pass) | Mutating (Destructive) | Remove all finishing pass adjustment layers, particles, and controllers from a composition. |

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

Set the value of an effect parameter on a layer (supports numbers, arrays, booleans, and colors).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `effect` | `string \| number` | **Yes** | Effect display name, matchName, or 1-based index | - |
| `property` | `string` | **Yes** | Property name on the effect (e.g. 'Blurriness' or 'Color') | - |
| `value` | `number \| string \| boolean \| array` | **Yes** | Value to assign (scalar, array, or hex color) | - |

### `ae_list_layer_effects`

**Toolset**: `effects` · **Classification**: Read-Only · **Category**: Effects

List all effects applied to a layer including their enabled state and current parameter values.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |

### `ae_remove_effect`

**Toolset**: `effects` · **Classification**: Mutating (Destructive) · **Category**: Effects

Remove an effect from a layer by name or 1-based index.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `effect` | `string \| number` | **Yes** | Effect name, matchName, or 1-based index to remove | - |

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

---

## Toolset: `animation`

**Animation, Motion & Rigs** — Property introspection, keyframes, expressions, motion presets, easing curves, layer staggering, expression controls/rigs, transitions, and time remapping/speed ramping.

**Default Enabled**: Yes · **Tools**: 22

| Tool | Classification | Description |
|---|---|---|
| [`ae_list_properties`](#ae_list_properties) | Read-Only | List animatable properties and groups of a layer in After Effects up to a given depth. |
| [`ae_get_property`](#ae_get_property) | Read-Only | Get detailed information, current value, keyframe list, and expression for a property. |
| [`ae_set_property`](#ae_set_property) | Mutating | Set the static value of an After Effects property (number, array, hex color, boolean, or string). |
| [`ae_add_keyframes`](#ae_add_keyframes) | Mutating | Add or update keyframes on a property with professional easing curves (linear, easeIn, easeOut, easyEase, hold, bezier). |
| [`ae_remove_keyframes`](#ae_remove_keyframes) | Mutating (Destructive) | Remove keyframes from an After Effects property by times or clear all keyframes. |
| [`ae_set_expression`](#ae_set_expression) | Mutating | Set or remove an expression on an After Effects property. Pass an empty string to remove. |
| [`ae_animate`](#ae_animate) | Mutating | Apply quick professional motion presets ('fadeIn', 'fadeOut', 'slideInLeft', 'slideInRight', 'slideInUp', 'slideInDown', 'scalePop', 'spinIn', 'blurIn', 'typewriter') with snappy ease-out curves. |
| [`ae_describe_property_tree`](#ae_describe_property_tree) | Read-Only | Deeply inspect and introspect a layer's entire property hierarchy: match names, types, current values, expressions, keyframe counts, modification states, and property paths. |
| [`ae_add_transition`](#ae_add_transition) | Mutating | Add a smooth, high-impact motion graphic transition between two overlapping or adjacent layers in a composition. |
| [`ae_list_transitions`](#ae_list_transitions) | Read-Only | List all available video transition types with categories and animation descriptions. |
| [`ae_set_speed`](#ae_set_speed) | Mutating | Change layer playback speed percentage using stretch (e.g. 100 for normal, 200 for 2x fast-motion, 50 for slow-motion, -100 for reverse). |
| [`ae_enable_time_remap`](#ae_enable_time_remap) | Mutating | Enable time remapping on a layer to allow non-linear retiming, freeze frames, and variable speed ramps. |
| [`ae_speed_ramp`](#ae_speed_ramp) | Mutating | Apply a smooth multi-point speed ramp curve (e.g. fast-to-slow-to-fast) using time remapping with bezier easing. |
| [`ae_freeze_frame`](#ae_freeze_frame) | Mutating | Freeze video playback at a specific timestamp using a hold time-remapping keyframe. |
| [`ae_set_frame_blending`](#ae_set_frame_blending) | Mutating | Configure frame blending on a retimed or stretched layer for ultra-smooth optical flow or frame mix interpolation. |
| [`ae_add_expression_control`](#ae_add_expression_control) | Mutating | Add an expression control effect to a layer ('slider', 'angle', 'checkbox', 'color', 'point', 'point3d', 'layer', 'dropdown') to drive dynamic rigs and parameters. |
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

Get detailed information, current value, keyframe list, and expression for a property.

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

Add or update keyframes on a property with professional easing curves (linear, easeIn, easeOut, easyEase, hold, bezier).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path (e.g. ['Transform', 'Position'] or 'scale') | - |
| `keyframes` | `array` | **Yes** | List of keyframes to set with time, value, and optional easing parameters | - |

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

Set or remove an expression on an After Effects property. Pass an empty string to remove.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer | - |
| `path` | `string \| array` | **Yes** | Property path | - |
| `expression` | `string` | **Yes** | Expression script string to assign, or empty string to disable and remove | - |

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

Add an expression control effect to a layer ('slider', 'angle', 'checkbox', 'color', 'point', 'point3d', 'layer', 'dropdown') to drive dynamic rigs and parameters.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to receive the expression control | - |
| `type` | `"slider" \| "angle" \| "checkbox" \| "color" \| "point" \| "point3d" \| "layer" \| "dropdown"` | **Yes** | Type of expression control | - |
| `name` | `string` | **Yes** | User-facing label/name of the control | - |
| `value` | `number \| boolean \| string \| array` | No | Initial control value | - |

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

**Default Enabled**: No (opt-in via `AE_BRIDGE_TOOLSETS`) · **Tools**: 20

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
| [`ae_camera_rig`](#ae_camera_rig) | Mutating | Build a professional cinematography camera rig in a composition (creates camera if missing, attached to a 3D null controller for orbital and dolly maneuvers). |
| [`ae_camera_move`](#ae_camera_move) | Mutating | Execute an authored 3D camera cinematic move ('orbit', 'orbitHalf', 'dollyIn', 'dollyOut', 'truckLeft', 'truckRight', 'craneUp', 'craneDown', 'pushIn', 'flyThrough', 'spiral', 'parallaxDrift', 'dutchRoll', 'whipTo'). |
| [`ae_camera_look_at`](#ae_camera_look_at) | Mutating | Dynamically bind camera Point of Interest (look-at target) to a 3D layer using an automated expression link. |
| [`ae_set_depth_of_field`](#ae_set_depth_of_field) | Mutating | Configure camera optical depth of field (DoF), aperture, blur level, and optional dynamic focal tracking to a subject layer. |
| [`ae_add_camera_shake`](#ae_add_camera_shake) | Mutating | Add organic handheld camera shake or action tremor using a continuous procedural expression on the camera rig. |
| [`ae_setup_lighting`](#ae_setup_lighting) | Mutating | Deploy a complete 3D lighting rig preset ('threePoint', 'dramatic', 'neon', 'studio', 'sunset', 'moody', 'soft') with configured key, fill, rim lights and shadow parameters. |
| [`ae_set_light`](#ae_set_light) | Mutating | Fine-tune light parameters (intensity, color, cone angle, cone feather, shadows, shadow darkness, shadow diffusion) on any light layer. |
| [`ae_add_environment_light`](#ae_add_environment_light) | Mutating | Add an Image-Based Lighting (IBL) Environment Light to illuminate 3D models and extruded objects with HDR reflections (After Effects 2024+ Advanced 3D). |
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

Add an Image-Based Lighting (IBL) Environment Light to illuminate 3D models and extruded objects with HDR reflections (After Effects 2024+ Advanced 3D).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `hdriItemId` | `integer` | No | Optional project item ID of an HDRI or EXR panorama footage item | - |
| `intensity` | `number` | No | Environment lighting emission intensity percentage | `100` |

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

**Default Enabled**: Yes · **Tools**: 17

| Tool | Classification | Description |
|---|---|---|
| [`ae_list_output_templates`](#ae_list_output_templates) | Read-Only | List all available After Effects Render Settings and Output Module templates, along with mapped export presets. |
| [`ae_render`](#ae_render) | Mutating | Render a composition via Adobe Media Encoder (mode='ame', non-blocking) or directly within After Effects (mode='ae', blocking, long timeout). Presets: 'mp4High', 'mp4Web', 'prores422', 'proresProxy', 'prores4444Alpha', 'pngSequence', 'pngAlphaSequence', 'wav'. Default output folder: <Videos>/ae-bridge-renders. |
| [`ae_render_status`](#ae_render_status) | Read-Only | Check status of a rendered or rendering file on disk (existence, file size, growth detection, and last modified timestamp). Useful for monitoring AME renders. |
| [`ae_batch_render`](#ae_batch_render) | Mutating | Queue multiple compositions in batch for rendering with individual preset mappings. |
| [`ae_render_job_start`](#ae_render_job_start) | Mutating | Launch a background headless aerender CLI job without blocking After Effects or the AI session. Tracks frame-by-frame progress in $AE_BRIDGE_HOME/render_jobs.json. |
| [`ae_render_job_status`](#ae_render_job_status) | Read-Only | Query the live status, frame progress, percent completion, elapsed time, and log output of an aerender background job. |
| [`ae_render_job_cancel`](#ae_render_job_cancel) | Mutating (Destructive) | Cancel and terminate an active aerender background process. |
| [`ae_render_job_list`](#ae_render_job_list) | Read-Only | List all tracked background aerender jobs with their status, progress, and output paths. |
| [`ae_export_frame`](#ae_export_frame) | Mutating | Export a high-resolution still frame as PNG or JPG to disk and return as MCP image. |
| [`ae_export_gif`](#ae_export_gif) | Mutating | Export a sequence of frames from a composition and compile an animated GIF (or PNG sequence with instructions if animated GIF encoding is unsupported). |
| [`ae_add_to_essential_graphics`](#ae_add_to_essential_graphics) | Mutating | Add a property (source text, color, slider, position, scale, opacity) from a layer into the composition's Essential Graphics panel for template packaging. |
| [`ae_export_mogrt`](#ae_export_mogrt) | Mutating | Export a composition packaged with Essential Graphics controls as a Motion Graphics Template (.mogrt) for Premiere Pro. |
| [`ae_replace_text_batch`](#ae_replace_text_batch) | Mutating | Perform atomic batch text replacement across multiple text layers within a composition in a single operation. |
| [`ae_generate_versions`](#ae_generate_versions) | Mutating | Data-driven versioning: duplicate a master composition per row, apply text and color overrides, organize into a 'Versions' folder, and optionally queue all versions for rendering. |
| [`ae_render_mogrt`](#ae_render_mogrt) | Mutating | Package and export a composition containing Essential Graphics controls into a Motion Graphics Template (.mogrt) file for Premiere Pro. |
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
| `mode` | `"ae" \| "ame" \| "aerender"` | No | Render engine: 'ame' (queues in Adobe Media Encoder, non-blocking), 'ae' (direct in-AE blocking render), or 'aerender' (background headless CLI render job) | `ame` |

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
| `mode` | `"ae" \| "ame"` | No | Render engine ('ame' recommended for batches) | `ame` |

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

### `ae_render_job_status`

**Toolset**: `render` · **Classification**: Read-Only · **Category**: Rendering & Export

Query the live status, frame progress, percent completion, elapsed time, and log output of an aerender background job.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `jobId` | `string` | **Yes** | ID of the render job to query | - |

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

### `ae_export_gif`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Rendering & Export

Export a sequence of frames from a composition and compile an animated GIF (or PNG sequence with instructions if animated GIF encoding is unsupported).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `fps` | `integer` | No | Frames per second for GIF (default 15) | `15` |
| `width` | `integer` | No | Width in pixels for GIF (default 720) | `720` |
| `outputPath` | `string` | No | Destination .gif path. Default <Videos>/ae-bridge-renders/<comp>.gif | - |

### `ae_add_to_essential_graphics`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Add a property (source text, color, slider, position, scale, opacity) from a layer into the composition's Essential Graphics panel for template packaging.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer containing the property | - |
| `path` | `string \| array` | **Yes** | Path to animatable property (e.g. ['Text', 'Source Text'] or 'opacity') | - |
| `label` | `string` | No | Display label in Essential Graphics panel (defaults to property name) | - |

### `ae_export_mogrt`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Export a composition packaged with Essential Graphics controls as a Motion Graphics Template (.mogrt) for Premiere Pro.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `outputPath` | `string` | No | Target .mogrt file path. Defaults to <Videos>/ae-bridge-renders/<compName>.mogrt | - |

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

### `ae_render_mogrt`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Package and export a composition containing Essential Graphics controls into a Motion Graphics Template (.mogrt) file for Premiere Pro.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `outputPath` | `string` | No | Destination .mogrt file path. Defaults to <Videos>/ae-bridge-renders/<compName>.mogrt | - |

### `ae_batch_csv_replace`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Essential Graphics & Templates

Data-driven video generation: parse a CSV table (string or file path), duplicate a master composition per row with text and color overrides, and optionally queue all variants for rendering.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `csvData` | `string` | **Yes** | Raw CSV content or local .csv file path containing data columns | - |
| `suffixColumn` | `string` | No | Column name to use for comp name suffixing (default 'id') | `id` |
| `render` | `object` | No | Optional rendering configuration to queue all versions | - |

### `ae_set_quality_mode`

**Toolset**: `render` · **Classification**: Mutating · **Category**: Render Quality & Standards

Switch After Effects render quality mode between 'draft' (8bpc, 1/2 resolution factor, motion blur disabled for fast responsive scrubbing) and 'final' (32bpc or 16bpc deep color, linear blending enabled, motion blur enabled for comp + animated layers, 180 shutter angle, -90 shutter phase, 16 samples per frame, full resolution, Advanced 3D renderer).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `mode` | `"draft" \| "final"` | **Yes** | Quality tier mode: 'draft' for fast editing previews, 'final' for master broadcast fidelity | - |

---

## Toolset: `audio`

**Audio & Markers** — Audio gain, fades, dialogue ducking, audio-to-keyframes, composition/layer markers, beat detection, and audio-reactive visualizers.

**Default Enabled**: No (opt-in via `AE_BRIDGE_TOOLSETS`) · **Tools**: 8

| Tool | Classification | Description |
|---|---|---|
| [`ae_set_audio_level`](#ae_set_audio_level) | Mutating | Set a layer's static audio gain/volume level in decibels (0 dB = unity gain, -12 dB = background bed, -48 dB = muted). |
| [`ae_fade_audio`](#ae_fade_audio) | Mutating | Apply smooth audio fade-in and/or fade-out ramps to a layer using -48 dB threshold keyframes. |
| [`ae_duck_audio`](#ae_duck_audio) | Mutating | Automatically duck background music volume while a dialogue, narration, or voiceover layer is actively speaking. |
| [`ae_audio_to_keyframes`](#ae_audio_to_keyframes) | Mutating | Convert audio amplitude waveform into animated keyframe slider values (Both Channels, Left, Right) for audio-reactive motion graphics. |
| [`ae_add_markers`](#ae_add_markers) | Mutating | Add timeline or beat markers to a composition or specific layer with custom labels and durations. |
| [`ae_cut_to_markers`](#ae_cut_to_markers) | Mutating | Automatically snap and sequence an array of video clips to composition markers (rhythm/beat synchronization). |
| [`ae_add_audio_visualizer`](#ae_add_audio_visualizer) | Mutating | Generate an animated reactive audio visualizer ('spectrum', 'waveform', or 'circularSpectrum') synchronized to an audio or video track. |
| [`ae_detect_beats`](#ae_detect_beats) | Mutating | Perform volume peak detection and rhythmic beat analysis on an audio track. Estimates BPM, extracts beat timestamps using adaptive standard-deviation thresholding, and optionally creates After Effects comp markers on every detected beat. |

### `ae_set_audio_level`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Set a layer's static audio gain/volume level in decibels (0 dB = unity gain, -12 dB = background bed, -48 dB = muted).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target audio or video layer | - |
| `db` | `number` | **Yes** | Audio level in decibels (dB) | - |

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

Add timeline or beat markers to a composition or specific layer with custom labels and durations.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | No | Target layer (if omitted, markers are added to the composition timeline) | - |
| `markers` | `array` | **Yes** | List of markers to create | - |

### `ae_cut_to_markers`

**Toolset**: `audio` · **Classification**: Mutating · **Category**: Audio Management

Automatically snap and sequence an array of video clips to composition markers (rhythm/beat synchronization).

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRefs` | `array` | **Yes** | Ordered array of video clip layers to snap to comp beat markers | - |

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

**Default Enabled**: Yes · **Tools**: 13

| Tool | Classification | Description |
|---|---|---|
| [`ae_preview_frame`](#ae_preview_frame) | Read-Only | Capture and inspect a rendered frame from After Effects at a specific time (or current playhead). Returns visual image content along with composition dimensions. |
| [`ae_contact_sheet`](#ae_contact_sheet) | Read-Only | Render multiple frames evenly across the composition (or work area) and combine them into a single contact sheet grid image with time stamps for visual QA. |
| [`ae_preview_layer_isolated`](#ae_preview_layer_isolated) | Read-Only | Temporarily solo a single layer, render a preview frame, and cleanly restore all layer solo switches. Useful for inspecting titles, masks, shapes or particle elements in isolation. |
| [`ae_set_preview_time`](#ae_set_preview_time) | Mutating | Move the After Effects composition timeline playhead (current time) to a specific time in seconds. |
| [`ae_get_layer_bounds`](#ae_get_layer_bounds) | Read-Only | Calculate composition-space 2D bounding boxes (left, top, right, bottom, width, height) and opacity for all visible/active layers at a specific time (or current playhead). 3D layers are flagged with approximate bounding box. |
| [`ae_qa_check`](#ae_qa_check) | Read-Only | Run an automated quality assurance inspection across a composition: checks for title-safe violations (10% margins), off-screen or clipped typography, overlapping text layers, broken expressions, missing footage assets, disabled effects, wasted 0-opacity layers, out-of-bounds keyframes, rapid flicker (<4 frames), tiny text (<24px at 1080p), low contrast (<3:1), and static openings. Returns a structured report with severity, category, and actionable suggested fixes. |
| [`ae_timeline_summary`](#ae_timeline_summary) | Read-Only | Generate a structured, human-readable timeline summary of the composition: layers in stacking order with their in/out times, layer types, 3D status, keyframed properties and ranges, active effects, and expressions. Provides a quick mental model of the entire composition. |
| [`ae_preview_clip`](#ae_preview_clip) | Read-Only | Sample a specific footage item or video asset across its full duration, producing a multi-frame contact sheet grid labeled with timestamps. |
| [`ae_analyze_reference`](#ae_analyze_reference) | Read-Only | Analyze a reference image: extracts dominant 6-color palette via k-means clustering, computes average luminance, contrast, saturation, and warm/cool bias, recommends the closest matching built-in style, and generates a ready-to-use custom style JSON. |
| [`ae_compare_to_reference`](#ae_compare_to_reference) | Read-Only | Create a side-by-side composite comparison between a reference image and the current composition render at a given timestamp. Returns visual comparison file for agent review. |
| [`ae_create_style_from_reference`](#ae_create_style_from_reference) | Mutating | Analyze a reference image and author a new persistent style JSON in the /styles directory conforming to the style schema. |
| [`ae_measure_frame`](#ae_measure_frame) | Read-Only | Perform optical computer vision analysis on a rendered composition frame: mean brightness, RMS contrast, perceptual blur detection, clipping percentages, and dominant colors. |
| [`ae_measure_comp`](#ae_measure_comp) | Read-Only | Evaluate temporal optical stability and dynamic range across multiple sample times of a composition, flagging flicker, clipped frames, and contrast drops. |

### `ae_preview_frame`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Vision & Preview

Capture and inspect a rendered frame from After Effects at a specific time (or current playhead). Returns visual image content along with composition dimensions.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `time` | `number` | No | Time in seconds to preview. If omitted, uses current comp playhead time | - |
| `maxWidth` | `integer` | No | Maximum image width in pixels for the preview (default 960) | `960` |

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

### `ae_preview_layer_isolated`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Vision & Preview

Temporarily solo a single layer, render a preview frame, and cleanly restore all layer solo switches. Useful for inspecting titles, masks, shapes or particle elements in isolation.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `layerRef` | `object` | **Yes** | Target layer to isolate and preview | - |
| `time` | `number` | No | Time in seconds to preview. If omitted, uses current comp playhead time | - |
| `maxWidth` | `integer` | No | Maximum image width in pixels (default 960) | `960` |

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

Run an automated quality assurance inspection across a composition: checks for title-safe violations (10% margins), off-screen or clipped typography, overlapping text layers, broken expressions, missing footage assets, disabled effects, wasted 0-opacity layers, out-of-bounds keyframes, rapid flicker (<4 frames), tiny text (<24px at 1080p), low contrast (<3:1), and static openings. Returns a structured report with severity, category, and actionable suggested fixes.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `checkTimes` | `integer \| array` | No | Sample times for layout and collision checks (defaults to 5 evenly spaced sample points) | - |
| `includePreview` | `boolean` | No | If true, captures a rendered preview frame of the composition and includes it as an MCP image payload alongside the QA report | - |

### `ae_timeline_summary`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Quality Assurance (QA)

Generate a structured, human-readable timeline summary of the composition: layers in stacking order with their in/out times, layer types, 3D status, keyframed properties and ranges, active effects, and expressions. Provides a quick mental model of the entire composition.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |

### `ae_preview_clip`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Asset & Beat Analysis

Sample a specific footage item or video asset across its full duration, producing a multi-frame contact sheet grid labeled with timestamps.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `itemId` | `integer` | **Yes** | Project item ID of the video or footage asset | - |
| `count` | `integer` | No | Number of frames to sample evenly across duration (default 6) | `6` |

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

### `ae_measure_comp`

**Toolset**: `qa` · **Classification**: Read-Only · **Category**: Computer Vision & Quality

Evaluate temporal optical stability and dynamic range across multiple sample times of a composition, flagging flicker, clipped frames, and contrast drops.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `sampleCount` | `integer` | No | Number of sample points across composition duration (default 5) | `5` |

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
| [`ae_import_blender_render`](#ae_import_blender_render) | Mutating | Import an exported Blender 3D render sequence (color pass + optional depth pass) into After Effects, sync camera trajectory keyframes from camera.json, and bind 3D tracking nulls. |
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

### `blender_render`

**Toolset**: `blender` · **Classification**: Mutating · **Category**: Blender 3D Photoreal Engine

Dispatch an asynchronous photoreal Blender 3D render job. Returns immediately with jobId for non-blocking monitoring.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `spec` | `object` | **Yes** | Complete SceneSpec definition | - |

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

Import an exported Blender 3D render sequence (color pass + optional depth pass) into After Effects, sync camera trajectory keyframes from camera.json, and bind 3D tracking nulls.

| Parameter | Type | Required | Description | Default |
|---|---|---|---|---|
| `jobId` | `string` | No | Blender job ID to import from | - |
| `folder` | `string` | No | Direct output directory containing color/ and camera.json | - |
| `compRef` | `object` | No | Reference to a composition (by ID or name). If omitted, the active composition is used. | - |
| `fps` | `number` | No | Playback frame rate conforming | - |
| `addDepthPass` | `boolean` | No | Whether to import and link the normalized Z-depth pass | `true` |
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
