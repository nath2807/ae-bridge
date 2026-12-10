/**
 * Cut Plan Data Model & Versioned Persistence (B4 — v2.4).
 * OTIO-compatible timeline JSON stored immutably at ~/.ae-bridge/edits/<id>/v<n>.json.
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import { z } from "zod";
import { getAeBridgeHome } from "../utils/paths.js";

export const editStrategyNameSchema = z.enum([
  "talkingHead",
  "musicMontage",
  "trailer",
  "socialShort",
  "interviewDoc",
  "highlightReel"
]);
export type EditStrategyName = z.infer<typeof editStrategyNameSchema>;

export const trackIdSchema = z.enum(["V1", "V2", "V3", "V4", "A1", "A2", "A3", "A4"]);
export type TrackId = z.infer<typeof trackIdSchema>;

export const clipTransformSchema = z.object({
  scale: z.number().positive().optional(),
  position: z.tuple([z.number(), z.number()]).optional(),
  punchIn: z.boolean().optional(),
  saliencyKeyframes: z.array(z.object({ time: z.number(), cx: z.number(), cy: z.number() })).optional()
});

export const clipTransitionSchema = z.object({
  type: z.enum(["crossDissolve", "dipToBlack", "dipToWhite", "whipPan", "slideLeft", "zoomIn", "linearWipe"]),
  duration: z.number().min(0.04).max(3.0)
});

export const cutPlanClipSchema = z.object({
  id: z.string().min(1),
  track: trackIdSchema,
  mediaRef: z.object({
    file: z.string(),
    shotId: z.string().optional(),
    itemId: z.number().int().optional(),
    dHash: z.string().optional(),
    shotScore: z.number().optional(),
    isBlack: z.boolean().optional(),
    isFrozen: z.boolean().optional(),
    meanLab: z.tuple([z.number(), z.number(), z.number()]).optional()
  }),
  sourceIn: z.number().min(0),
  sourceOut: z.number().positive(),
  recordIn: z.number().min(0),
  speed: z.number().positive().default(1.0),
  transform: clipTransformSchema.optional(),
  transitionIn: clipTransitionSchema.optional(),
  audioOffset: z.number().optional(), // negative = J-cut audio lead, positive = L-cut lag
  gainDb: z.number().optional(),
  locked: z.boolean().default(false),
  titleSpec: z.record(z.any()).optional(),
  caption: z
    .object({
      text: z.string(),
      words: z.array(z.object({ word: z.string(), start: z.number(), end: z.number() })).optional(),
      style: z.enum(["subtitle", "social", "karaoke"]).default("subtitle")
    })
    .optional(),
  reason: z.string().min(1)
});
export type CutPlanClip = z.infer<typeof cutPlanClipSchema>;

export const cutPlanTrackSchema = z.object({
  id: trackIdSchema,
  kind: z.enum(["video", "audio"]),
  role: z.string(),
  clips: z.array(cutPlanClipSchema).default([])
});
export type CutPlanTrack = z.infer<typeof cutPlanTrackSchema>;

export const cutPlanMarkerSchema = z.object({
  time: z.number().min(0),
  label: z.string(),
  kind: z.enum(["section", "beat", "downbeat", "hit", "chapter"]).default("section")
});

export const cutPlanSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  fps: z.number().positive().default(24),
  resolution: z.tuple([z.number().int().positive(), z.number().int().positive()]).default([1920, 1080]),
  aspect: z.enum(["16:9", "2.39:1", "9:16", "1:1", "4:5"]).default("16:9"),
  duration: z.number().min(0),
  targetDuration: z.number().positive().optional(),
  strategy: editStrategyNameSchema,
  tracks: z.array(cutPlanTrackSchema),
  markers: z.array(cutPlanMarkerSchema).default([]),
  version: z.number().int().min(1).default(1),
  history: z
    .array(
      z.object({
        version: z.number().int().min(1),
        timestamp: z.string(),
        summary: z.string()
      })
    )
    .default([])
});
export type CutPlan = z.infer<typeof cutPlanSchema>;

export function createEmptyTracks(): CutPlanTrack[] {
  return [
    { id: "V1", kind: "video", role: "A-roll / Primary Video", clips: [] },
    { id: "V2", kind: "video", role: "B-roll / Cutaways", clips: [] },
    { id: "V3", kind: "video", role: "Graphics / Titles", clips: [] },
    { id: "V4", kind: "video", role: "Captions", clips: [] },
    { id: "A1", kind: "audio", role: "Dialogue / VO", clips: [] },
    { id: "A2", kind: "audio", role: "Music", clips: [] },
    { id: "A3", kind: "audio", role: "SFX", clips: [] },
    { id: "A4", kind: "audio", role: "Room Tone", clips: [] }
  ];
}

export function getClipRecordDuration(clip: CutPlanClip): number {
  const speed = Math.max(0.05, clip.speed || 1);
  return Math.max(0, (clip.sourceOut - clip.sourceIn) / speed);
}

export function getClipRecordOut(clip: CutPlanClip): number {
  return round3(clip.recordIn + getClipRecordDuration(clip));
}

export function recomputePlanDuration(plan: CutPlan): number {
  let maxEnd = 0;
  for (const track of plan.tracks) {
    for (const c of track.clips) {
      const end = getClipRecordOut(c);
      if (end > maxEnd) maxEnd = end;
    }
  }
  plan.duration = round3(maxEnd);
  return plan.duration;
}

export function generatePlanId(prefix = "plan"): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`;
}

export function getEditsRootDir(): string {
  const dir = path.join(getAeBridgeHome(), "edits");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getPlanDir(planId: string): string {
  const safeId = path.basename(planId).replace(/[^A-Za-z0-9_-]/g, "_");
  const dir = path.join(getEditsRootDir(), safeId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function saveCutPlanVersion(plan: CutPlan, summary?: string): { plan: CutPlan; filePath: string } {
  const validated = cutPlanSchema.parse(plan);
  recomputePlanDuration(validated);
  if (
    validated.history.length === 0 ||
    validated.history[validated.history.length - 1].version !== validated.version
  ) {
    validated.history.push({
      version: validated.version,
      timestamp: new Date().toISOString(),
      summary: summary ?? `Saved version ${validated.version}`
    });
  }
  const dir = getPlanDir(validated.id);
  const filePath = path.join(dir, `v${validated.version}.json`);
  fs.writeFileSync(filePath, JSON.stringify(validated, null, 2), "utf-8");
  return { plan: validated, filePath };
}

export function loadCutPlanVersion(planId: string, version?: number): CutPlan | null {
  const dir = path.join(getEditsRootDir(), path.basename(planId).replace(/[^A-Za-z0-9_-]/g, "_"));
  if (!fs.existsSync(dir)) return null;

  let targetVersion = version;
  if (targetVersion === undefined) {
    const files = fs
      .readdirSync(dir)
      .map((f) => f.match(/^v(\d+)\.json$/))
      .filter((m): m is RegExpMatchArray => Boolean(m))
      .map((m) => Number(m[1]))
      .sort((a, b) => b - a);
    if (files.length === 0) return null;
    targetVersion = files[0];
  }

  const filePath = path.join(dir, `v${targetVersion}.json`);
  if (!fs.existsSync(filePath)) return null;
  return cutPlanSchema.parse(JSON.parse(fs.readFileSync(filePath, "utf-8")));
}

export function listCutPlanVersions(planId: string): number[] {
  const dir = path.join(getEditsRootDir(), path.basename(planId).replace(/[^A-Za-z0-9_-]/g, "_"));
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((f) => f.match(/^v(\d+)\.json$/))
    .filter((m): m is RegExpMatchArray => Boolean(m))
    .map((m) => Number(m[1]))
    .sort((a, b) => a - b);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
