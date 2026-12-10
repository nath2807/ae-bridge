import { z } from "zod";

export const titleRoleKindSchema = z.enum([
  "kicker",
  "title",
  "subtitle",
  "credit",
  "name",
  "role",
  "body",
  "logo"
]);
export type TitleRoleKind = z.infer<typeof titleRoleKindSchema>;

export const fontRoleSchema = z.enum([
  "displaySerif",
  "editorialSerif",
  "didoneSerif",
  "geometricSans",
  "groteskSans",
  "condensedDisplay",
  "monoTech"
]);

export const designGenreSchema = z.enum([
  "drama",
  "indie",
  "scifi",
  "thriller",
  "blockbuster",
  "horror",
  "documentary",
  "tech",
  "luxury",
  "sports",
  "noir",
  "series",
  "creator",
  "editorial",
  "brand",
  "social",
  "event",
  "comic"
]);

export const layoutGridSchema = z.enum([
  "centeredStack",
  "lowerThirdLeft",
  "splitAsymmetric",
  "fullBleedCaps",
  "creditBlock",
  "chapterNumeral"
]);
export type LayoutGridPreset = z.infer<typeof layoutGridSchema>;

export const lightingRigPresetSchema = z.enum([
  "none",
  "softKeyRim",
  "topDramatic",
  "edgeGlint",
  "practicalWarm",
  "coldMoon"
]);
export type LightingRigPreset = z.infer<typeof lightingRigPresetSchema>;

export const opticsProfileSchema = z.enum([
  "none",
  "restrained",
  "filmic",
  "blockbuster",
  "vintage"
]);
export type OpticsProfileChoice = z.infer<typeof opticsProfileSchema>;

export const choreographyPresetSchema = z.enum([
  "trackingIn",
  "trackingOut",
  "maskWipeUp",
  "lightReveal",
  "blurToFocus",
  "cascadeChars",
  "cascadeWords",
  "scaleDrift",
  "splitSlide",
  "strokeDrawOn",
  "glitchIn",
  "typeOn",
  "rollCredits"
]);
export type ChoreographyPresetName = z.infer<typeof choreographyPresetSchema>;

export const motionCurveEnumSchema = z.enum([
  "expoOut",
  "expoInOut",
  "quintOut",
  "backOut",
  "snap",
  "smooth",
  "heavy",
  "elasticOut"
]);

export const titleRoleSpecSchema = z.object({
  role: titleRoleKindSchema,
  text: z.string().min(1),
  fontRole: fontRoleSchema.default("groteskSans"),
  fontOverride: z.string().optional(),
  scaleStep: z.number().min(-2).max(5).default(0),
  fontSize: z.number().positive().optional(),
  weight: z.enum(["light", "regular", "medium", "semibold", "bold", "heavy"]).default("regular"),
  case: z.enum(["uppercase", "mixed", "titlecase", "lowercase"]).default("mixed"),
  tracking: z.number().min(-50).max(500).optional(),
  leadingRatio: z.number().min(0.95).max(1.8).optional(),
  alignment: z.enum(["left", "center", "right"]).default("center"),
  maxLines: z.number().int().min(1).max(12).default(2),
  colorRole: z.enum(["text", "primary", "secondary", "accent", "glow"]).default("text"),
  required: z.boolean().default(false),
  is3D: z.boolean().default(false),
  extrusionDepth: z.number().min(0).max(100).optional(),
  accentBar: z.boolean().optional()
});
export type TitleRoleSpec = z.infer<typeof titleRoleSpecSchema>;

export const titlePaletteSchema = z.object({
  bg: z.string().default("#0A0C10"),
  surface: z.string().default("#141820"),
  primary: z.string().default("#F2F4F8"),
  secondary: z.string().default("#B4BDC9"),
  accent: z.string().default("#D9A85B"),
  text: z.string().default("#F5F7FA"),
  glow: z.string().default("#FFE1A8")
});
export type TitlePalette = z.infer<typeof titlePaletteSchema>;

export const titleSpecSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  genre: designGenreSchema.default("drama"),
  canvas: z.object({
    width: z.number().int().min(320).max(7680).default(1920),
    height: z.number().int().min(240).max(4320).default(1080),
    fps: z.number().positive().max(120).default(24),
    duration: z.number().positive().max(120).default(6),
    aspect: z.enum(["16:9", "2.39:1", "9:16", "1:1", "4:5"]).default("16:9")
  }),
  roles: z.array(titleRoleSpecSchema).min(1),
  layout: z.object({
    grid: layoutGridSchema.default("centeredStack"),
    safeAreaProfile: z
      .enum([
        "broadcast_16x9",
        "cinema_239",
        "social_9x16",
        "social_9x16_tiktok",
        "social_9x16_reels",
        "social_9x16_shorts",
        "social_1x1",
        "social_4x5"
      ])
      .optional(),
    anchorX: z.number().min(0).max(1).default(0.5),
    anchorY: z.number().min(0).max(1).default(0.5),
    verticalGapPx: z.number().min(4).max(160).default(24),
    typeScaleRatio: z.number().min(1.15).max(2.0).default(1.5),
    baseFontSize1080p: z.number().min(28).max(140).default(44),
    accentRule: z.boolean().default(false),
    cinemaBars: z.boolean().default(false)
  }),
  background: z.object({
    kind: z.enum(["solid", "gradient", "plate", "footage", "environment3d"]).default("solid"),
    color: z.string().optional(),
    secondaryColor: z.string().optional(),
    footageItemId: z.number().int().optional(),
    scrimOpacity: z.number().min(0).max(95).optional()
  }),
  lighting: z.object({
    rig: lightingRigPresetSchema.default("none"),
    intensity: z.number().min(0).max(1.5).default(0.85),
    lightSweepCount: z.number().int().min(0).max(1).default(0)
  }),
  optics: z.object({
    profile: opticsProfileSchema.default("restrained"),
    intensity: z.number().min(0).max(1).default(0.65),
    protectText: z.boolean().default(true)
  }),
  motion: z.object({
    preset: choreographyPresetSchema.default("trackingIn"),
    curve: motionCurveEnumSchema.default("expoOut"),
    timing: z
      .union([
        z.literal("auto"),
        z.object({
          in: z.number().min(0.1).max(2.5),
          hold: z.number().min(0.5).max(60),
          out: z.number().min(0.1).max(2.5)
        })
      ])
      .default("auto"),
    staggerMs: z.number().min(0).max(200).optional(),
    holdScaleDriftPct: z.number().min(0).max(3).default(1.8),
    syncTo: z.array(z.number().min(0)).optional()
  }),
  palette: titlePaletteSchema,
  constraints: z
    .object({
      minContrast: z.number().min(3).max(21).default(4.5),
      maxLines: z.number().int().min(1).max(8).default(2),
      autoFitRange: z.tuple([z.number().positive(), z.number().positive()]).default([36, 220]),
      minTitleSubtitleRatio: z.number().min(1.2).max(4).default(1.6)
    })
    .default({
      minContrast: 4.5,
      maxLines: 2,
      autoFitRange: [36, 220],
      minTitleSubtitleRatio: 1.6
    })
});
export type TitleSpec = z.infer<typeof titleSpecSchema>;

export const titleTemplateFileSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  genre: designGenreSchema,
  mood: z.string().min(1),
  bestFor: z.string().min(1),
  fontRoles: z.array(fontRoleSchema).min(1),
  thumbnailHint: z.string().min(1),
  tokens: z.record(z.string()).default({}),
  spec: titleSpecSchema
});
export type TitleTemplateFile = z.infer<typeof titleTemplateFileSchema>;
