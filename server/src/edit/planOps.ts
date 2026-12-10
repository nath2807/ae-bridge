/**
 * Cut Plan Patch Operations & Diff Engine (B4 — v2.4).
 * Implements all 11 deterministic timeline ops:
 * trim, slip, slide, ripple, swap, move, replace, lock, addTitle, addCaption, setTransition
 * plus structured version diffing (diffCutPlans) for rebuild-changed AE assembly.
 */

import {
  getClipRecordDuration,
  getClipRecordOut,
  recomputePlanDuration,
  type CutPlan,
  type CutPlanClip,
  type CutPlanTrack,
  type TrackId
} from "./cutPlan.js";

export type CutPlanPatchOp =
  | { op: "trim"; clipId: string; sourceIn?: number; sourceOut?: number; ripple?: boolean }
  | { op: "slip"; clipId: string; deltaSec: number }
  | { op: "slide"; clipId: string; deltaSec: number }
  | { op: "ripple"; clipId: string; action: "delete" | "shift"; deltaSec?: number }
  | { op: "swap"; clipIdA: string; clipIdB: string }
  | { op: "move"; clipId: string; targetTrack?: TrackId; recordIn: number }
  | { op: "replace"; clipId: string; mediaRef: CutPlanClip["mediaRef"]; sourceIn?: number; sourceOut?: number; reason?: string }
  | { op: "lock"; clipId: string; locked: boolean }
  | { op: "addTitle"; id?: string; recordIn: number; duration: number; titleSpec: Record<string, any>; reason?: string }
  | { op: "addCaption"; id?: string; recordIn: number; duration: number; text: string; style?: "subtitle" | "social" | "karaoke"; reason?: string }
  | { op: "setTransition"; clipId: string; transitionIn: CutPlanClip["transitionIn"] | null };

function locateClip(plan: CutPlan, clipId: string): { track: CutPlanTrack; index: number; clip: CutPlanClip } {
  for (const track of plan.tracks) {
    const idx = track.clips.findIndex((c) => c.id === clipId);
    if (idx >= 0) {
      return { track, index: idx, clip: track.clips[idx] };
    }
  }
  throw new Error(`Clip '${clipId}' not found in CutPlan '${plan.id}'.`);
}

function getOrCreateTrack(plan: CutPlan, trackId: TrackId): CutPlanTrack {
  let track = plan.tracks.find((t) => t.id === trackId);
  if (!track) {
    track = {
      id: trackId,
      kind: trackId.startsWith("A") ? "audio" : "video",
      role: trackId,
      clips: []
    };
    plan.tracks.push(track);
  }
  return track;
}

function sortTrackClips(track: CutPlanTrack): void {
  track.clips.sort((a, b) => a.recordIn - b.recordIn);
}

/**
 * Applies an ordered list of patch operations to a deep-cloned CutPlan, bumps version,
 * and enforces locked-clip guards and ripple invariants.
 */
export function applyCutPlanPatches(
  basePlan: CutPlan,
  ops: CutPlanPatchOp[]
): { plan: CutPlan; applied: string[] } {
  const next: CutPlan = JSON.parse(JSON.stringify(basePlan));
  const applied: string[] = [];

  for (const op of ops) {
    switch (op.op) {
      case "lock": {
        const { clip } = locateClip(next, op.clipId);
        clip.locked = op.locked;
        applied.push(`${op.locked ? "Locked" : "Unlocked"} ${op.clipId}`);
        break;
      }

      case "trim": {
        const { track, index, clip } = locateClip(next, op.clipId);
        if (clip.locked) throw new Error(`Clip '${op.clipId}' is locked and cannot be trimmed.`);
        const oldDur = getClipRecordDuration(clip);
        if (op.sourceIn !== undefined) clip.sourceIn = Math.max(0, round3(op.sourceIn));
        if (op.sourceOut !== undefined) clip.sourceOut = Math.max(clip.sourceIn + 0.08, round3(op.sourceOut));
        const delta = round3(getClipRecordDuration(clip) - oldDur);
        if (op.ripple !== false && delta !== 0) {
          for (let i = index + 1; i < track.clips.length; i++) {
            if (!track.clips[i].locked) {
              track.clips[i].recordIn = Math.max(0, round3(track.clips[i].recordIn + delta));
            }
          }
        }
        applied.push(`Trimmed ${op.clipId} (${clip.sourceIn}..${clip.sourceOut}s)`);
        break;
      }

      case "slip": {
        const { clip } = locateClip(next, op.clipId);
        if (clip.locked) throw new Error(`Clip '${op.clipId}' is locked and cannot be slipped.`);
        const dur = clip.sourceOut - clip.sourceIn;
        const newIn = Math.max(0, round3(clip.sourceIn + op.deltaSec));
        clip.sourceIn = newIn;
        clip.sourceOut = round3(newIn + dur);
        applied.push(`Slipped ${op.clipId} by ${op.deltaSec}s (source ${clip.sourceIn}..${clip.sourceOut}s)`);
        break;
      }

      case "slide": {
        const { track, index, clip } = locateClip(next, op.clipId);
        if (clip.locked) throw new Error(`Clip '${op.clipId}' is locked and cannot be slid.`);
        const newRecIn = Math.max(0, round3(clip.recordIn + op.deltaSec));
        const actualDelta = round3(newRecIn - clip.recordIn);
        clip.recordIn = newRecIn;
        // Adjust adjacent neighbors' in/out cleanly to keep zero gap if touching
        if (index > 0 && !track.clips[index - 1].locked) {
          const prev = track.clips[index - 1];
          const newPrevOut = round3(prev.sourceOut + actualDelta * (prev.speed || 1));
          if (newPrevOut > prev.sourceIn + 0.1) prev.sourceOut = newPrevOut;
        }
        if (index + 1 < track.clips.length && !track.clips[index + 1].locked) {
          const nxt = track.clips[index + 1];
          const newNxtIn = round3(nxt.sourceIn + actualDelta * (nxt.speed || 1));
          if (newNxtIn >= 0 && newNxtIn < nxt.sourceOut - 0.1) {
            nxt.sourceIn = newNxtIn;
            nxt.recordIn = round3(nxt.recordIn + actualDelta);
          }
        }
        sortTrackClips(track);
        applied.push(`Slid ${op.clipId} by ${actualDelta}s`);
        break;
      }

      case "ripple": {
        const { track, index, clip } = locateClip(next, op.clipId);
        if (clip.locked) throw new Error(`Clip '${op.clipId}' is locked and cannot be rippled.`);
        if (op.action === "delete") {
          const removedDur = getClipRecordDuration(clip);
          track.clips.splice(index, 1);
          for (let i = index; i < track.clips.length; i++) {
            if (!track.clips[i].locked) {
              track.clips[i].recordIn = Math.max(0, round3(track.clips[i].recordIn - removedDur));
            }
          }
          applied.push(`Ripple-deleted ${op.clipId} (-${round3(removedDur)}s)`);
        } else {
          const shift = op.deltaSec ?? 0;
          for (let i = index; i < track.clips.length; i++) {
            if (!track.clips[i].locked) {
              track.clips[i].recordIn = Math.max(0, round3(track.clips[i].recordIn + shift));
            }
          }
          applied.push(`Ripple-shifted from ${op.clipId} by ${shift}s`);
        }
        break;
      }

      case "swap": {
        const a = locateClip(next, op.clipIdA);
        const b = locateClip(next, op.clipIdB);
        if (a.clip.locked || b.clip.locked) {
          throw new Error("Cannot swap locked clips.");
        }
        const tmpIn = a.clip.recordIn;
        const tmpTrack = a.clip.track;
        a.clip.recordIn = b.clip.recordIn;
        a.clip.track = b.clip.track;
        b.clip.recordIn = tmpIn;
        b.clip.track = tmpTrack;
        if (a.track !== b.track) {
          a.track.clips.splice(a.index, 1);
          b.track.clips.splice(b.index, 1);
          a.track.clips.push(b.clip);
          b.track.clips.push(a.clip);
        }
        sortTrackClips(a.track);
        sortTrackClips(b.track);
        applied.push(`Swapped ${op.clipIdA} <-> ${op.clipIdB}`);
        break;
      }

      case "move": {
        const { track, index, clip } = locateClip(next, op.clipId);
        if (clip.locked) throw new Error(`Clip '${op.clipId}' is locked and cannot be moved.`);
        clip.recordIn = Math.max(0, round3(op.recordIn));
        if (op.targetTrack && op.targetTrack !== track.id) {
          track.clips.splice(index, 1);
          const dst = getOrCreateTrack(next, op.targetTrack);
          clip.track = op.targetTrack;
          dst.clips.push(clip);
          sortTrackClips(dst);
        } else {
          sortTrackClips(track);
        }
        applied.push(`Moved ${op.clipId} to ${clip.track} @ ${clip.recordIn}s`);
        break;
      }

      case "replace": {
        const { clip } = locateClip(next, op.clipId);
        if (clip.locked) throw new Error(`Clip '${op.clipId}' is locked and cannot be replaced.`);
        const origDur = clip.sourceOut - clip.sourceIn;
        clip.mediaRef = { ...op.mediaRef };
        if (op.sourceIn !== undefined) clip.sourceIn = op.sourceIn;
        if (op.sourceOut !== undefined) clip.sourceOut = op.sourceOut;
        else clip.sourceOut = round3(clip.sourceIn + origDur);
        if (op.reason) clip.reason = op.reason;
        applied.push(`Replaced media on ${op.clipId} -> ${op.mediaRef.file}`);
        break;
      }

      case "addTitle": {
        const v3 = getOrCreateTrack(next, "V3");
        const id = op.id ?? `title_${v3.clips.length + 1}_${Math.round(op.recordIn * 10)}`;
        v3.clips.push({
          id,
          track: "V3",
          mediaRef: { file: "virtual://titleSpec" },
          sourceIn: 0,
          sourceOut: Math.max(0.5, round3(op.duration)),
          recordIn: Math.max(0, round3(op.recordIn)),
          speed: 1,
          locked: false,
          titleSpec: op.titleSpec,
          reason: op.reason ?? "Added cinema title card"
        });
        sortTrackClips(v3);
        applied.push(`Added title ${id} on V3 @ ${op.recordIn}s`);
        break;
      }

      case "addCaption": {
        const v4 = getOrCreateTrack(next, "V4");
        const id = op.id ?? `cap_${v4.clips.length + 1}_${Math.round(op.recordIn * 10)}`;
        v4.clips.push({
          id,
          track: "V4",
          mediaRef: { file: "virtual://caption" },
          sourceIn: 0,
          sourceOut: Math.max(0.3, round3(op.duration)),
          recordIn: Math.max(0, round3(op.recordIn)),
          speed: 1,
          locked: false,
          caption: { text: op.text, style: op.style ?? "subtitle" },
          reason: op.reason ?? "Added caption block"
        });
        sortTrackClips(v4);
        applied.push(`Added caption ${id} on V4 @ ${op.recordIn}s`);
        break;
      }

      case "setTransition": {
        const { clip } = locateClip(next, op.clipId);
        if (clip.locked) throw new Error(`Clip '${op.clipId}' is locked.`);
        if (!op.transitionIn) {
          delete clip.transitionIn;
          applied.push(`Removed transition on ${op.clipId}`);
        } else {
          clip.transitionIn = op.transitionIn;
          applied.push(`Set transition '${op.transitionIn.type}' on ${op.clipId}`);
        }
        break;
      }
    }
  }

  next.version = basePlan.version + 1;
  recomputePlanDuration(next);
  return { plan: next, applied };
}

export interface CutPlanDiff {
  planId: string;
  fromVersion: number;
  toVersion: number;
  durationDeltaSec: number;
  addedClipIds: string[];
  removedClipIds: string[];
  modifiedClipIds: string[];
  unchangedClipIds: string[];
}

export function diffCutPlans(planA: CutPlan, planB: CutPlan): CutPlanDiff {
  const mapA = new Map<string, CutPlanClip>();
  const mapB = new Map<string, CutPlanClip>();
  for (const t of planA.tracks) for (const c of t.clips) mapA.set(c.id, c);
  for (const t of planB.tracks) for (const c of t.clips) mapB.set(c.id, c);

  const addedClipIds: string[] = [];
  const removedClipIds: string[] = [];
  const modifiedClipIds: string[] = [];
  const unchangedClipIds: string[] = [];

  for (const [id, clipB] of mapB.entries()) {
    const clipA = mapA.get(id);
    if (!clipA) {
      addedClipIds.push(id);
    } else if (JSON.stringify(clipA) !== JSON.stringify(clipB)) {
      modifiedClipIds.push(id);
    } else {
      unchangedClipIds.push(id);
    }
  }
  for (const id of mapA.keys()) {
    if (!mapB.has(id)) removedClipIds.push(id);
  }

  return {
    planId: planB.id,
    fromVersion: planA.version,
    toVersion: planB.version,
    durationDeltaSec: round3(planB.duration - planA.duration),
    addedClipIds,
    removedClipIds,
    modifiedClipIds,
    unchangedClipIds
  };
}

export { getClipRecordOut };

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
