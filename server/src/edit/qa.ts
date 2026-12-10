/**
 * Zero-Render Edit QA Engine (B8 — v2.4).
 * Validates all 12 editorial quality rules directly on a CutPlan (and optional AE DOM snapshot):
 *  1. Flash frames (< 4 frames)
 *  2. Unintended jump cuts (adjacent same-shot / dHash <= 10 without punch-in or V2 cover)
 *  3. Audio gaps > 0.25s on A1 when speech is expected
 *  4. Music not ending on a downbeat
 *  5. Shot reuse within 20s
 *  6. ASL outside style range
 *  7. Captions breaking CPS / line / duration rules (§8.3)
 *  8. V3 TitleSpecs failing A7 DOM rules
 *  9. Black or frozen source segments used
 * 10. Low-quality shots (shotScore < 40)
 * 11. Total duration outside target ± 5%
 * 12. Overlapping transitions that break AE
 */

import { areNearDuplicateHashes } from "../media/phash.js";
import type { MusicAnalysisResult } from "../media/music.js";
import { evaluateDesignRubric, type DesignCompSnapshot } from "../design/rubric.js";
import { compileTitleSpec } from "../design/templateEngine.js";
import { titleSpecSchema } from "../design/titleSpec.js";
import {
  getClipRecordDuration,
  getClipRecordOut,
  type CutPlan,
  type CutPlanClip
} from "./cutPlan.js";
import { CAPTION_STANDARDS, PACING_PROFILES } from "./pacing.js";
import type { CutPlanPatchOp } from "./planOps.js";

export type EditQaSeverity = "error" | "warning" | "info";

export interface EditQaIssue {
  severity: EditQaSeverity;
  code: string;
  track?: string;
  clipId?: string;
  time?: number;
  message: string;
  suggestedPatch?: CutPlanPatchOp;
}

export interface EditQaReport {
  planId: string;
  version: number;
  strategy: string;
  renderedFrames: 0;
  editScore: number; // 0..100
  passed: boolean;
  stats: {
    duration: number;
    videoClipCount: number;
    averageShotLengthSec: number;
    transitionRatio: number;
    captionCount: number;
  };
  issues: EditQaIssue[];
  suggestedPatches: CutPlanPatchOp[];
}

export function validateCutPlan(
  plan: CutPlan,
  options?: { music?: MusicAnalysisResult }
): EditQaReport {
  const issues: EditQaIssue[] = [];
  const suggestedPatches: CutPlanPatchOp[] = [];
  let penalty = 0;

  const addIssue = (issue: EditQaIssue, pts: number) => {
    issues.push(issue);
    penalty += pts;
    if (issue.suggestedPatch) suggestedPatches.push(issue.suggestedPatch);
  };

  const fps = Math.max(1, plan.fps || 24);
  const flashThresholdSec = 4 / fps;
  const pacing = PACING_PROFILES[plan.strategy] ?? PACING_PROFILES.highlightReel;

  const v1 = plan.tracks.find((t) => t.id === "V1")?.clips ?? [];
  const v2 = plan.tracks.find((t) => t.id === "V2")?.clips ?? [];
  const v3 = plan.tracks.find((t) => t.id === "V3")?.clips ?? [];
  const v4 = plan.tracks.find((t) => t.id === "V4")?.clips ?? [];
  const a1 = plan.tracks.find((t) => t.id === "A1")?.clips ?? [];
  const a2 = plan.tracks.find((t) => t.id === "A2")?.clips ?? [];

  const allVideoClips = [...v1, ...v2];

  const isCoveredByV2At = (time: number): boolean =>
    v2.some((c) => time >= c.recordIn - 0.05 && time <= getClipRecordOut(c) + 0.05);

  // 1, 9, 10, 12. Per-clip checks on V1 & V2
  for (const track of [v1, v2]) {
    const sorted = [...track].sort((a, b) => a.recordIn - b.recordIn);
    for (let i = 0; i < sorted.length; i++) {
      const c = sorted[i];
      const dur = getClipRecordDuration(c);

      // 1. Flash frames (< 4 frames)
      if (dur < flashThresholdSec - 0.001) {
        addIssue(
          {
            severity: "error",
            code: "FLASH_FRAME",
            track: c.track,
            clipId: c.id,
            time: c.recordIn,
            message: `Clip '${c.id}' is ${(dur * fps).toFixed(1)} frames (< 4-frame flash threshold).`,
            suggestedPatch: { op: "ripple", clipId: c.id, action: "delete" }
          },
          12
        );
      }

      // 9. Black or frozen source segments
      if (c.mediaRef.isBlack || c.mediaRef.isFrozen) {
        addIssue(
          {
            severity: "error",
            code: c.mediaRef.isBlack ? "BLACK_SEGMENT" : "FROZEN_SEGMENT",
            track: c.track,
            clipId: c.id,
            time: c.recordIn,
            message: `Clip '${c.id}' uses a ${c.mediaRef.isBlack ? "black" : "frozen"} source segment.`
          },
          10
        );
      }

      // 10. Low quality shot score (< 40)
      if (typeof c.mediaRef.shotScore === "number" && c.mediaRef.shotScore < 40) {
        addIssue(
          {
            severity: "warning",
            code: "LOW_QUALITY_SHOT",
            track: c.track,
            clipId: c.id,
            time: c.recordIn,
            message: `Clip '${c.id}' has low shot quality score (${c.mediaRef.shotScore} < 40).`
          },
          6
        );
      }

      // 12. Overlapping transition exceeding clip duration
      if (c.transitionIn) {
        const transDur = c.transitionIn.duration;
        if (transDur > dur * 0.5) {
          addIssue(
            {
              severity: "error",
              code: "TRANSITION_OVERLAP_INVALID",
              track: c.track,
              clipId: c.id,
              time: c.recordIn,
              message: `Transition (${transDur}s) exceeds half of clip '${c.id}' duration (${dur.toFixed(2)}s).`,
              suggestedPatch: {
                op: "setTransition",
                clipId: c.id,
                transitionIn: { type: c.transitionIn.type, duration: Math.max(0.08, Math.round(dur * 0.35 * 100) / 100) }
              }
            },
            10
          );
        }
        if (i > 0) {
          const prevDur = getClipRecordDuration(sorted[i - 1]);
          if (transDur > prevDur * 0.5) {
            addIssue(
              {
                severity: "error",
                code: "TRANSITION_OVERLAP_PREV",
                track: c.track,
                clipId: c.id,
                time: c.recordIn,
                message: `Transition (${transDur}s) on '${c.id}' exceeds half of previous clip '${sorted[i - 1].id}'.`
              },
              8
            );
          }
        }
      }
    }
  }

  // 2. Unintended jump cuts on V1 (adjacent clips from same shot/file with dHash <= 10 and no punch-in or V2 cover)
  const v1Sorted = [...v1].sort((a, b) => a.recordIn - b.recordIn);
  for (let i = 1; i < v1Sorted.length; i++) {
    const prev = v1Sorted[i - 1];
    const curr = v1Sorted[i];
    const sameSource =
      (prev.mediaRef.shotId && prev.mediaRef.shotId === curr.mediaRef.shotId) ||
      (prev.mediaRef.file === curr.mediaRef.file &&
        prev.mediaRef.dHash &&
        curr.mediaRef.dHash &&
        areNearDuplicateHashes(prev.mediaRef.dHash, curr.mediaRef.dHash, 10));
    if (sameSource) {
      const scalePrev = prev.transform?.scale ?? 100;
      const scaleCurr = curr.transform?.scale ?? 100;
      const hasPunchIn = Math.abs(scaleCurr - scalePrev) >= 8 || Boolean(curr.transform?.punchIn);
      const hasCover = isCoveredByV2At(curr.recordIn);
      if (!hasPunchIn && !hasCover) {
        addIssue(
          {
            severity: "warning",
            code: "UNINTENDED_JUMP_CUT",
            track: "V1",
            clipId: curr.id,
            time: curr.recordIn,
            message: `Jump cut between '${prev.id}' and '${curr.id}' without punch-in scale shift or V2 B-roll cover.`
          },
          7
        );
      }
    }
  }

  // 3. Audio gaps > 0.25s on A1 when dialogue strategy is active
  if (a1.length >= 2 && (plan.strategy === "talkingHead" || plan.strategy === "interviewDoc")) {
    const a1Sorted = [...a1].sort((a, b) => a.recordIn - b.recordIn);
    for (let i = 1; i < a1Sorted.length; i++) {
      const gap = a1Sorted[i].recordIn - getClipRecordOut(a1Sorted[i - 1]);
      if (gap > 0.25) {
        addIssue(
          {
            severity: "warning",
            code: "DIALOGUE_AUDIO_GAP",
            track: "A1",
            clipId: a1Sorted[i].id,
            time: getClipRecordOut(a1Sorted[i - 1]),
            message: `Audio gap of ${gap.toFixed(2)}s on A1 before '${a1Sorted[i].id}' (> 0.25s).`
          },
          6
        );
      }
    }
  }

  // 4. Music not ending on a downbeat
  if (a2.length > 0 && options?.music && options.music.downbeats.length > 0) {
    const lastMusic = [...a2].sort((a, b) => getClipRecordOut(b) - getClipRecordOut(a))[0];
    const musicEnd = lastMusic.sourceOut;
    const minDist = Math.min(
      ...options.music.downbeats.map((db) => Math.abs(db - musicEnd))
    );
    const beatTol = 60 / Math.max(40, options.music.bpm) * 0.4;
    if (minDist > beatTol) {
      addIssue(
        {
          severity: "warning",
          code: "MUSIC_OFF_DOWNBEAT_END",
          track: "A2",
          clipId: lastMusic.id,
          time: getClipRecordOut(lastMusic),
          message: `Music clip '${lastMusic.id}' ends ${minDist.toFixed(2)}s away from nearest downbeat.`
        },
        6
      );
    }
  }

  // 5. Shot reuse within 20s (excluding talkingHead/interviewDoc A-roll V1)
  const reusePool: CutPlanClip[] =
    plan.strategy === "talkingHead" || plan.strategy === "interviewDoc" ? v2 : allVideoClips;
  const lastSeenByKey = new Map<string, number>();
  for (const c of [...reusePool].sort((a, b) => a.recordIn - b.recordIn)) {
    const key = c.mediaRef.shotId || c.mediaRef.file;
    const prevTime = lastSeenByKey.get(key);
    if (prevTime !== undefined && c.recordIn - prevTime < 20) {
      addIssue(
        {
          severity: "warning",
          code: "SHOT_REUSE_UNDER_20S",
          track: c.track,
          clipId: c.id,
          time: c.recordIn,
          message: `Shot '${key}' reused after ${(c.recordIn - prevTime).toFixed(1)}s (< 20s minimum spacing).`
        },
        6
      );
    }
    lastSeenByKey.set(key, c.recordIn);
  }

  // 6. ASL & transition ratio vs style pacing profile
  const v1Durs = v1Sorted.map((c) => getClipRecordDuration(c));
  const avgAsl =
    v1Durs.length > 0
      ? Math.round((v1Durs.reduce((a, b) => a + b, 0) / v1Durs.length) * 100) / 100
      : 0;
  if (v1Sorted.length >= 2 && (avgAsl < pacing.aslMinSec * 0.75 || avgAsl > pacing.aslMaxSec * 1.25)) {
    addIssue(
      {
        severity: "warning",
        code: "ASL_OUT_OF_STYLE_RANGE",
        track: "V1",
        message: `Average shot length ${avgAsl}s is outside '${plan.strategy}' target [${pacing.aslMinSec}, ${pacing.aslMaxSec}]s.`
      },
      7
    );
  }
  const transCount = allVideoClips.filter((c) => Boolean(c.transitionIn)).length;
  const transitionRatio =
    allVideoClips.length > 0 ? Math.round((transCount / allVideoClips.length) * 1000) / 1000 : 0;
  if (transitionRatio > pacing.maxTransitionRatio + 0.05) {
    addIssue(
      {
        severity: "warning",
        code: "EXCESSIVE_TRANSITIONS",
        message: `Non-cut transitions on ${(transitionRatio * 100).toFixed(0)}% of clips exceed style cap (${(pacing.maxTransitionRatio * 100).toFixed(0)}%).`
      },
      5
    );
  }

  // 7. Caption rules (§8.3)
  for (const cap of v4) {
    if (!cap.caption) continue;
    const std = CAPTION_STANDARDS[cap.caption.style] ?? CAPTION_STANDARDS.subtitle;
    const dur = getClipRecordDuration(cap);
    const lines = cap.caption.text.split(/\r?\n/);
    if (lines.length > std.maxLines) {
      addIssue(
        {
          severity: "warning",
          code: "CAPTION_TOO_MANY_LINES",
          track: "V4",
          clipId: cap.id,
          time: cap.recordIn,
          message: `Caption '${cap.id}' has ${lines.length} lines (max ${std.maxLines} for ${std.style}).`
        },
        4
      );
    }
    if (lines.some((l) => l.length > std.maxCharsPerLine + 2)) {
      addIssue(
        {
          severity: "warning",
          code: "CAPTION_LINE_TOO_LONG",
          track: "V4",
          clipId: cap.id,
          time: cap.recordIn,
          message: `Caption '${cap.id}' exceeds ${std.maxCharsPerLine} chars/line.`
        },
        4
      );
    }
    if (dur < std.minDurationSec - 0.02 || dur > std.maxDurationSec + 0.05) {
      addIssue(
        {
          severity: "warning",
          code: "CAPTION_DURATION_OUT_OF_RANGE",
          track: "V4",
          clipId: cap.id,
          time: cap.recordIn,
          message: `Caption '${cap.id}' duration ${dur.toFixed(2)}s outside [${std.minDurationSec.toFixed(2)}, ${std.maxDurationSec}]s.`
        },
        4
      );
    }
    if (std.maxCharsPerSec && dur > 0) {
      const cps = cap.caption.text.replace(/\s+/g, " ").length / dur;
      if (cps > std.maxCharsPerSec + 1) {
        addIssue(
          {
            severity: "warning",
            code: "CAPTION_CPS_TOO_FAST",
            track: "V4",
            clipId: cap.id,
            time: cap.recordIn,
            message: `Caption '${cap.id}' reading speed ${cps.toFixed(1)} chars/s exceeds ${std.maxCharsPerSec} cps.`
          },
          4
        );
      }
    }
  }

  // 8. V3 TitleSpecs failing A7 DOM rubric
  for (const tc of v3) {
    if (!tc.titleSpec) continue;
    const parsed = titleSpecSchema.safeParse(tc.titleSpec);
    if (!parsed.success) {
      addIssue(
        {
          severity: "error",
          code: "INVALID_TITLE_SPEC",
          track: "V3",
          clipId: tc.id,
          time: tc.recordIn,
          message: `V3 clip '${tc.id}' contains an invalid TitleSpec.`
        },
        8
      );
      continue;
    }
    const compiled = compileTitleSpec(parsed.data);
    const snap: DesignCompSnapshot = {
      compName: compiled.compName,
      width: compiled.spec.canvas.width,
      height: compiled.spec.canvas.height,
      fps: compiled.spec.canvas.fps,
      duration: compiled.spec.canvas.duration,
      aspect: compiled.spec.canvas.aspect,
      genre: compiled.spec.genre,
      safeAreaProfile: compiled.safeAreaProfile as any,
      backgroundColor: compiled.spec.palette.bg,
      requiredRoles: compiled.spec.roles.filter((r) => r.required).map((r) => r.role),
      layers: compiled.roles.map((r, idx) => ({
        index: idx + 1,
        name: r.layerName,
        type: "text",
        role: r.role,
        enabled: true,
        inPoint: 0,
        outPoint: compiled.spec.canvas.duration,
        text: r.text,
        font: r.font,
        fontFamily: r.font.split("-")[0],
        fontStyle: r.weight,
        fontSize: r.fontSize,
        tracking: r.tracking,
        leading: r.leading,
        fillColor: r.color,
        kerningMode: "optical",
        bounds: {
          left:
            r.alignment === "left"
              ? r.position[0]
              : r.alignment === "right"
                ? r.position[0] - r.estimatedBox.width
                : r.position[0] - r.estimatedBox.width / 2,
          top: r.position[1] - r.estimatedBox.height / 2,
          width: r.estimatedBox.width,
          height: r.estimatedBox.height
        },
        hasLinearSpatialKeyframes: false,
        entranceDuration: compiled.choreography.timing.inDuration,
        holdDuration: compiled.choreography.timing.holdDuration,
        exitDuration: compiled.choreography.timing.outDuration,
        staggerMs: compiled.choreography.staggerMs,
        staggerUnit: compiled.choreography.staggerUnit,
        holdScaleDriftPct: compiled.choreography.holdScaleDriftPct
      }))
    };
    const rubric = evaluateDesignRubric(snap);
    if (!rubric.passed) {
      addIssue(
        {
          severity: "error",
          code: "TITLE_RUBRIC_FAILED",
          track: "V3",
          clipId: tc.id,
          time: tc.recordIn,
          message: `V3 title '${tc.id}' failed A7 DOM rubric (score ${rubric.totalScore}, ${rubric.hardFails.length} hard fails).`
        },
        10
      );
    }
  }

  // 11. Total duration vs targetDuration ± 5%
  if (plan.targetDuration && plan.targetDuration > 0) {
    const relErr = Math.abs(plan.duration - plan.targetDuration) / plan.targetDuration;
    if (relErr > 0.05) {
      addIssue(
        {
          severity: "warning",
          code: "DURATION_OUTSIDE_TARGET",
          message: `Plan duration ${plan.duration}s deviates ${(relErr * 100).toFixed(1)}% from target ${plan.targetDuration}s (±5% tolerance).`
        },
        8
      );
    }
  }

  const editScore = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  const hasErrors = issues.some((i) => i.severity === "error");

  return {
    planId: plan.id,
    version: plan.version,
    strategy: plan.strategy,
    renderedFrames: 0,
    editScore,
    passed: !hasErrors && editScore >= 80,
    stats: {
      duration: plan.duration,
      videoClipCount: allVideoClips.length,
      averageShotLengthSec: avgAsl,
      transitionRatio,
      captionCount: v4.length
    },
    issues,
    suggestedPatches
  };
}
