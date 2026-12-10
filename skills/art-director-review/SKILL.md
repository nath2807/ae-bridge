---
name: art-director-review
description: Run consent-gated, preview-budgeted art-direction scoring and closed-loop visual refinement in After Effects using the 7-criterion rubric, local WCAG contrast, spectral-residual saliency, and deterministic fix catalog.
---

# Art-Director Review & Iteration Workflow (`design` toolset)

Use this workflow to objectively score and iteratively polish any After Effects title or motion-graphic comp while respecting strict preview consent budgets (`AE_BRIDGE_TOOLSETS` must include `design`).

## Tools in Order

1. `ae_design_audit` — run the zero-render DOM audit first to fix structural, safe-area, reading-time, and font-discipline defects at zero frame cost.
2. `ae_request_preview_budget` — ask the user to approve a scoped preview budget (e.g., 12 frames, 20 min TTL) for visual iteration in the AE Bridge panel.
3. `ae_art_direct_score` — pass `budgetId` to capture 3–5 sample frames (entrance peak, hold midpoint, pre-exit), measure local WCAG contrast, 64×64 spectral-residual saliency, CIEDE2000 palette harmony, and highlight clipping, and attach a visual critique.
4. `ae_art_direct_iterate` — execute closed-loop audit → fix catalog → re-score passes until `totalScore >= 85` (or budget/iterations expire), writing a persistent markdown log to `~/.ae-bridge/design-logs/`.

## Checks to Run

- Zero hard fails: no text outside title-safe, contrast ≥ 3:1 (≥ 4.5:1 for `< 48px` @ 1080p), hold ≥ reading time, clipped text-box pixels ≤ 2%, and all required roles present.
- Every criterion score ≥ 60 and weighted total ≥ 85.
- Confirm every frame capture in `~/.ae-bridge/render_consent.log` cites an approved `budgetId` or `confirm: true`.

## Common Failure Modes

- **Budget exhausted or wrong comp:** request a fresh scoped budget via `ae_request_preview_budget` targeting the exact comp name/ID.
- **Highlight clipping inside text boxes:** run `ae_apply_optics` with `profile: "restrained"` and `protectText: true` so bloom and CA never wash out typography.
- **Saliency fight between background and title:** lower background luminance or add a soft scrim plate behind text boxes.
