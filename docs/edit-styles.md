# AE Bridge — Auto-Editing Strategies, Pacing & Interchange Guide (v3.0)

`ae-bridge` turns folders of raw footage, voiceover, and music into beat-locked, QA-scored timelines (`CutPlan` JSON) that assemble cleanly in After Effects via chunked batches and export natively to Premiere Pro, DaVinci Resolve, Final Cut Pro, and CMX3600 EDL.

---

## 1. Six Deterministic Edit Strategies (`server/src/edit/strategies/`)

| Strategy | Target ASL (s) | Min / Max Shot | Max Transitions | Editorial Behavior |
|---|---|---|---|---|
| `talkingHead` | 2.0 – 8.0 s | 0.6 – 16.0 s | 10% | Removes fillers (`um`, `uh`, `like`), 1–3 gram false starts, and pauses > 0.6 s with 2-frame handles; alternates 100% ↔ 112% punch-ins on jump cuts; covers topic shifts with keyword-matched B-roll on `V2`; applies 0.35 s J-cuts (extending `sourceIn` so zero trailing gaps occur); adds `-32 dB` room tone on `A4` and remapped captions on `V4`. |
| `musicMontage` | 1.0 – 3.5 s | 0.4 – 8.0 s | 20% | Locks every `V1` cut to detected beats (`±10 ms` sample-onset precision); adapts cut density to the per-beat energy curve (4–8 beats in intros/breaks, 1–2 beats in drops); avoids reusing shots within 20 s; places Track A title cards on hit points. |
| `trailer` | 0.8 – 3.5 s | 0.3 – 6.0 s | 25% | Three-act accelerating pacing curve (`2.5 s` setup → `0.8 s` climax); spots title cards on `V3` at structural drops/accents; preserves `A1` voiceover/dialogue over ducked score. |
| `socialShort` | 1.0 – 2.8 s | 0.4 – 4.5 s | 20% | Vertical `9:16` retention edit opening with highest-scored visual hook in first 1.5 s, 2–4 s pattern interrupts, and bold 1–4 word social captions inside the `social_9x16` safe zone. |
| `interviewDoc` | 3.5 – 10.0 s | 1.5 – 20.0 s | 15% | Measured documentary cadence with L-cuts out of soundbites, `V2` illustrative B-roll coverage, and Track A `documentaryLowerThird` speaker IDs on `V3`. |
| `highlightReel` | 1.2 – 4.0 s | 0.5 – 8.0 s | 15% | Energy-arc montage maximizing visual quality score (`sharpness` + `exposure` + `motionEnergy`) and 64-bit `dHash` visual uniqueness across shots. |

---

## 2. Standard Track Layout (`CutPlan`)

- **`V1`**: Primary picture / A-roll spine
- **`V2`**: B-roll cutaways & overlays
- **`V3`**: Cinema titles, lower thirds & chapter cards (`TitleSpec` references)
- **`V4`**: Word-aligned captions & subtitles
- **`A1`**: Primary dialogue / voiceover
- **`A2`**: Music bed (fitted via `edit_music_fit` to end cleanly on a downbeat)
- **`A3`**: SFX accents on transitions & hit points
- **`A4`**: Room tone continuity bed

---

## 3. Caption & Loudness Standards

### Captions
- **Subtitle (`16:9`):** max 42 chars/line, 2 lines, ≤ 20 CPS, duration 1.0 – 6.0 s.
- **Social (`9:16`):** 1–4 word punchy chunks, max 24 chars/line, placed inside `social_9x16` safe zone.
- **Karaoke:** word-by-word highlight timing remapped through `CutPlan` source → timeline coordinates.

### ITU-R BS.1770-4 Loudness Targets (`ae_edit_audio_mix`)
| Target | Integrated Loudness | True Peak Ceiling |
|---|---|---|
| `youtube` | −14.0 LUFS | −1.0 dBTP |
| `broadcast` | −23.0 LUFS (EBU R128) | −1.0 dBTP |
| `podcast` | −16.0 LUFS | −1.5 dBTP |
| `cinema` | −24.0 LKFS | −2.0 dBTP |

---

## 4. Twelve Zero-Render Edit QA Rules (`edit_plan_validate` & `ae_edit_audit`)

Runs instantaneously with **0 rendered frames** before any AE assembly or render:
1. Flash frames (`< 4 frames`)
2. Unintended jump cuts (`dHash` Hamming distance ≤ 10 without punch-in or B-roll cover)
3. Dialogue audio gaps (`> 0.25 s` on `A1`)
4. Music not ending on a downbeat
5. Shot reuse within `20 s`
6. ASL outside strategy pacing bounds
7. Caption CPS / line-length / duration violations
8. `V3` titles failing Track A DOM rubric
9. Black or frozen source segments used
10. Low-quality shots (`shotScore < 40`)
11. Total duration outside target `± 5%`
12. Overlapping transitions that would break AE assembly

---

## 5. Pure-TypeScript NLE Interchange (`edit_export_interchange`)

Exports directly from any `CutPlan` (no Python required, paths validated against `AE_BRIDGE_ALLOWED_DIRS`):
- **OTIO (`.otio`)**: OpenTimelineIO JSON (`Timeline.1` / `Stack.1` / `Track.1` / `Clip.2`) for DaVinci Resolve.
- **Premiere XML (`.xml`)**: `xmeml` v5 preserving video/audio tracks, source/record in-out, and cross-dissolves.
- **FCPXML (`.fcpxml`)**: Final Cut Pro 1.10+ with exact rational frame times.
- **CMX3600 EDL (`.edl`)**: Industry-standard `V1` + `A1`/`A2` edit decision list with 8-char reel names.
- **Subtitles (`.srt`, `.vtt`)**: Remapped caption tracks ready for YouTube, Premiere, or Resolve.
