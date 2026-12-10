/**
 * OpenTimelineIO (.otio) Pure-TypeScript Writer (B9 — v2.4/v2.5).
 * Produces valid OTIO JSON (`Timeline.1` / `Stack.1` / `Track.1` / `Clip.2` / `Gap.1` / `Transition.1` / `ExternalReference.1`)
 * opening natively in DaVinci Resolve and OpenTimelineIO toolchains.
 */

import path from "path";
import { getClipRecordDuration, type CutPlan, type CutPlanClip } from "../cutPlan.js";

function rationalTime(seconds: number, rate: number) {
  return {
    OTIO_SCHEMA: "RationalTime.1",
    value: Math.round(seconds * rate),
    rate
  };
}

function timeRange(startSec: number, durationSec: number, rate: number) {
  return {
    OTIO_SCHEMA: "TimeRange.1",
    start_time: rationalTime(startSec, rate),
    duration: rationalTime(Math.max(0, durationSec), rate)
  };
}

function toFileUrl(filePath: string): string {
  if (/^(virtual|file|https?):\/\//i.test(filePath)) return filePath;
  const norm = path.resolve(filePath).replace(/\\/g, "/");
  return norm.startsWith("/") ? `file://${norm}` : `file:///${norm}`;
}

export function serializeCutPlanToOtio(plan: CutPlan): string {
  const rate = plan.fps || 24;

  const tracks = plan.tracks
    .filter((t) => t.clips.length > 0)
    .map((track) => {
      const sorted = [...track.clips].sort((a, b) => a.recordIn - b.recordIn);
      const children: any[] = [];
      let cursor = 0;

      for (const clip of sorted) {
        const gapDur = clip.recordIn - cursor;
        if (gapDur > 0.01) {
          children.push({
            OTIO_SCHEMA: "Gap.1",
            name: "",
            source_range: timeRange(0, gapDur, rate),
            effects: [],
            markers: [],
            metadata: {}
          });
        }

        if (clip.transitionIn) {
          const half = clip.transitionIn.duration / 2;
          children.push({
            OTIO_SCHEMA: "Transition.1",
            name: clip.transitionIn.type,
            transition_type: "SMPTE_Dissolve",
            in_offset: rationalTime(half, rate),
            out_offset: rationalTime(half, rate),
            metadata: { ae_bridge_type: clip.transitionIn.type }
          });
        }

        const recDur = getClipRecordDuration(clip);
        const otioClip: Record<string, any> = {
          OTIO_SCHEMA: "Clip.2",
          name: clip.id,
          source_range: timeRange(clip.sourceIn, clip.sourceOut - clip.sourceIn, rate),
          media_references: {
            DEFAULT_MEDIA: {
              OTIO_SCHEMA: "ExternalReference.1",
              name: path.basename(clip.mediaRef.file),
              target_url: toFileUrl(clip.mediaRef.file),
              available_range: timeRange(0, Math.max(clip.sourceOut, 1), rate),
              metadata: {
                shotId: clip.mediaRef.shotId ?? null
              }
            }
          },
          active_media_reference_key: "DEFAULT_MEDIA",
          effects:
            clip.speed && Math.abs(clip.speed - 1) > 0.001
              ? [
                  {
                    OTIO_SCHEMA: "LinearTimeWarp.1",
                    name: "Speed",
                    effect_name: "LinearTimeWarp",
                    time_scalar: clip.speed,
                    metadata: {}
                  }
                ]
              : [],
          markers: [],
          metadata: {
            ae_bridge: {
              clipId: clip.id,
              track: clip.track,
              reason: clip.reason,
              audioOffset: clip.audioOffset ?? 0,
              transform: clip.transform ?? null,
              caption: clip.caption ?? null,
              titleSpecId: (clip.titleSpec as any)?.id ?? null
            }
          }
        };
        children.push(otioClip);
        cursor = Math.max(cursor, clip.recordIn + recDur);
      }

      return {
        OTIO_SCHEMA: "Track.1",
        name: track.id,
        kind: track.kind === "audio" ? "Audio" : "Video",
        children,
        effects: [],
        markers: [],
        metadata: { role: track.role }
      };
    });

  const timeline = {
    OTIO_SCHEMA: "Timeline.1",
    name: plan.name,
    global_start_time: rationalTime(0, rate),
    tracks: {
      OTIO_SCHEMA: "Stack.1",
      name: "tracks",
      children: tracks,
      effects: [],
      markers: plan.markers.map((m) => ({
        OTIO_SCHEMA: "Marker.2",
        name: m.label,
        color: m.kind === "hit" ? "RED" : m.kind === "downbeat" ? "BLUE" : "GREEN",
        marked_range: timeRange(m.time, 0, rate),
        metadata: { kind: m.kind }
      })),
      metadata: {}
    },
    metadata: {
      ae_bridge: {
        planId: plan.id,
        version: plan.version,
        strategy: plan.strategy,
        resolution: plan.resolution,
        aspect: plan.aspect
      }
    }
  };

  return JSON.stringify(timeline, null, 2);
}

export type OtioClipRef = CutPlanClip;
