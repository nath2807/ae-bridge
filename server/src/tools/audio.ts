import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { requireDestructiveConfirm } from "../utils/toolSafety.js";
import { compRefSchema, layerRefSchema, toolSuccess, toolError } from "./schemas.js";

function createAudioLevelDbSchema() {
  return z.union([
    z.number().finite().describe("Uniform audio level in decibels (dB) applied to both channels"),
    z
      .tuple([z.number().finite(), z.number().finite()])
      .describe("Stereo audio levels [leftDb, rightDb] in decibels (dB)")
  ]);
}

const markerItemSchema = z.object({
  time: z.number().finite().min(0).describe("Marker timestamp in seconds"),
  comment: z.string().optional().describe("Marker text label or comment"),
  duration: z.number().finite().min(0).optional().describe("Optional marker duration in seconds"),
  chapter: z.string().optional().describe("Optional chapter label (MarkerValue.chapter)"),
  url: z.string().optional().describe("Optional web link URL (MarkerValue.url)"),
  frameTarget: z.string().optional().describe("Optional web link frame target (MarkerValue.frameTarget)"),
  cuePointName: z.string().optional().describe("Optional cue point name (MarkerValue.cuePointName)"),
  params: z
    .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
    .optional()
    .describe("Optional custom key-value metadata parameters passed to MarkerValue.setParameters()")
});

export function registerAudioTools(server: McpServer): void {
  // 1. ae_set_audio_level
  server.tool(
    "ae_set_audio_level",
    "Set a layer's audio gain/volume level in decibels (scalar dB or stereo [leftDb, rightDb]) and/or toggle layer.audioEnabled. Returns structured audio state { hasAudio, audioEnabled, audioActive, levelDb }.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target audio or video layer"),
      levelDb: createAudioLevelDbSchema()
        .optional()
        .describe("Audio level in dB: scalar number for both channels or stereo [leftDb, rightDb] tuple"),
      db: createAudioLevelDbSchema()
        .optional()
        .describe("Backwards-compatible alias for levelDb (scalar dB or stereo [leftDb, rightDb])"),
      enabled: z
        .boolean()
        .optional()
        .describe("Optional toggle for layer.audioEnabled (true = unmuted, false = muted)")
    },
    async (params) => {
      try {
        if (params.levelDb !== undefined && params.db !== undefined) {
          throw new Error("Provide either 'levelDb' or legacy 'db', not both.");
        }
        if (params.levelDb === undefined && params.db === undefined && params.enabled === undefined) {
          throw new Error("Provide at least one of 'levelDb' (or legacy 'db') or 'enabled'.");
        }
        const result = await callAE("ae_set_audio_level", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_get_audio_levels
  server.tool(
    "ae_get_audio_levels",
    "Read-only inspection of a layer's audio state (hasAudio, audioEnabled, audioActive), current stereo ADBE Audio Levels [leftDb, rightDb], and any audio level keyframes. Does not read raw PCM waveforms (not exposed by ExtendScript).",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target layer to inspect"),
      time: z
        .number()
        .finite()
        .min(0)
        .optional()
        .describe("Optional composition time in seconds at which to evaluate ADBE Audio Levels")
    },
    async (params) => {
      try {
        const result = await callAE("ae_get_audio_levels", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_fade_audio
  server.tool(
    "ae_fade_audio",
    "Apply smooth audio fade-in and/or fade-out ramps to a layer using -48 dB threshold keyframes.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target audio or video layer"),
      fadeIn: z.number().positive().optional().describe("Fade-in duration in seconds from layer in-point"),
      fadeOut: z.number().positive().optional().describe("Fade-out duration in seconds leading to layer out-point")
    },
    async (params) => {
      try {
        const result = await callAE("ae_fade_audio", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_duck_audio
  server.tool(
    "ae_duck_audio",
    "Automatically duck background music volume while a dialogue, narration, or voiceover layer is actively speaking.",
    {
      compRef: compRefSchema.optional(),
      musicLayer: layerRefSchema.describe("Background music layer to be ducked"),
      voiceLayer: layerRefSchema.describe("Dialogue or voiceover reference layer controlling the duck timing"),
      duckDb: z.number().optional().default(-12).describe("Ducked attenuation level in dB (default -12 dB)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_duck_audio", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_audio_to_keyframes
  server.tool(
    "ae_audio_to_keyframes",
    "Convert audio amplitude waveform into animated keyframe slider values (Both Channels, Left, Right) for audio-reactive motion graphics.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Source audio layer to analyze")
    },
    async (params) => {
      try {
        const result = await callAE("ae_audio_to_keyframes", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_add_markers
  server.tool(
    "ae_add_markers",
    "Add timeline or beat markers to a composition or specific layer with comments, durations, chapter/URL/cuePoint metadata, and custom key-value MarkerValue parameters.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.optional().describe("Target layer (if omitted, markers are added to the composition timeline)"),
      markers: z.array(markerItemSchema).min(1).describe("List of markers to create")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_markers", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_list_markers
  server.tool(
    "ae_list_markers",
    "Read-only listing of all markers on a composition (default) or specific layer, returning index, time, duration, comment, chapter, url, frameTarget, cuePointName, and MarkerValue parameters.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.optional().describe("Target layer (if omitted, reads composition markers)")
    },
    async (params) => {
      try {
        const result = await callAE("ae_list_markers", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. ae_remove_markers
  server.tool(
    "ae_remove_markers",
    "Destructively remove markers from a composition or specific layer by 1-based indices, inclusive time range (startTime/endTime), or all=true. Requires confirm=true.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.optional().describe("Target layer (if omitted, removes composition markers)"),
      indices: z
        .array(z.number().int().min(1))
        .min(1)
        .optional()
        .describe("1-based marker keyframe indices to remove (deleted in descending order)"),
      startTime: z
        .number()
        .finite()
        .min(0)
        .optional()
        .describe("Inclusive start of time range in seconds for range-based removal"),
      endTime: z
        .number()
        .finite()
        .min(0)
        .optional()
        .describe("Inclusive end of time range in seconds for range-based removal"),
      all: z.boolean().optional().describe("Set true to remove all markers from the target"),
      confirm: z
        .boolean()
        .optional()
        .describe("Required destructive confirmation flag: must be true to proceed")
    },
    async (params) => {
      try {
        requireDestructiveConfirm(params.confirm, "ae_remove_markers", "remove markers");

        const useAll = params.all === true;
        const hasIndices = params.indices !== undefined;
        const useRange = params.startTime !== undefined || params.endTime !== undefined;
        const modeCount = (useAll ? 1 : 0) + (hasIndices ? 1 : 0) + (useRange ? 1 : 0);

        if (modeCount === 0) {
          throw new Error("Specify a removal selector: all=true, indices, or startTime/endTime.");
        }
        if (modeCount > 1) {
          throw new Error("Specify only one removal selector: all=true, indices, or startTime/endTime.");
        }
        if (
          params.startTime !== undefined &&
          params.endTime !== undefined &&
          params.endTime < params.startTime
        ) {
          throw new Error(
            `Invalid time range: endTime (${params.endTime}) must be >= startTime (${params.startTime}).`
          );
        }

        const result = await callAE("ae_remove_markers", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. ae_cut_to_markers
  server.tool(
    "ae_cut_to_markers",
    "Automatically snap and sequence an array of video clips to composition markers (rhythm/beat synchronization).",
    {
      compRef: compRefSchema.optional(),
      layerRefs: z.array(layerRefSchema).min(1).describe("Ordered array of video clip layers to snap to comp beat markers")
    },
    async (params) => {
      try {
        const result = await callAE("ae_cut_to_markers", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
