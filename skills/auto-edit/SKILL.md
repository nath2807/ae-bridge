---
name: auto-edit
description: Ingest raw video/audio folders, run shot/saliency/speech/music/loudness analysis, generate a paced CutPlan using 6 deterministic edit strategies, assemble chunked multi-track timelines in After Effects, polish continuity/audio/captions/reframe, and export OTIO/Premiere XML/FCPXML/EDL/SRT interchange.
---

# Auto-Editing Pipeline Workflow (`edit` toolset)

Enable the `edit` toolset via `AE_BRIDGE_TOOLSETS` (or `all`) to turn raw footage + music/voiceover into a paced, polished After Effects timeline and NLE interchange deliverables.

## Tools in Order

1. `ae_bridge_status` and `list_toolsets` — confirm connectivity and verify `edit` (and `design` for V3 titles) are enabled.
2. `media_ingest` — probe a folder/file list into `~/.ae-bridge/media-index/` (one session-scoped analysis consent). Flag any VFR phone footage.
3. `media_analyze_shots`, `media_contact_sheet`, `media_tag_shots` — detect shot cuts, quality scores, dHash duplicates, and smoothed saliency tracks; inspect cached thumbnails and add semantic tags.
4. `media_transcribe`, `media_analyze_music`, `media_loudness` — extract word-level timestamps + speech cleanup suggestions, Ellis DP beat/downbeat/section markers, and EBU R128 / BS.1770 LUFS.
5. `edit_plan_create`, `edit_plan_update`, `edit_music_fit` — generate a deterministic versioned `CutPlan` (`talkingHead`, `musicMontage`, `trailer`, `socialShort`, `interviewDoc`, `highlightReel`) and refine via patch ops.
6. `edit_plan_validate` — run the zero-render 12-rule Edit QA gate before touching After Effects.
7. `ae_assemble_edit` — assemble in non-blocking chunks of ≤ 25 clips (`full` or `rebuild-changed`) with timing read-back verification.
8. `ae_edit_color_continuity`, `ae_edit_audio_mix`, `ae_edit_captions`, `ae_edit_reframe` — apply shot-to-shot continuity, target loudness mix & ducking, safe-zone captions, and saliency-tracked social reframes.
9. `edit_export_interchange` / `edit_export_captions` — write `.otio`, Premiere `.xml` (`xmeml` v5), `.fcpxml` 1.10, `.edl`, `.srt`, and `.vtt` inside `AE_BRIDGE_ALLOWED_DIRS`.

## Checks to Run

- Verify `edit_plan_validate` reports `editScore >= 85` and zero `error`-severity issues before assembling.
- Run `ae_edit_audit` (0 frames rendered) after assembly to confirm zero missing clips and ±1-frame timing fidelity.
- Never trigger final media renders or CFR transcodes without explicit user `confirm: true` + panel Approve click.

## Common Failure Modes

- **VFR phone footage desync:** heed `vfrWarnings` from `media_ingest` and recommend a consented CFR intermediate before final render.
- **Music doesn't end cleanly on a downbeat:** run `edit_music_fit` before assembling `A2`.
- **Path blocked by allowlist:** ensure `outputDir` for `edit_export_interchange` is inside `AE_BRIDGE_ALLOWED_DIRS`.
