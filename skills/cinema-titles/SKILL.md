---
name: cinema-titles
description: Design, typeset, choreograph, and audit broadcast-grade cinema titles, openers, lower thirds, and social end cards in After Effects using the 20 curated TitleSpec templates, Knuth–Plass typesetting, clamped optics stacks, and 7-criterion DOM rubric.
---

# Cinema Titles Workflow (`design` toolset)

Enable the `design` toolset via `AE_BRIDGE_TOOLSETS` (or `all`) when building theatrical titles, openers, chapter cards, lower thirds, and social end cards.

## Tools in Order

1. `ae_bridge_status` and `list_toolsets` — confirm bridge connectivity and verify `design` is enabled.
2. `ae_list_title_templates` / `ae_get_title_template` — browse all 20 curated templates (`prestigeDrama`, `epicTrailerMetal`, `indieMinimal`, `sciFiClinical`, `lowerThirdPro`, `endCardSocial`, etc.).
3. `ae_list_fonts` — inspect installed PostScript fonts so font roles resolve accurately.
4. `ae_design_title` — compile a `TitleSpec`, build idempotently tagged layers (`aeb:spec=<hash>:role=<role>`), and run the zero-render DOM audit (`ae_design_audit`).
5. `ae_typeset`, `ae_apply_lighting_rig`, `ae_apply_optics`, `ae_apply_choreography` — refine typography balance, 3D lighting, clamped optics (`protectText: true`), and beat-synced motion (`syncTo`).
6. `ae_title_variants` — generate 2–8 ranked visual variants for creative comparison.

## Checks to Run

- Always run `ae_design_audit` (0 frames rendered) after edits and verify `passed: true`, `totalScore >= 85`, `minCriterionScore >= 60`, and `hardFails: []`.
- Verify EBU R 95 title-safe or 9:16 social safe-zone compliance (top 250px, bottom 480px, right 140px at 1080×1920).
- Confirm reading-time hold satisfies `hold >= max(2.0 s, words / 3 + 1.0 s)`.

## Common Failure Modes

- **Text outside title-safe or single-word widow:** run `ae_typeset` with `mode: "all"` and `constraints: { fitToTitleSafe: true, preventWidows: true }`.
- **Weak title/subtitle hierarchy:** keep title ≥ 1.6× subtitle size and limit each comp to ≤ 2 font families and ≤ 3 weights.
- **Unconsented preview capture:** before calling pixel-scoring tools, request a scoped preview budget via `ae_request_preview_budget` or ask for explicit `confirm: true`.
