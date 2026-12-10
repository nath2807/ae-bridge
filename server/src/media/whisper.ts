/**
 * Whisper.cpp Speech-to-Text Adapter & Multi-Format Word-Timestamp Parser (B3 — v2.4).
 * Targets whisper.cpp CUDA CLI (-ojf JSON full output, -ml 1 word alignment) with graceful
 * fallback to SRT/VTT/rawTranscript or OpenAI Whisper JSON when binary/models aren't present.
 */

import fs from "fs";
import os from "os";
import path from "path";
import { execFile, execFileSync } from "child_process";
import { promisify } from "util";
import { getAeBridgeHome } from "../utils/paths.js";
import { validateAllowedPath } from "../utils/toolSafety.js";
import { computeMediaCacheKey, readMediaArtifact, writeMediaArtifact } from "./cache.js";

const execFileAsync = promisify(execFile);

export interface TranscriptWord {
  word: string;
  start: number;
  end: number;
  confidence: number;
}

export interface TranscriptSegment {
  text: string;
  start: number;
  end: number;
  words: TranscriptWord[];
}

export interface TranscriptResult {
  source: "whisper.cpp" | "whisper_json" | "srt_vtt" | "manual_fallback";
  language: string;
  model?: string;
  duration: number;
  words: TranscriptWord[];
  segments: TranscriptSegment[];
  message?: string;
}

export interface WhisperInstallStatus {
  binaryPath: string | null;
  version: string | null;
  modelsDir: string;
  availableModels: string[];
  cudaLikely: boolean;
}

export function getWhisperModelsDir(): string {
  return path.join(getAeBridgeHome(), "models");
}

export function detectWhisperCppStatus(): WhisperInstallStatus {
  const home = getAeBridgeHome();
  const modelsDir = getWhisperModelsDir();
  const binNames =
    process.platform === "win32"
      ? ["whisper-cli.exe", "main.exe", "whisper.exe"]
      : ["whisper-cli", "whisper-cpp", "main", "whisper"];

  let binaryPath: string | null = null;
  const envPaths = [process.env.AE_BRIDGE_WHISPER_CPP, process.env.WHISPER_PATH].filter(
    (p): p is string => Boolean(p)
  );
  for (const p of envPaths) {
    if (fs.existsSync(p)) {
      binaryPath = p;
      break;
    }
  }
  if (!binaryPath) {
    const localBinDir = path.join(home, "bin", "whisper");
    for (const name of binNames) {
      const candidate = path.join(localBinDir, name);
      if (fs.existsSync(candidate)) {
        binaryPath = candidate;
        break;
      }
    }
  }
  if (!binaryPath) {
    const cmd = process.platform === "win32" ? "where.exe" : "which";
    for (const name of ["whisper-cli", "whisper"]) {
      try {
        const out = execFileSync(cmd, [name], { encoding: "utf-8", windowsHide: true, timeout: 2500 });
        const first = out
          .split(/\r?\n/)
          .map((l) => l.trim())
          .find((l) => l.length > 0 && fs.existsSync(l));
        if (first) {
          binaryPath = first;
          break;
        }
      } catch {}
    }
  }

  let version: string | null = null;
  let cudaLikely = false;
  if (binaryPath) {
    try {
      const out = execFileSync(binaryPath, ["--help"], {
        encoding: "utf-8",
        windowsHide: true,
        timeout: 2500
      });
      cudaLikely = /cuda|gpu|cublas/i.test(out);
      version = "whisper.cpp";
    } catch {}
  }

  const availableModels: string[] = [];
  if (fs.existsSync(modelsDir)) {
    for (const f of fs.readdirSync(modelsDir)) {
      if (f.endsWith(".bin") && f.startsWith("ggml-")) {
        availableModels.push(f);
      }
    }
  }

  return { binaryPath, version, modelsDir, availableModels, cudaLikely };
}

function parseTimestampSec(raw: string | number): number {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const s = String(raw || "").trim();
  const m = s.match(/(?:(\d+):)?(\d+):(\d+)[,.](\d+)/);
  if (m) {
    const h = m[1] ? parseInt(m[1], 10) : 0;
    const min = parseInt(m[2], 10);
    const sec = parseInt(m[3], 10);
    const ms = parseInt(m[4].padEnd(3, "0").slice(0, 3), 10);
    return Math.round((h * 3600 + min * 60 + sec + ms / 1000) * 1000) / 1000;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Parses whisper.cpp `-ojf` (JSON full output with `transcription[].tokens[]` and offsets)
 * OR OpenAI Whisper JSON (`segments[].words[]`) into unified word-level timestamps.
 */
export function parseWhisperJson(rawJson: string | Record<string, any>): TranscriptResult {
  const data = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  const words: TranscriptWord[] = [];
  const segments: TranscriptSegment[] = [];

  // Format A: whisper.cpp -ojf (`transcription: [{ timestamps/offsets, text, tokens: [...] }]`)
  if (Array.isArray(data?.transcription)) {
    for (const seg of data.transcription) {
      const segStart =
        seg?.offsets?.from !== undefined
          ? Number(seg.offsets.from) / 1000
          : parseTimestampSec(seg?.timestamps?.from ?? 0);
      const segEnd =
        seg?.offsets?.to !== undefined
          ? Number(seg.offsets.to) / 1000
          : parseTimestampSec(seg?.timestamps?.to ?? segStart);
      const segWords: TranscriptWord[] = [];

      if (Array.isArray(seg.tokens) && seg.tokens.length > 0) {
        // Merge BPE sub-word tokens (tokens without leading space attach to previous word)
        let curWord: TranscriptWord | null = null;
        for (const tok of seg.tokens) {
          const textRaw = String(tok.text ?? "");
          if (!textRaw || /^\[_?[A-Z0-9_]+\]$/.test(textRaw.trim())) continue;
          const tStart =
            tok?.offsets?.from !== undefined
              ? Number(tok.offsets.from) / 1000
              : parseTimestampSec(tok?.timestamps?.from ?? segStart);
          const tEnd =
            tok?.offsets?.to !== undefined
              ? Number(tok.offsets.to) / 1000
              : parseTimestampSec(tok?.timestamps?.to ?? tStart);
          const conf = typeof tok.p === "number" ? Math.round(tok.p * 1000) / 1000 : 0.9;

          const startsNew = /^\s/.test(textRaw) || curWord === null;
          const clean = textRaw.trim();
          if (!clean) continue;

          if (startsNew || /^[.,!?;:]+$/.test(clean) || !curWord) {
            if (/^[.,!?;:]+$/.test(clean) && curWord) {
              curWord.word += clean;
              curWord.end = Math.max(curWord.end, tEnd);
            } else {
              if (curWord) segWords.push(curWord);
              curWord = { word: clean, start: round3(tStart), end: round3(Math.max(tStart + 0.04, tEnd)), confidence: conf };
            }
          } else {
            curWord.word += clean;
            curWord.end = round3(Math.max(curWord.end, tEnd));
            curWord.confidence = round3((curWord.confidence + conf) / 2);
          }
        }
        if (curWord) segWords.push(curWord);
      } else {
        // Uniform split fallback if tokens array absent
        const textTokens = String(seg.text ?? "").trim().split(/\s+/).filter(Boolean);
        const step = textTokens.length > 0 ? Math.max(0.05, (segEnd - segStart) / textTokens.length) : 0;
        textTokens.forEach((w, idx) => {
          segWords.push({
            word: w,
            start: round3(segStart + idx * step),
            end: round3(segStart + (idx + 1) * step),
            confidence: 0.85
          });
        });
      }

      words.push(...segWords);
      segments.push({
        text: String(seg.text ?? segWords.map((w) => w.word).join(" ")).trim(),
        start: round3(segStart),
        end: round3(segEnd),
        words: segWords
      });
    }
  } else if (Array.isArray(data?.segments)) {
    // Format B: OpenAI Whisper JSON (`segments[].words[]`)
    for (const seg of data.segments) {
      const segStart = Number(seg.start ?? 0);
      const segEnd = Number(seg.end ?? segStart);
      const segWords: TranscriptWord[] = [];
      if (Array.isArray(seg.words) && seg.words.length > 0) {
        for (const w of seg.words) {
          const clean = String(w.word ?? w.text ?? "").trim();
          if (!clean) continue;
          segWords.push({
            word: clean,
            start: round3(Number(w.start ?? segStart)),
            end: round3(Number(w.end ?? segEnd)),
            confidence: round3(Number(w.probability ?? w.confidence ?? 0.9))
          });
        }
      } else {
        const toks = String(seg.text ?? "").trim().split(/\s+/).filter(Boolean);
        const step = toks.length > 0 ? Math.max(0.05, (segEnd - segStart) / toks.length) : 0;
        toks.forEach((w, idx) => {
          segWords.push({
            word: w,
            start: round3(segStart + idx * step),
            end: round3(segStart + (idx + 1) * step),
            confidence: 0.85
          });
        });
      }
      words.push(...segWords);
      segments.push({
        text: String(seg.text ?? "").trim(),
        start: round3(segStart),
        end: round3(segEnd),
        words: segWords
      });
    }
  } else if (Array.isArray(data?.words)) {
    // Format C: Flat word array fixture
    for (const w of data.words) {
      words.push({
        word: String(w.word ?? "").trim(),
        start: round3(Number(w.start ?? 0)),
        end: round3(Number(w.end ?? 0)),
        confidence: round3(Number(w.confidence ?? 0.9))
      });
    }
    if (words.length > 0) {
      segments.push({
        text: words.map((w) => w.word).join(" "),
        start: words[0].start,
        end: words[words.length - 1].end,
        words: [...words]
      });
    }
  }

  const duration = words.length > 0 ? words[words.length - 1].end : segments.length > 0 ? segments[segments.length - 1].end : 0;
  return {
    source: Array.isArray(data?.transcription) ? "whisper.cpp" : "whisper_json",
    language: String(data?.result?.language ?? data?.language ?? "en"),
    duration: round3(duration),
    words,
    segments
  };
}

/**
 * Parses SRT or WebVTT subtitles into word-level TranscriptResult.
 */
export function parseSrtOrVttTranscript(raw: string, language = "en"): TranscriptResult {
  const blocks = raw.replace(/^WEBVTT[^\n]*\n+/i, "").trim().split(/\r?\n\r?\n/);
  const words: TranscriptWord[] = [];
  const segments: TranscriptSegment[] = [];

  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx < 0) continue;
    const [rawStart, rawEnd] = lines[timeIdx].split("-->").map((s) => s.trim().split(/\s+/)[0]);
    const start = parseTimestampSec(rawStart);
    const end = Math.max(start + 0.05, parseTimestampSec(rawEnd));
    const text = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    if (!text) continue;

    const toks = text.split(/\s+/).filter(Boolean);
    const step = (end - start) / Math.max(1, toks.length);
    const segWords: TranscriptWord[] = toks.map((w, idx) => ({
      word: w,
      start: round3(start + idx * step),
      end: round3(start + (idx + 1) * step),
      confidence: 0.92
    }));
    words.push(...segWords);
    segments.push({ text, start: round3(start), end: round3(end), words: segWords });
  }

  return {
    source: "srt_vtt",
    language,
    duration: segments.length > 0 ? segments[segments.length - 1].end : 0,
    words,
    segments
  };
}

/**
 * Transcribes a media file via whisper.cpp (caching to ~/.ae-bridge/media-index/)
 * or parses rawTranscript / JSON fixture cleanly.
 */
export async function transcribeMedia(options: {
  file?: string;
  rawTranscript?: string;
  language?: string;
  model?: "turbo" | "small";
  vocabulary?: string[];
  forceRefresh?: boolean;
}): Promise<TranscriptResult> {
  const language = options.language ?? "en";

  if (options.rawTranscript && options.rawTranscript.trim()) {
    const trimmed = options.rawTranscript.trim();
    if (trimmed.startsWith("{")) {
      return parseWhisperJson(trimmed);
    }
    return parseSrtOrVttTranscript(trimmed, language);
  }

  if (!options.file) {
    throw new Error("Either 'file' or 'rawTranscript' must be provided to transcribe.");
  }

  const safePath = validateAllowedPath(options.file);
  if (!fs.existsSync(safePath)) {
    throw new Error(`Audio/video file not found: ${safePath}`);
  }

  // Allow direct JSON / SRT / VTT sidecar input seamlessly
  const ext = path.extname(safePath).toLowerCase();
  if (ext === ".json") {
    return parseWhisperJson(fs.readFileSync(safePath, "utf-8"));
  }
  if (ext === ".srt" || ext === ".vtt") {
    return parseSrtOrVttTranscript(fs.readFileSync(safePath, "utf-8"), language);
  }

  const cacheKey = computeMediaCacheKey(safePath);
  if (!options.forceRefresh) {
    const cached = readMediaArtifact<TranscriptResult>(cacheKey, "transcript");
    if (cached) return cached;
  }

  const status = detectWhisperCppStatus();
  const modelFile =
    options.model === "small" ? "ggml-small.en.bin" : "ggml-large-v3-turbo.bin";
  const modelPath = path.join(status.modelsDir, modelFile);

  if (!status.binaryPath || !fs.existsSync(modelPath)) {
    return {
      source: "manual_fallback",
      language,
      model: modelFile,
      duration: 0,
      words: [],
      segments: [],
      message:
        `whisper.cpp binary or model '${modelFile}' not installed yet. ` +
        `Place whisper-cli.exe in ~/.ae-bridge/bin/whisper/ (or set AE_BRIDGE_WHISPER_CPP) and '${modelFile}' in ~/.ae-bridge/models/, ` +
        `or pass 'rawTranscript' (SRT, VTT, or whisper JSON).`
    };
  }

  const tmpOutPrefix = path.join(os.tmpdir(), `aeb_whisper_${Date.now()}`);
  const args = [
    "-m", modelPath,
    "-f", safePath,
    "-l", language,
    "-ojf",
    "-ml", "1",
    "-of", tmpOutPrefix
  ];
  if (options.vocabulary && options.vocabulary.length > 0) {
    args.push("--prompt", options.vocabulary.join(", "));
  }

  await execFileAsync(status.binaryPath, args, {
    windowsHide: true,
    timeout: 180000
  });

  const outJsonPath = `${tmpOutPrefix}.json`;
  if (!fs.existsSync(outJsonPath)) {
    throw new Error("whisper.cpp finished without generating JSON output.");
  }
  try {
    const parsed = parseWhisperJson(fs.readFileSync(outJsonPath, "utf-8"));
    parsed.model = modelFile;
    writeMediaArtifact(cacheKey, "transcript", parsed);
    return parsed;
  } finally {
    try {
      fs.unlinkSync(outJsonPath);
    } catch {}
  }
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
