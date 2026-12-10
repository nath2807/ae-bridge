import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE } from "../bridge.js";
import { toolSuccess, toolError } from "./schemas.js";
import {
  clearMediaCache,
  getMediaCacheStatus,
  loadUnifiedMediaIndex,
  readMediaArtifact
} from "../media/cache.js";
import { ingestMediaFiles } from "../media/probe.js";
import {
  analyzeMediaShots,
  applyShotTags,
  buildShotContactSheet,
  type FileShotsAnalysis,
  type ShotRecord
} from "../media/visual.js";
import { transcribeMedia } from "../media/whisper.js";
import { analyzeSpeechCleanup } from "../media/speech.js";
import { analyzeMusicFile } from "../media/music.js";
import { analyzeMediaLoudness } from "../media/loudness.js";

export function registerMediaTools(server: McpServer): void {
  // 1. media_ingest
  server.tool(
    "media_ingest",
    "Probe a folder or file list with ffprobe (codec, fps, VFR detection, duration, channels, color metadata), classify each asset (a_roll_candidate, b_roll, music, voiceover, sfx, still), update ~/.ae-bridge/media-index/, and optionally import into AE bins.",
    {
      folder: z.string().optional().describe("Directory path to scan for media assets"),
      files: z.array(z.string()).optional().describe("Explicit array of media file paths to ingest"),
      recursive: z.boolean().optional().default(true).describe("Recurse into subdirectories when scanning folder"),
      kinds: z.array(z.enum(["video", "audio", "image"])).optional().default(["video", "audio", "image"]),
      importToAE: z.boolean().optional().default(false).describe("Also import discovered files into organized After Effects bins")
    },
    async (params) => {
      try {
        if (!params.folder && (!params.files || params.files.length === 0)) {
          return toolError("Provide either 'folder' or a non-empty 'files' array to media_ingest.");
        }
        const { probes, vfrWarnings } = await ingestMediaFiles({
          folder: params.folder,
          files: params.files,
          recursive: params.recursive,
          kinds: params.kinds
        });

        let aeImport: unknown = null;
        if (params.importToAE && probes.length > 0) {
          aeImport = await callAE("ae_import_files", {
            paths: probes.map((p) => p.filePath),
            folderName: "AutoEdit_Ingest",
            asSequence: false
          });
        }

        return toolSuccess({
          ingestedCount: probes.length,
          vfrWarnings,
          probes,
          aeImport
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. media_index_get
  server.tool(
    "media_index_get",
    "Return the unified local media analysis index with per-file probe metadata and cached analysis artifact status (shots, transcript, music, loudness).",
    {},
    async () => {
      try {
        const index = loadUnifiedMediaIndex();
        const entries = Object.entries(index.files).map(([cacheKey, entry]) => ({
          cacheKey,
          filePath: entry.probe?.filePath,
          fileName: entry.probe?.fileName,
          role: entry.probe?.role,
          kind: entry.probe?.kind,
          duration: entry.probe?.duration,
          isVfr: entry.probe?.isVfr ?? false,
          hasShots: Boolean(readMediaArtifact(cacheKey, "shots")),
          hasTranscript: Boolean(readMediaArtifact(cacheKey, "transcript")),
          hasMusic: Boolean(readMediaArtifact(cacheKey, "music")),
          hasLoudness: Boolean(readMediaArtifact(cacheKey, "loudness"))
        }));
        return toolSuccess({
          updatedAt: index.updatedAt,
          count: entries.length,
          entries
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. media_cache_status
  server.tool(
    "media_cache_status",
    "Inspect or clear the content-addressed media analysis cache (~/.ae-bridge/media-index/, default 5 GB LRU cap).",
    {
      action: z.enum(["status", "clear"]).optional().default("status"),
      cacheKey: z.string().optional().describe("Optional specific cacheKey to clear when action='clear'")
    },
    async (params) => {
      try {
        if (params.action === "clear") {
          const cleared = clearMediaCache(params.cacheKey);
          return toolSuccess({ action: "clear", ...cleared, status: getMediaCacheStatus() });
        }
        return toolSuccess(getMediaCacheStatus());
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. media_analyze_shots
  server.tool(
    "media_analyze_shots",
    "Detect shot boundaries (scdet/blackdetect/freezedetect), compute Laplacian sharpness, exposure, motion energy, 64-bit dHash, Lab color signature, smoothed saliency track, 3 cached thumbnails per shot, and 0–100 quality scores.",
    {
      files: z.array(z.string()).optional().describe("Specific video/image files to analyze"),
      indexAll: z.boolean().optional().default(false).describe("Analyze every video/image file currently in the unified media index"),
      sensitivity: z.number().min(0.05).max(1.0).optional().default(0.5),
      forceRefresh: z.boolean().optional().default(false)
    },
    async (params) => {
      try {
        let targets = params.files ? [...params.files] : [];
        if (params.indexAll || targets.length === 0) {
          const idx = loadUnifiedMediaIndex();
          for (const entry of Object.values(idx.files)) {
            if (entry.probe?.filePath && (entry.probe.kind === "video" || entry.probe.kind === "image")) {
              targets.push(entry.probe.filePath);
            }
          }
        }
        targets = Array.from(new Set(targets));
        if (targets.length === 0) {
          return toolError("No video/image files supplied or found in media index. Run media_ingest first.");
        }

        const results: FileShotsAnalysis[] = [];
        for (const f of targets) {
          results.push(
            await analyzeMediaShots(f, {
              sensitivity: params.sensitivity,
              forceRefresh: params.forceRefresh
            })
          );
        }
        const totalShots = results.reduce((acc, r) => acc + r.shots.length, 0);
        return toolSuccess({ fileCount: results.length, totalShots, results });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. media_contact_sheet
  server.tool(
    "media_contact_sheet",
    "Generate a numbered contact sheet PNG from cached shot thumbnails (up to 24 shots per sheet, zero AE render) for multimodal agent semantic tagging.",
    {
      cacheKeys: z.array(z.string()).optional().describe("Optional list of cacheKeys to include (defaults to all analyzed shots)"),
      columns: z.number().int().min(1).max(6).optional().default(4),
      thumbWidth: z.number().int().min(120).max(320).optional().default(240),
      batchOffset: z.number().int().min(0).optional().default(0),
      includeImage: z.boolean().optional().default(true)
    },
    async (params) => {
      try {
        const index = loadUnifiedMediaIndex();
        const keys = params.cacheKeys && params.cacheKeys.length > 0 ? params.cacheKeys : Object.keys(index.files);
        const allShots: ShotRecord[] = [];
        for (const k of keys) {
          const analysis = readMediaArtifact<FileShotsAnalysis>(k, "shots");
          if (analysis?.shots) allShots.push(...analysis.shots);
        }
        if (allShots.length === 0) {
          return toolSuccess({
            count: 0,
            shotsIncluded: [],
            message: "No analyzed shots found in cache. Run media_analyze_shots first."
          });
        }
        const sheet = await buildShotContactSheet(allShots, {
          columns: params.columns,
          thumbWidth: params.thumbWidth,
          batchOffset: params.batchOffset
        });
        const content: any[] = [
          {
            type: "text" as const,
            text: JSON.stringify({ count: sheet.count, shotsIncluded: sheet.shotsIncluded }, null, 2)
          }
        ];
        if (params.includeImage !== false) {
          content.push({ type: "image" as const, data: sheet.imageBase64, mimeType: "image/png" });
        }
        return { content };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. media_tag_shots
  server.tool(
    "media_tag_shots",
    "Store semantic visual labels (subjects, action, setting, shotSize, mood, keywords, usable) on analyzed shots inside cached shots.json files.",
    {
      tags: z
        .array(
          z.object({
            shotId: z.string().min(1),
            subjects: z.array(z.string()).optional(),
            action: z.string().optional(),
            setting: z.string().optional(),
            shotSize: z.enum(["ECU", "CU", "MCU", "MS", "WS", "EWS"]).optional(),
            mood: z.string().optional(),
            keywords: z.array(z.string()).optional(),
            usable: z.boolean().optional()
          })
        )
        .min(1)
    },
    async (params) => {
      try {
        const res = applyShotTags(params.tags);
        return toolSuccess(res);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. media_transcribe
  server.tool(
    "media_transcribe",
    "Transcribe speech with word-level timestamps via whisper.cpp (or parse SRT/VTT/whisper JSON) and run non-destructive filler, false-start, and long-pause speech clean-up analysis.",
    {
      file: z.string().optional().describe("Path to audio/video/JSON/SRT/VTT file"),
      rawTranscript: z.string().optional().describe("Inline SRT, VTT, or whisper JSON string"),
      language: z.string().optional().default("en"),
      model: z.enum(["turbo", "small"]).optional().default("turbo"),
      vocabulary: z.array(z.string()).optional().describe("Custom names or technical jargon prompt"),
      includeCleanup: z.boolean().optional().default(true).describe("Include filler/false-start/pause removal suggestions"),
      fps: z.number().positive().optional().default(24)
    },
    async (params) => {
      try {
        const transcript = await transcribeMedia({
          file: params.file,
          rawTranscript: params.rawTranscript,
          language: params.language,
          model: params.model,
          vocabulary: params.vocabulary
        });
        const cleanup =
          params.includeCleanup && transcript.words.length > 0
            ? analyzeSpeechCleanup(transcript.words, { fps: params.fps })
            : null;
        return toolSuccess({ transcript, cleanup });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. media_analyze_music
  server.tool(
    "media_analyze_music",
    "Analyze a music track for BPM, Ellis dynamic-programming beat times, 4/4 or 3/4 downbeats, Foote novelty sections (intro/build/drop/break/outro), normalized per-beat energy curve, and hit points.",
    {
      file: z.string().min(1).describe("Path to music audio file (.wav natively or .mp3/.m4a via FFmpeg)"),
      bpmHint: z.number().min(50).max(220).optional().describe("Optional approximate BPM prior"),
      forceRefresh: z.boolean().optional().default(false)
    },
    async (params) => {
      try {
        const analysis = await analyzeMusicFile(params.file, {
          bpmHint: params.bpmHint,
          forceRefresh: params.forceRefresh
        });
        return toolSuccess(analysis);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. media_loudness
  server.tool(
    "media_loudness",
    "Measure integrated LUFS, loudness range (LRA), true peak (dBTP), and short-term loudness curve via native ITU-R BS.1770-4 (for WAV) or FFmpeg ebur128.",
    {
      file: z.string().min(1).describe("Path to audio or video file"),
      forceRefresh: z.boolean().optional().default(false)
    },
    async (params) => {
      try {
        const res = await analyzeMediaLoudness(params.file, { forceRefresh: params.forceRefresh });
        return toolSuccess(res);
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
