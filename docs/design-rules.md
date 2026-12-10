# AE Bridge — Cinema Design Rules & Art-Direction Rubric (v3.0)

`ae-bridge` encodes broadcast-grade typography, safe-area geometry, lighting restraint, and motion timing rules directly into TypeScript (`server/src/design/rules.ts`, `typesetter.ts`, `choreography.ts`, `rubric.ts`, `fixCatalog.ts`) so every generated title looks crafted by a senior title designer rather than default tool output.

---

## 1. Typographic Hierarchy & Typesetting

- **Title / Subtitle Ratio:** Primary display titles must be **≥ 1.6×** the subtitle size (enforced automatically by `enforceTitleSubtitleHierarchy`).
- **Font Discipline:** Maximum **2 font families** per composition (`display` + `sans` or `mono`). Templates declare abstract font roles (`displaySerif`, `displaySans`, `geometricSans`, `editorialSans`, `condensedSans`, `mono`) resolved through ordered Windows/macOS/OFL fallback chains against live `ae_list_fonts`.
- **Short-Edge Minimum Size:** Scaled by `Math.min(width, height) / 1080` so 1080×1920 vertical comps stay proportional (`>= 24px` minimum legibility floor at 1080p short edge).
- **Knuth–Plass Line Balancing:** Multi-line titles minimize raggedness variance and forbid **widow** single-word last lines.
- **Optical Kerning & Tracking:** Display all-caps receive generous positive tracking (`+40` to `+140`), heavy geometric headlines receive tighter tracking (`-10` to `+20`), and known problematic letter pairs (`AV`, `To`, `WA`, `LT`, `VA`, etc.) receive explicit optical kerning adjustments.
- **Leading:** Tight `1.05–1.18×` for display headlines, airy `1.28–1.45×` for body/subtitle stacks.

---

## 2. Safe Areas & Framing

| Profile / Aspect | Safe Margins | Use Case |
|---|---|---|
| `broadcast` (`16:9` / `2.39:1`) | 10% horizontal / 10% vertical title-safe | Film, broadcast TV, YouTube masters |
| `social_9x16` (`9:16`) | Top 14%, bottom 20%, left/right 8% | TikTok, Reels, YouTube Shorts (clears UI buttons & captions) |
| `square_1x1` (`1:1`) | 9% uniform | Instagram/LinkedIn square feed |
| `portrait_4x5` (`4:5`) | 9% horizontal / 11% vertical | Feed portrait |

---

## 3. Clamped Optics & Lighting Restraint

All optical finishing passes (`filmHalation`, `anamorphicGlow`, `cleanBroadcast`, `editorialGrain`, `neonAccent`) are clamped in `rules.ts` to prevent blown highlights and muddy text:

- **Bloom threshold:** `>= 65%` luminance (never smears midtones).
- **Halation radius:** `<= 1.8%` of comp width (`<= 34px` at 1080p).
- **Chromatic aberration:** `<= 2.5px` max channel shift.
- **Vignette darkening:** `<= 35%` corner falloff.
- **Light Sweep limit:** Maximum **1** sweep pass per title (`lightSweepCount <= 1`).
- **Forbidden defaults:** No heavy drop shadows + bevel/emboss + outer glow stacked together on display type (`protectText` separates background glow from crisp foreground typography).

---

## 4. Motion Choreography & Reading-Time Floor

- **13 Named Presets:** `maskedLineSlide`, `trackingSettle`, `opacityCurtain`, `irisReveal`, `filmBurn`, `kineticWordPop`, `lowerThirdSwipe`, `editorialFade`, `typewriterCursor`, `parallaxRise`, `splitWipe`, `rollCredits`, `staticPlate`.
- **Reading-Time Hold Rule:** Every title holds long enough to read comfortably:
  `minHoldSec = clamp(wordCount / 2.8 + 0.8, 1.5, 6.0)`
- **Motion Restraint:** Zero raw linear spatial keyframes on entrances/exits; hold-phase scale drift `<= 4%`; motion blur disabled during static reading holds.

---

## 5. Seven-Criterion Art-Direction Rubric (0–100)

| # | Criterion | Weight | Measured By |
|---|---|---|---|
| 1 | **Hierarchy** | 15 | DOM (size ratio ≥ 1.6×, focal clarity, required roles) |
| 2 | **Legibility & Contrast** | 20 | DOM + Pixels (local WCAG ≥ 4.5:1 normal / ≥ 3.0:1 large, min font size) |
| 3 | **Layout & Safe Area** | 15 | DOM + Pixels (safe-rect containment, overlap checks, balance) |
| 4 | **Typography Craft** | 15 | DOM (widows, tracking, leading, font family cap ≤ 2, kerning) |
| 5 | **Color & Palette Harmony** | 10 | DOM + Pixels (clamping, palette cohesion, highlight headroom) |
| 6 | **Optical Restraint** | 10 | DOM + Pixels (clamped bloom/halation/CA/vignette, no muddy glow stacks) |
| 7 | **Motion & Pacing** | 15 | DOM (reading-time hold floor, non-linear easing, stagger discipline) |

**Pass threshold:** `totalScore >= 85`, every individual criterion `>= 60`, and **0 hard fails** (`TEXT_CLIPPED_OUT_OF_BOUNDS`, `UNREADABLE_CONTRAST`, `HOLD_BELOW_READING_TIME`, `TOO_MANY_FONT_FAMILIES`, etc.).

---

## 6. 20 Curated Parametric Templates (`server/templates/titles/*.json`)

Use `ae_list_title_templates` to browse or filter by genre (`cinema`, `documentary`, `editorial`, `social`, `trailer`, `commercial`, `corporate`, `credits`):

`chapterCard`, `countdownTimer`, `creditsRoll`, `documentaryClean`, `endCardSocial`, `epicTrailerMetal`, `horrorFlicker`, `indieMinimal`, `logoSting`, `lowerThirdPro`, `luxuryBrand`, `neonNoir`, `prestigeDrama`, `quoteKinetic`, `sciFiClinical`, `seriesOpener`, `sportsHype`, `techKeynote`, `thrillerFracture`, `youtubeIntro`.
