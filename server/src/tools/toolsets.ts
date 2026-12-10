import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getToolCatalog } from "./registry.js";
import { hasPanelCapability } from "../bridge.js";
import {
  augmentRenderConsentSchema,
  checkRenderConsent,
  isPotentiallyRenderGatedTool
} from "../safety/renderConsent.js";
import {
  PROFILE_DEFINITIONS,
  isToolAllowedInProfile,
  type ProfileName
} from "./profiles.js";

export const TOOLSET_NAMES = [
  "core",
  "project",
  "layers",
  "text",
  "shapes",
  "effects",
  "animation",
  "3D",
  "render",
  "audio",
  "qa",
  "blender",
  "gui",
  "design",
  "edit"
] as const;

export type ToolsetName = (typeof TOOLSET_NAMES)[number];

export type ToolAccessMode = "readOnly" | "mutating";

export interface ToolMetadata {
  /** Primary domain toolset this tool belongs to. */
  toolset: ToolsetName;
  /** True if the tool only reads/inspects state without mutating AE, files, or processes. */
  readOnly: boolean;
  /** Explicit access classification matching `readOnly`. */
  access: ToolAccessMode;
  /** True if the tool deletes items/layers/keys/effects, discards unsaved state, kills processes, or runs raw code. */
  destructive: boolean;
}

export interface ToolsetDefinition {
  name: ToolsetName;
  title: string;
  description: string;
  defaultEnabled: boolean;
}

export const DEFAULT_TOOLSETS: readonly ToolsetName[] = [
  "core",
  "project",
  "layers",
  "text",
  "shapes",
  "effects",
  "animation",
  "render",
  "qa",
  "design",
  "edit"
];

export const ALWAYS_ENABLED_TOOLS: ReadonlySet<string> = new Set<string>([
  "list_toolsets"
]);

export const TOOLSET_DEFINITIONS: Record<ToolsetName, ToolsetDefinition> = {
  core: {
    name: "core",
    title: "Core & Bridge",
    description:
      "Bridge connectivity diagnostics, tool discovery (list_toolsets, ae_search_tools, ae_list_profiles), batching, undo, and raw ExtendScript fallback.",
    defaultEnabled: true
  },
  project: {
    name: "project",
    title: "Project, Comps & Media",
    description:
      "Project lifecycle, checkpoints, footage/asset management, compositions, social aspect-ratio variants, scene graph import/export, and Director workflows (brand kits, styles, storyboards, recipes).",
    defaultEnabled: true
  },
  layers: {
    name: "layers",
    title: "Layers & Timeline Editing",
    description:
      "Solid/null layer creation, layer switches, transforms, stacking order, and timeline editing (trim, split, sequence, ripple delete, fit, EDL assembly).",
    defaultEnabled: true
  },
  text: {
    name: "text",
    title: "Text, Titles & Captions",
    description:
      "Text layers, title cards, lower thirds, text animators, audio transcription, and kinetic captions.",
    defaultEnabled: true
  },
  shapes: {
    name: "shapes",
    title: "Shapes & Masks",
    description:
      "Vector shape layers, parametric primitives, Bezier paths, shape operators, and layer masks.",
    defaultEnabled: true
  },
  effects: {
    name: "effects",
    title: "Effects, Color & Finishing",
    description:
      "Native effects, Lumetri color grading, LUTs, cinematic look stacks, distortions, optical light effects, particle systems, procedural backgrounds, and compositing finish passes.",
    defaultEnabled: true
  },
  animation: {
    name: "animation",
    title: "Animation, Motion & Rigs",
    description:
      "Property introspection, keyframes, expressions, motion presets, easing curves, layer staggering, expression controls/rigs, transitions, and time remapping/speed ramping.",
    defaultEnabled: true
  },
  "3D": {
    name: "3D",
    title: "3D, Cameras & Lighting",
    description:
      "3D renderers, layer extrusion, PBR materials, 3D model import, 3D primitives, cameras/rigs/DoF, lighting rigs, environment lights, and preset 3D scenes.",
    defaultEnabled: false
  },
  render: {
    name: "render",
    title: "Render, Export & Templates",
    description:
      "AME/Render Queue rendering, non-blocking headless aerender jobs, frame/GIF export, draft/final quality presets, Essential Graphics, MOGRTs, and CSV batch versioning.",
    defaultEnabled: true
  },
  audio: {
    name: "audio",
    title: "Audio & Markers",
    description:
      "Audio gain, fades, dialogue ducking, audio-to-keyframes, composition/layer markers, beat detection, and audio-reactive visualizers.",
    defaultEnabled: false
  },
  qa: {
    name: "qa",
    title: "QA, Preview & Vision",
    description:
      "Automated QA diagnostics, bounding boxes, timeline summaries, preview frames/contact sheets, computer vision optical metrics, and reference palette matching.",
    defaultEnabled: true
  },
  blender: {
    name: "blender",
    title: "Blender 3D & Sync",
    description:
      "Headless Blender photoreal 3D rendering, SceneSpec validation, Poly Haven HDRIs, and Blender-to-AE depth/camera synchronization.",
    defaultEnabled: false
  },
  gui: {
    name: "gui",
    title: "Direct GUI Operator (Windows)",
    description:
      "Opt-in OS-level visual window capture and DPI-aware Win32 mouse/keyboard operator strictly locked to AfterFX.exe with corner/key failsafes.",
    defaultEnabled: false
  },
  design: {
    name: "design",
    title: "Cinema Design & Art-Direction Engine",
    description:
      "Curated parametric cinema title templates, Knuth–Plass typesetting, 3D lighting rigs, clamped optics stacks, 13 motion choreography presets, preview budgets, and 7-criterion rubric iteration.",
    defaultEnabled: true
  },
  edit: {
    name: "edit",
    title: "Auto-Editing & Media Intelligence",
    description:
      "Local media ingest, visual shot/saliency/dHash analysis, whisper.cpp speech cleanup, Ellis DP beat/section analysis, BS.1770 loudness, 6 CutPlan strategies, zero-render Edit QA, chunked AE assembly, polish, and OTIO/Premiere/FCPXML/EDL/SRT interchange.",
    defaultEnabled: true
  }
};

function meta(
  toolset: ToolsetName,
  readOnly: boolean,
  destructive = false
): ToolMetadata {
  return {
    toolset,
    readOnly,
    access: readOnly ? "readOnly" : "mutating",
    destructive
  };
}

/**
 * Single source of truth for per-tool domain toolset and safety classification.
 * Every registered MCP tool must have an explicit entry here (verified by unit tests).
 */
export const TOOL_METADATA: Record<string, ToolMetadata> = {
  // ---- core (12 tools) ----
  ae_ping: meta("core", true),
  ae_get_project_info: meta("core", true),
  ae_execute_extendscript: meta("core", false, true),
  ae_bridge_status: meta("core", true),
  ae_batch: meta("core", false, true),
  ae_search_tools: meta("core", true),
  ae_list_profiles: meta("core", true),
  list_toolsets: meta("core", true),
  ae_undo: meta("core", false),
  ae_pair_host: meta("core", false),
  ae_list_hosts: meta("core", true),
  ae_host_selftest: meta("core", false),

  // ---- project (51 tools) ----
  ae_save_project: meta("project", false),
  ae_open_project: meta("project", false, true),
  ae_new_project: meta("project", false, true),
  ae_project_status: meta("project", true),
  ae_organize_project: meta("project", false),
  ae_reduce_project: meta("project", false, true),
  ae_reload_tools: meta("project", false),
  ae_checkpoint: meta("project", false),
  ae_list_checkpoints: meta("project", true),
  ae_restore_checkpoint: meta("project", false, true),
  ae_cleanup_project: meta("project", false, true),
  ae_get_project_color_settings: meta("project", true),
  ae_set_project_color_settings: meta("project", false),
  ae_audit_missing_assets: meta("project", true),
  ae_manage_project_item: meta("project", false),
  ae_close_project: meta("project", false, true),
  ae_import_files: meta("project", false),
  ae_import_layered: meta("project", false),
  ae_import_folder: meta("project", false),
  ae_list_footage: meta("project", true),
  ae_interpret_footage: meta("project", false),
  ae_replace_footage: meta("project", false),
  ae_set_proxy: meta("project", false),
  ae_create_comp_from_footage: meta("project", false),
  ae_analyze_assets: meta("project", true),
  ae_create_comp: meta("project", false),
  ae_list_comps: meta("project", true),
  ae_get_comp: meta("project", true),
  ae_update_comp: meta("project", false),
  ae_open_comp: meta("project", false),
  ae_precompose: meta("project", false),
  ae_duplicate_comp: meta("project", false),
  ae_delete_item: meta("project", false, true),
  ae_create_format_variant: meta("project", false),
  ae_create_all_social_variants: meta("project", false),
  ae_export_scene_graph: meta("project", true),
  ae_apply_scene_graph: meta("project", false),
  ae_set_brand_kit: meta("project", false),
  ae_get_brand_kit: meta("project", true),
  ae_list_styles: meta("project", true),
  ae_get_style: meta("project", true),
  ae_set_active_style: meta("project", false),
  ae_direct: meta("project", false),
  ae_get_project_memory: meta("project", true),
  ae_build_storyboard: meta("project", false),
  ae_update_scene: meta("project", false),
  ae_storyboard_schema: meta("project", true),
  ae_list_recipes: meta("project", true),
  ae_get_recipe: meta("project", true),
  ae_run_recipe: meta("project", false),
  ae_list_components: meta("project", true),
  ae_save_component: meta("project", false),
  ae_insert_component: meta("project", false),

  // ---- layers (18 tools) ----
  ae_add_solid: meta("layers", false),
  ae_add_null: meta("layers", false),
  ae_list_layers: meta("layers", true),
  ae_update_layer: meta("layers", false),
  ae_set_transform: meta("layers", false),
  ae_duplicate_layer: meta("layers", false),
  ae_delete_layer: meta("layers", false, true),
  ae_reorder_layer: meta("layers", false),
  ae_set_track_matte: meta("layers", false),
  ae_get_layer_styles: meta("layers", true),
  ae_set_layer_style: meta("layers", false),
  ae_add_footage_to_comp: meta("layers", false),
  ae_trim_layer: meta("layers", false),
  ae_split_layer: meta("layers", false),
  ae_sequence_layers: meta("layers", false),
  ae_ripple_delete: meta("layers", false, true),
  ae_fit_layer: meta("layers", false),
  ae_build_edit: meta("layers", false),

  // ---- text (12 tools) ----
  ae_add_text: meta("text", false),
  ae_get_text_document: meta("text", true),
  ae_update_text: meta("text", false),
  ae_list_fonts: meta("text", true),
  ae_set_text_path: meta("text", false),
  ae_style_text_range: meta("text", false),
  ae_create_title_card: meta("text", false),
  ae_create_lower_third: meta("text", false),
  ae_apply_title_preset: meta("text", false),
  ae_add_text_animator: meta("text", false),
  ae_transcribe_audio: meta("text", true),
  ae_kinetic_captions: meta("text", false),

  // ---- shapes (8 tools) ----
  ae_add_shape: meta("shapes", false),
  ae_list_masks: meta("shapes", true),
  ae_add_mask: meta("shapes", false),
  ae_update_mask: meta("shapes", false),
  ae_remove_mask: meta("shapes", false, true),
  ae_add_shape_path: meta("shapes", false),
  ae_add_shape_operator: meta("shapes", false),
  ae_add_shape_gradient: meta("shapes", false),

  // ---- effects (24 tools) ----
  ae_list_installed_effects: meta("effects", true),
  ae_add_effect: meta("effects", false),
  ae_set_effect_property: meta("effects", false),
  ae_list_layer_effects: meta("effects", true),
  ae_apply_preset: meta("effects", false),
  ae_update_effect: meta("effects", false),
  ae_remove_effect: meta("effects", false, true),
  ae_key_screen: meta("effects", false),
  ae_add_light_wrap: meta("effects", false),
  ae_color_grade: meta("effects", false),
  ae_match_color: meta("effects", false),
  ae_apply_lut: meta("effects", false),
  ae_add_adjustment_grade: meta("effects", false),
  ae_apply_look: meta("effects", false),
  ae_list_looks: meta("effects", true),
  ae_apply_distortion: meta("effects", false),
  ae_add_light_effect: meta("effects", false),
  ae_add_particles: meta("effects", false),
  ae_list_particle_presets: meta("effects", true),
  ae_create_background: meta("effects", false),
  ae_finish_pass: meta("effects", false),
  ae_remove_finish_pass: meta("effects", false, true),
  ae_list_presets: meta("effects", true),
  ae_apply_studio_preset: meta("effects", false),

  // ---- animation (26 tools) ----
  ae_list_properties: meta("animation", true),
  ae_get_property: meta("animation", true),
  ae_set_property: meta("animation", false),
  ae_add_keyframes: meta("animation", false),
  ae_set_spatial_keyframe: meta("animation", false),
  ae_remove_keyframes: meta("animation", false, true),
  ae_set_expression: meta("animation", false),
  ae_loop_property: meta("animation", false),
  ae_autofix_expressions: meta("animation", false),
  ae_animate: meta("animation", false),
  ae_describe_property_tree: meta("animation", true),
  ae_apply_motion_curve: meta("animation", false),
  ae_stagger: meta("animation", false),
  ae_add_expression_control: meta("animation", false),
  ae_set_dropdown_items: meta("animation", false),
  ae_link_property: meta("animation", false),
  ae_apply_rig: meta("animation", false),
  ae_list_rigs: meta("animation", true),
  ae_bake_expression: meta("animation", false),
  ae_add_transition: meta("animation", false),
  ae_list_transitions: meta("animation", true),
  ae_set_speed: meta("animation", false),
  ae_enable_time_remap: meta("animation", false),
  ae_speed_ramp: meta("animation", false),
  ae_freeze_frame: meta("animation", false),
  ae_set_frame_blending: meta("animation", false),

  // ---- 3D (25 tools) ----
  ae_add_camera: meta("3D", false),
  ae_add_light: meta("3D", false),
  ae_set_3d_renderer: meta("3D", false),
  ae_make_3d: meta("3D", false),
  ae_set_extrusion: meta("3D", false),
  ae_set_3d_geometry: meta("3D", false),
  ae_set_material: meta("3D", false),
  ae_import_3d_model: meta("3D", false),
  ae_create_3d_primitive: meta("3D", false),
  ae_arrange_3d: meta("3D", false),
  ae_create_parallax_scene: meta("3D", false),
  ae_camera_rig: meta("3D", false),
  ae_camera_move: meta("3D", false),
  ae_camera_look_at: meta("3D", false),
  ae_set_depth_of_field: meta("3D", false),
  ae_add_camera_shake: meta("3D", false),
  ae_update_camera: meta("3D", false),
  ae_get_camera_options: meta("3D", true),
  ae_setup_lighting: meta("3D", false),
  ae_set_light: meta("3D", false),
  ae_add_environment_light: meta("3D", false),
  ae_setup_hdri_lighting: meta("3D", false),
  ae_create_3d_text: meta("3D", false),
  ae_create_3d_scene: meta("3D", false),
  ae_list_3d_presets: meta("3D", true),

  // ---- render (23 tools) ----
  ae_list_output_templates: meta("render", true),
  ae_list_render_queue: meta("render", true),
  ae_manage_render_queue: meta("render", false, true),
  ae_save_output_template: meta("render", false),
  ae_render: meta("render", false),
  ae_render_status: meta("render", true),
  ae_batch_render: meta("render", false),
  ae_render_job_start: meta("render", false),
  ae_render_job_status: meta("render", true),
  ae_render_job_cancel: meta("render", false, true),
  ae_render_job_list: meta("render", true),
  ae_export_frame: meta("render", false),
  ae_export_gif: meta("render", false),
  ae_export_lottie: meta("render", false),
  ae_set_quality_mode: meta("render", false),
  ae_add_to_essential_graphics: meta("render", false),
  ae_list_essential_properties: meta("render", true),
  ae_set_essential_property: meta("render", false),
  ae_export_mogrt: meta("render", false),
  ae_replace_text_batch: meta("render", false),
  ae_generate_versions: meta("render", false),
  ae_render_mogrt: meta("render", false),
  ae_batch_csv_replace: meta("render", false),

  // ---- audio (15 tools) ----
  ae_set_audio_level: meta("audio", false),
  ae_get_audio_levels: meta("audio", true),
  ae_fade_audio: meta("audio", false),
  ae_duck_audio: meta("audio", false),
  ae_audio_to_keyframes: meta("audio", false),
  ae_add_markers: meta("audio", false),
  ae_list_markers: meta("audio", true),
  ae_remove_markers: meta("audio", false, true),
  ae_cut_to_markers: meta("audio", false),
  ae_detect_beats: meta("audio", false),
  ae_add_audio_visualizer: meta("audio", false),
  ae_analyze_audio_pcm: meta("audio", false),
  ae_generate_sfx: meta("audio", false),
  ae_spot_sfx: meta("audio", false),
  ae_add_audio_effect: meta("audio", false),

  // ---- qa (18 tools) ----
  ae_get_layer_bounds: meta("qa", true),
  ae_qa_check: meta("qa", true),
  ae_audit_comp: meta("qa", true),
  ae_timeline_summary: meta("qa", true),
  ae_lint_expressions: meta("qa", true),
  ae_compare_frames: meta("qa", true),
  ae_preview_frame: meta("qa", true),
  ae_contact_sheet: meta("qa", true),
  ae_preview_layer_isolated: meta("qa", true),
  ae_set_preview_time: meta("qa", false),
  ae_measure_frame: meta("qa", true),
  ae_measure_comp: meta("qa", true),
  ae_preview_motion: meta("qa", true),
  ae_auto_expose_3d: meta("qa", false),
  ae_analyze_reference: meta("qa", true),
  ae_compare_to_reference: meta("qa", true),
  ae_create_style_from_reference: meta("qa", false),
  ae_preview_clip: meta("qa", true),

  // ---- blender (17 tools) ----
  blender_status: meta("blender", true),
  blender_set_path: meta("blender", false),
  blender_preview: meta("blender", true),
  blender_render: meta("blender", false),
  blender_job_status: meta("blender", true),
  blender_cancel_job: meta("blender", false, true),
  blender_save_blend: meta("blender", false),
  blender_list_presets: meta("blender", true),
  blender_3d_title: meta("blender", false),
  blender_logo_reveal: meta("blender", false),
  blender_product_shot: meta("blender", false),
  blender_physics_shot: meta("blender", false),
  blender_hdri_fetch: meta("blender", false),
  blender_validate_spec: meta("blender", true),
  ae_import_blender_render: meta("blender", false),
  ae_depth_effects: meta("blender", false),
  ae_import_3d_asset: meta("blender", false),

  // ---- gui (5 tools — opt-in Windows Direct GUI Operator) ----
  gui_focus_ae: meta("gui", false),
  gui_capture_ae_window: meta("gui", true),
  gui_mouse_action: meta("gui", false),
  gui_keyboard_action: meta("gui", false),
  gui_reset_failsafe: meta("gui", false),

  // ---- design (12 tools — Cinema Design & Art-Direction Engine) ----
  ae_request_preview_budget: meta("design", false),
  ae_list_title_templates: meta("design", true),
  ae_get_title_template: meta("design", true),
  ae_design_title: meta("design", false),
  ae_title_variants: meta("design", false),
  ae_typeset: meta("design", false),
  ae_apply_optics: meta("design", false),
  ae_apply_choreography: meta("design", false),
  ae_apply_lighting_rig: meta("design", false),
  ae_design_audit: meta("design", true),
  ae_art_direct_score: meta("design", true),
  ae_art_direct_iterate: meta("design", false),

  // ---- edit (23 tools — Auto-Editing Pipeline & Media Intelligence) ----
  media_ingest: meta("edit", false),
  media_index_get: meta("edit", true),
  media_cache_status: meta("edit", false),
  media_analyze_shots: meta("edit", false),
  media_contact_sheet: meta("edit", true),
  media_tag_shots: meta("edit", false),
  media_transcribe: meta("edit", false),
  media_analyze_music: meta("edit", false),
  media_loudness: meta("edit", true),
  edit_plan_create: meta("edit", false),
  edit_plan_get: meta("edit", true),
  edit_plan_update: meta("edit", false),
  edit_plan_diff: meta("edit", true),
  edit_plan_validate: meta("edit", true),
  edit_music_fit: meta("edit", true),
  edit_export_interchange: meta("edit", false),
  edit_export_captions: meta("edit", false),
  ae_assemble_edit: meta("edit", false),
  ae_edit_audit: meta("edit", true),
  ae_edit_color_continuity: meta("edit", false),
  ae_edit_audio_mix: meta("edit", false),
  ae_edit_captions: meta("edit", false),
  ae_edit_reframe: meta("edit", false)
};

const TOOLSET_LOOKUP = new Map<string, ToolsetName>(
  TOOLSET_NAMES.map((name) => [name.toLowerCase(), name])
);

export function isValidToolsetName(name: string): name is ToolsetName {
  return TOOLSET_LOOKUP.has(name.toLowerCase());
}

export function normalizeToolsetName(name: string): ToolsetName | null {
  return TOOLSET_LOOKUP.get(name.trim().toLowerCase()) ?? null;
}

export function getToolMetadata(toolName: string): ToolMetadata | undefined {
  return TOOL_METADATA[toolName];
}

/**
 * Registers or updates per-tool metadata in the central registry map.
 * Useful for new domain tool modules so docs and filters stay in sync.
 */
export function registerToolMetadata(
  toolName: string,
  entry: { toolset: ToolsetName; readOnly: boolean; destructive?: boolean }
): ToolMetadata {
  const normalized = meta(entry.toolset, entry.readOnly, Boolean(entry.destructive));
  TOOL_METADATA[toolName] = normalized;
  return normalized;
}

export interface ParsedToolsetsResult {
  toolsets: ToolsetName[];
  unknown: string[];
  isAll: boolean;
  fallbackToDefault: boolean;
}

export function parseToolsetsValue(raw: string | readonly string[]): ParsedToolsetsResult {
  const tokens = Array.isArray(raw)
    ? raw.map((t) => String(t).trim()).filter(Boolean)
    : String(raw)
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

  if (tokens.length === 0) {
    return {
      toolsets: [...DEFAULT_TOOLSETS],
      unknown: [],
      isAll: false,
      fallbackToDefault: true
    };
  }

  let isAll = false;
  const resolvedSet = new Set<ToolsetName>();
  const unknown: string[] = [];

  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === "all" || lower === "*") {
      isAll = true;
      continue;
    }

    const canonical = normalizeToolsetName(token);
    if (canonical) {
      resolvedSet.add(canonical);
    } else {
      unknown.push(token);
      console.error(
        `[ae-bridge] Warning: Unknown toolset '${token}' ignored. Valid toolsets: ${TOOLSET_NAMES.join(", ")}, all.`
      );
    }
  }

  if (isAll) {
    return {
      toolsets: [...TOOLSET_NAMES],
      unknown,
      isAll: true,
      fallbackToDefault: false
    };
  }

  if (resolvedSet.size === 0) {
    console.error(
      `[ae-bridge] Warning: No valid toolsets specified; falling back to default core toolsets (${DEFAULT_TOOLSETS.join(", ")}).`
    );
    return {
      toolsets: [...DEFAULT_TOOLSETS],
      unknown,
      isAll: false,
      fallbackToDefault: true
    };
  }

  // Return in canonical TOOLSET_NAMES order for deterministic output
  const ordered = TOOLSET_NAMES.filter((name) => resolvedSet.has(name));
  return {
    toolsets: ordered,
    unknown,
    isAll: false,
    fallbackToDefault: false
  };
}

export interface ResolvedToolSurface {
  mode: "toolsets" | "profile";
  source: "AE_BRIDGE_TOOLSETS" | "AE_BRIDGE_PROFILE" | "default" | "option";
  enabledToolsets: ToolsetName[];
  unknownToolsets: string[];
  fallbackToDefault: boolean;
  activeProfile: ProfileName | null;
  env: {
    AE_BRIDGE_TOOLSETS: string | null;
    AE_BRIDGE_PROFILE: string | null;
  };
}

function resolveProfileNameFromValue(raw: string): ProfileName {
  const normalized = raw.trim().toLowerCase() as ProfileName;
  if (normalized in PROFILE_DEFINITIONS) {
    return normalized;
  }
  console.error(
    `[ae-bridge] Warning: Unknown profile '${normalized}', falling back to 'standard'.`
  );
  return "standard";
}

/**
 * Resolves the active tool filtering configuration with strict precedence:
 * 1. Explicit programmatic `options.toolsets`
 * 2. Explicit programmatic `options.profile`
 * 3. `AE_BRIDGE_TOOLSETS` environment variable (takes precedence over `AE_BRIDGE_PROFILE`)
 * 4. Legacy `AE_BRIDGE_PROFILE` environment variable (backwards compatibility)
 * 5. Default core toolset list (`DEFAULT_TOOLSETS`)
 */
export function resolveToolSurface(
  env: NodeJS.ProcessEnv = process.env,
  options?: { profile?: ProfileName; toolsets?: string | readonly ToolsetName[] }
): ResolvedToolSurface {
  const rawToolsetsEnv = env.AE_BRIDGE_TOOLSETS?.trim() || null;
  const rawProfileEnv = env.AE_BRIDGE_PROFILE?.trim() || null;
  const envSnapshot = {
    AE_BRIDGE_TOOLSETS: rawToolsetsEnv,
    AE_BRIDGE_PROFILE: rawProfileEnv
  };

  if (options?.toolsets !== undefined) {
    const parsed = parseToolsetsValue(options.toolsets);
    return {
      mode: "toolsets",
      source: "option",
      enabledToolsets: parsed.toolsets,
      unknownToolsets: parsed.unknown,
      fallbackToDefault: parsed.fallbackToDefault,
      activeProfile: null,
      env: envSnapshot
    };
  }

  if (options?.profile !== undefined) {
    const profile = resolveProfileNameFromValue(options.profile);
    return {
      mode: "profile",
      source: "option",
      enabledToolsets: [],
      unknownToolsets: [],
      fallbackToDefault: false,
      activeProfile: profile,
      env: envSnapshot
    };
  }

  if (rawToolsetsEnv) {
    const parsed = parseToolsetsValue(rawToolsetsEnv);
    return {
      mode: "toolsets",
      source: "AE_BRIDGE_TOOLSETS",
      enabledToolsets: parsed.toolsets,
      unknownToolsets: parsed.unknown,
      fallbackToDefault: parsed.fallbackToDefault,
      activeProfile: null,
      env: envSnapshot
    };
  }

  if (rawProfileEnv) {
    const profile = resolveProfileNameFromValue(rawProfileEnv);
    return {
      mode: "profile",
      source: "AE_BRIDGE_PROFILE",
      enabledToolsets: [],
      unknownToolsets: [],
      fallbackToDefault: false,
      activeProfile: profile,
      env: envSnapshot
    };
  }

  return {
    mode: "toolsets",
    source: "default",
    enabledToolsets: [...DEFAULT_TOOLSETS],
    unknownToolsets: [],
    fallbackToDefault: false,
    activeProfile: null,
    env: envSnapshot
  };
}

export function isToolAllowedInSurface(
  toolName: string,
  surface: ResolvedToolSurface = resolveToolSurface()
): boolean {
  if (ALWAYS_ENABLED_TOOLS.has(toolName)) {
    return true;
  }

  if (surface.mode === "profile" && surface.activeProfile) {
    return isToolAllowedInProfile(toolName, surface.activeProfile);
  }

  const toolMeta = getToolMetadata(toolName);
  if (!toolMeta) {
    return surface.enabledToolsets.length === TOOLSET_NAMES.length;
  }

  return surface.enabledToolsets.includes(toolMeta.toolset);
}

export interface McpToolAnnotations {
  title?: string;
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

const OPEN_WORLD_TOOLS = new Set<string>([
  "blender_hdri_fetch",
  "ae_setup_hdri_lighting"
]);

/**
 * Derives official MCP ToolAnnotations directly from the central TOOL_METADATA registry
 * so MCP clients (Antigravity, Claude, Cursor, VS Code) can accurately classify
 * read-only inspections vs mutating/destructive operations.
 */
export function buildToolAnnotations(toolName: string): McpToolAnnotations {
  const meta = getToolMetadata(toolName);
  const readOnly = meta ? meta.readOnly : false;
  const destructive = meta ? meta.destructive : false;
  const openWorld = OPEN_WORLD_TOOLS.has(toolName);

  return {
    title: toolName,
    readOnlyHint: readOnly,
    destructiveHint: destructive,
    idempotentHint: readOnly,
    openWorldHint: openWorld
  };
}

function wrapHandlerWithRenderConsent(
  toolName: string,
  handler: (...handlerArgs: any[]) => Promise<any> | any
): (...handlerArgs: any[]) => Promise<any> {
  if (!isPotentiallyRenderGatedTool(toolName)) {
    return handler;
  }
  return async (params: any, extra: any) => {
    const decision = checkRenderConsent(toolName, (params && typeof params === "object") ? params : {}, {
      panelApprovalConnected: hasPanelCapability("renderApproval")
    });
    if (!decision.allowed) {
      if (decision.kind === "awaiting_user_approval") {
        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(
                {
                  status: "awaiting_user_approval",
                  approvalId: decision.approval.approvalId,
                  tool: toolName,
                  tier: decision.tier,
                  summary: decision.approval.summary,
                  compName: decision.approval.compName,
                  outputPath: decision.approval.outputPath,
                  preset: decision.approval.preset,
                  expiresAt: decision.approval.expiresAt,
                  message: decision.message
                },
                null,
                2
              )
            }
          ]
        };
      }
      return {
        content: [{ type: "text" as const, text: decision.error }],
        isError: true
      };
    }
    return handler(params, extra);
  };
}

export function createToolSurfaceFilter(
  server: McpServer,
  surface: ResolvedToolSurface = resolveToolSurface()
): McpServer {
  return new Proxy(server, {
    get(target, prop, receiver) {
      if (prop === "tool") {
        return (name: string, ...args: any[]) => {
          if (!isToolAllowedInSurface(name, surface)) {
            return undefined;
          }
          const annotations = buildToolAnnotations(name);
          // Inject MCP ToolAnnotations and render-consent guard into standard McpServer.tool overloads:
          // (name, description, paramsSchema, cb) -> (name, description, paramsSchema, annotations, wrappedCb)
          if (args.length === 3 && typeof args[0] === "string" && typeof args[2] === "function") {
            const schema = augmentRenderConsentSchema(name, args[1]);
            const wrapped = wrapHandlerWithRenderConsent(name, args[2]);
            return (target.tool as any)(name, args[0], schema, annotations, wrapped);
          }
          if (args.length === 2 && typeof args[0] === "string" && typeof args[1] === "function") {
            const schema = augmentRenderConsentSchema(name, {});
            const wrapped = wrapHandlerWithRenderConsent(name, args[1]);
            return (target.tool as any)(name, args[0], schema, annotations, wrapped);
          }
          return (target.tool as any)(name, ...args);
        };
      }
      const val = Reflect.get(target, prop, receiver);
      return typeof val === "function" ? val.bind(target) : val;
    }
  });
}

export interface ToolsetInfoEntry {
  name: ToolsetName;
  title: string;
  description: string;
  enabled: boolean;
  defaultEnabled: boolean;
  toolCount: number;
  enabledToolCount: number;
  tools: string[];
}

export interface ListToolsetsResult {
  mode: "toolsets" | "profile";
  source: "AE_BRIDGE_TOOLSETS" | "AE_BRIDGE_PROFILE" | "default" | "option";
  env: {
    AE_BRIDGE_TOOLSETS: string | null;
    AE_BRIDGE_PROFILE: string | null;
  };
  activeProfile: ProfileName | null;
  enabledToolsets: ToolsetName[];
  unknownToolsets: string[];
  fallbackToDefault: boolean;
  alwaysEnabledTools: string[];
  totalTools: number;
  enabledToolCount: number;
  toolsets: ToolsetInfoEntry[];
}

export function listToolsetsInfo(
  env: NodeJS.ProcessEnv = process.env,
  options?: { profile?: ProfileName; toolsets?: string | readonly ToolsetName[] }
): ListToolsetsResult {
  const surface = resolveToolSurface(env, options);
  const catalog = getToolCatalog();

  const toolsByToolset = new Map<ToolsetName, string[]>();
  for (const name of TOOLSET_NAMES) {
    toolsByToolset.set(name, []);
  }

  let totalEnabled = 0;
  for (const entry of catalog) {
    const list = toolsByToolset.get(entry.toolset);
    if (list) {
      list.push(entry.name);
    }
    if (isToolAllowedInSurface(entry.name, surface)) {
      totalEnabled++;
    }
  }

  const toolsets: ToolsetInfoEntry[] = TOOLSET_NAMES.map((name) => {
    const def = TOOLSET_DEFINITIONS[name];
    const tools = toolsByToolset.get(name) ?? [];
    const enabledCount = tools.filter((t) => isToolAllowedInSurface(t, surface)).length;
    const enabled =
      surface.mode === "toolsets"
        ? surface.enabledToolsets.includes(name)
        : enabledCount > 0;

    return {
      name,
      title: def.title,
      description: def.description,
      enabled,
      defaultEnabled: def.defaultEnabled,
      toolCount: tools.length,
      enabledToolCount: enabledCount,
      tools
    };
  });

  const effectiveEnabledToolsets =
    surface.mode === "toolsets"
      ? surface.enabledToolsets
      : toolsets.filter((ts) => ts.enabled).map((ts) => ts.name);

  return {
    mode: surface.mode,
    source: surface.source,
    env: surface.env,
    activeProfile: surface.activeProfile,
    enabledToolsets: effectiveEnabledToolsets,
    unknownToolsets: surface.unknownToolsets,
    fallbackToDefault: surface.fallbackToDefault,
    alwaysEnabledTools: Array.from(ALWAYS_ENABLED_TOOLS),
    totalTools: catalog.length,
    enabledToolCount: totalEnabled,
    toolsets
  };
}
