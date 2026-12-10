---
name: edit-qa
description: Audit CutPlans and assembled After Effects timelines with zero frame renders across all 12 editorial quality rules (flash frames, jump cuts, dialogue gaps, downbeat endings, 20s reuse, ASL bounds, caption CPS, V3 TitleSpec rubric, black/frozen/low-score shots, duration tolerance, transition overlaps).
---

# Zero-Render Edit QA Workflow (`edit` toolset)

Run this zero-render audit before and after assembling any timeline (`AE_BRIDGE_TOOLSETS` must include `edit`).

## Tools in Order

1. `edit_plan_get` — load the latest saved `CutPlan` version from `~/.ae-bridge/edits/<planId>/`.
2. `edit_plan_validate` — score all 12 editorial rules (0–100 `editScore`) and collect concrete `suggestedPatches[]`.
3. `edit_plan_update` — apply suggested patches (`ripple`, `trim`, `setTransition`, `replace`) to fix flash frames, overlapping transitions, or timing errors and bump the plan version.
4. `edit_plan_diff` — review exact clip diffs between versions before calling `ae_assemble_edit` with `mode: "rebuild-changed"`.
5. `ae_edit_audit` — verify the assembled AE comp matches the `CutPlan` within ±1 frame with zero missing clips (0 frames captured).

## Checks to Run

- `edit_plan_validate`: `passed: true`, `editScore >= 85`, zero `FLASH_FRAME`, `BLACK_SEGMENT`, `FROZEN_SEGMENT`, `TRANSITION_OVERLAP_INVALID`, or `TITLE_RUBRIC_FAILED` errors.
- `ae_edit_audit`: `missingFromComp: []`, `timingDrifts: []`.

## Common Failure Modes

- **Unintended jump cut:** add a `112%` punch-in transform or cover the cut point on `V2` with B-roll.
- **Caption reading speed > 20 chars/s:** split long subtitle cues or extend duration using `edit_plan_update`.
- **Shot reuse < 20s:** swap the repeated clip with an alternate high-scoring unique `dHash` shot via `edit_plan_update` (`op: "replace"`).
