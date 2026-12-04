import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { requireDestructiveConfirm, validateAllowedPath } from "../utils/toolSafety.js";
import { decodeAudioFileToPcm, analyzePcmBuffer } from "../audio/dsp.js";
import { SFX_TYPES, generateSfxWavFile, type SfxType } from "../audio/sfx.js";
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

  // 10. ae_analyze_audio_pcm (v2.0 locale-independent native PCM/FFT audio DSP)
  server.tool(
    "ae_analyze_audio_pcm",
    "Locale-independent native PCM/FFT audio analysis (WAV natively, or MP3/M4A/AAC/MP4 via FFmpeg). Extracts exact BPM, beat timestamps, major drop instants, and sub-bass/mid/high frequency band curves without relying on After Effects UI menu strings. Optionally writes beat markers into a composition.",
    {
      filePath: z.string().min(1).describe("Absolute path to the audio or video file to analyze (.wav natively, or .mp3/.m4a/.mp4 via FFmpeg)"),
      sensitivity: z.number().min(0.05).max(1).optional().default(0.5).describe("Onset detection sensitivity 0.05-1.0 (default 0.5)"),
      minGapSec: z.number().min(0.08).max(5).optional().default(0.22).describe("Minimum spacing between detected beats in seconds (default 0.22)"),
      maxCurvePoints: z.number().int().min(10).max(600).optional().default(120).describe("Maximum frequency-band curve samples to return (default 120)"),
      applyMarkers: z.boolean().optional().default(false).describe("When true, automatically adds detected beat markers to compRef via ae_add_markers"),
      compRef: compRefSchema.optional()
    },
    async (params) => {
      try {
        const safePath = validateAllowedPath(params.filePath);
        const pcm = await decodeAudioFileToPcm(safePath);
        const analysis = analyzePcmBuffer(pcm, safePath, {
          sensitivity: params.sensitivity,
          minGapSec: params.minGapSec,
          maxCurvePoints: params.maxCurvePoints
        });

        let markersApplied: unknown = null;
        if (params.applyMarkers && analysis.beats.length > 0) {
          const dropSet = new Set(analysis.drops.map((d) => d.time));
          const markers = analysis.beats.map((b, idx) => ({
            time: b.time,
            comment: dropSet.has(b.time) ? `Drop ${idx + 1}` : `Beat ${idx + 1}`
          }));
          markersApplied = await callAE("ae_add_markers", {
            compRef: params.compRef,
            markers
          });
        }

        return toolSuccess({
          ...analysis,
          beatCount: analysis.beats.length,
          dropCount: analysis.drops.length,
          markersApplied
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 11. ae_generate_sfx (v2.0 zero-dependency procedural cinema sound effect synthesizer)
  server.tool(
    "ae_generate_sfx",
    "Synthesize a broadcast-quality 48kHz stereo 16-bit WAV cinema sound effect ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer') directly to disk with zero external dependencies.",
    {
      type: z.enum(SFX_TYPES).describe("Procedural SFX archetype ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer')"),
      duration: z.number().min(0.05).max(8).optional().describe("Optional duration in seconds"),
      outputDir: z.string().optional().describe("Optional output directory (defaults to $AE_BRIDGE_HOME/sfx)"),
      fileName: z.string().optional().describe("Optional output filename (.wav)"),
      seed: z.number().int().optional().describe("Optional deterministic PRNG seed")
    },
    async (params) => {
      try {
        let safeOutDir = params.outputDir;
        if (safeOutDir) {
          safeOutDir = validateAllowedPath(safeOutDir);
        }
        const generated = generateSfxWavFile(params.type as SfxType, {
          outputDir: safeOutDir,
          fileName: params.fileName,
          duration: params.duration,
          seed: params.seed
        });
        return toolSuccess(generated);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 12. ae_spot_sfx (v2.0 automated sound-design spotting onto After Effects comp timelines)
  server.tool(
    "ae_spot_sfx",
    "Automatically generate and spot synchronized procedural cinema sound effects ('subDrop', 'whoosh', 'riser', 'hit', 'click', 'shimmer') onto an After Effects composition timeline—either from explicit cues or automatically detected from animated layer landings/entrances.",
    {
      compRef: compRefSchema.optional(),
      autoDetect: z.boolean().optional().default(true).describe("When true and cues are omitted, scans animated layers in the comp to auto-detect impact/entrance timestamps"),
      cues: z.array(
        z.object({
          time: z.number().min(0).describe("Target visual impact timestamp in seconds"),
          type: z.enum(SFX_TYPES).describe("SFX preset type"),
          levelDb: z.number().min(-60).max(12).optional().default(-6).describe("Audio level in dB (default -6 dB)"),
          duration: z.number().min(0.05).max(8).optional().describe("Optional SFX duration override in seconds"),
          name: z.string().optional().describe("Optional custom layer name")
        })
      ).optional().describe("Explicit SFX cue list. If omitted and autoDetect=true, cues are discovered from comp animations."),
      defaultLevelDb: z.number().min(-60).max(12).optional().default(-6).describe("Default audio gain in dB for auto-detected cues (default -6 dB)"),
      maxAutoCues: z.number().int().min(1).max(40).optional().default(16).describe("Maximum number of auto-detected cues to spot (default 16)"),
      outputDir: z.string().optional().describe("Optional directory for generated WAV files (defaults to $AE_BRIDGE_HOME/sfx)")
    },
    async (params) => {
      try {
        let safeOutDir = params.outputDir;
        if (safeOutDir) {
          safeOutDir = validateAllowedPath(safeOutDir);
        }

        let cueList = params.cues ? [...params.cues] : [];
        let autoDetectedFromComp = false;

        if (cueList.length === 0 && params.autoDetect !== false) {
          const detected = (await callAE("ae_detect_comp_impact_cues", {
            compRef: params.compRef,
            maxCues: params.maxAutoCues ?? 16
          })) as { cues?: Array<{ time: number; layerName: string; suggestedType: SfxType }> };

          autoDetectedFromComp = true;
          const rawCues = Array.isArray(detected?.cues) ? detected.cues : [];
          cueList = rawCues.map((c, idx) => ({
            time: c.time,
            type: (SFX_TYPES.includes(c.suggestedType) ? c.suggestedType : "hit") as SfxType,
            levelDb: params.defaultLevelDb ?? -6,
            name: `SFX_${c.suggestedType || "hit"}_${idx + 1}_${c.layerName}`.slice(0, 48)
          }));
        }

        if (cueList.length === 0) {
          return toolSuccess({
            autoDetectedFromComp,
            placedCount: 0,
            message: "No explicit cues provided and no animated impact cues detected in the composition.",
            layers: []
          });
        }

        // Synthesize unique WAV per (type, duration) so AE reuses identical footage items cleanly
        const synthCache = new Map<string, ReturnType<typeof generateSfxWavFile>>();
        const spotItems = cueList.map((cue, idx) => {
          const cacheKey = `${cue.type}:${cue.duration ?? "default"}`;
          let wav = synthCache.get(cacheKey);
          if (!wav) {
            wav = generateSfxWavFile(cue.type, {
              outputDir: safeOutDir,
              fileName: `ae_bridge_${cue.type}_${cue.duration ?? "std"}.wav`,
              duration: cue.duration,
              seed: 1000 + idx * 73
            });
            synthCache.set(cacheKey, wav);
          }
          // Align the SFX's peak impact instant directly to the target visual cue time
          const alignedStart = Math.max(0, Number((cue.time - wav.peakTimeOffset).toFixed(4)));
          return {
            filePath: wav.filePath,
            time: cue.time,
            startTime: alignedStart,
            type: cue.type,
            levelDb: cue.levelDb ?? params.defaultLevelDb ?? -6,
            name: cue.name || `SFX_${cue.type}_${idx + 1}`
          };
        });

        const placed = await callAE("ae_spot_sfx_layers", {
          compRef: params.compRef,
          items: spotItems
        });

        return toolSuccess({
          autoDetectedFromComp,
          synthesizedFiles: Array.from(synthCache.values()).map((w) => ({
            type: w.type,
            filePath: w.filePath,
            duration: w.duration,
            peakTimeOffset: w.peakTimeOffset
          })),
          placement: placed
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 13. ae_add_audio_effect
  server.tool(
    "ae_add_audio_effect",
    "Apply a native After Effects audio effect (Parametric EQ, Reverb, High-Low Pass, Delay, Bass & Treble, Flange & Chorus, Stereo Mixer, Tone) with optional broadcast sound-design presets.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.describe("Target audio or AV layer"),
      effect: z
        .enum([
          "parametricEq",
          "reverb",
          "highLowPass",
          "delay",
          "bassTreble",
          "flangeChorus",
          "stereoMixer",
          "tone"
        ])
        .optional()
        .describe("Native AE audio effect type (automatically inferred if preset is provided)"),
      preset: z
        .enum([
          "none",
          "voiceBroadcast",
          "cinematicRoom",
          "underwaterMuffle",
          "telephoneRadio",
          "subBoost",
          "wideEcho"
        ])
        .optional()
        .default("none")
        .describe("Curated audio effect preset"),
      name: z.string().optional().describe("Optional display name for the audio effect"),
      properties: z.record(z.number()).optional().describe("Optional direct parameter overrides (e.g. { 'Wet Out': 25, 'Cutoff Frequency': 500 })")
    },
    async (params) => {
      try {
        const result = await callAE("ae_add_audio_effect", params);
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
