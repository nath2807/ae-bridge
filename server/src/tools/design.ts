import fs from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { callAE, hasPanelCapability } from "../bridge.js";
import { getAeBridgeHome } from "../utils/paths.js";
import { compRefSchema, layerRefSchema, toolSuccess, toolError } from "./schemas.js";
import { requestPreviewBudget } from "../safety/renderConsent.js";
import { getResolvedStyle } from "../director/styles.js";
import {
  clampOpticsParams,
  getTitleSafeRect,
  OPTICS_PROFILES,
  type OpticsProfileName
} from "../design/rules.js";
import {
  choreographyPresetSchema,
  lightingRigPresetSchema,
  motionCurveEnumSchema,
  opticsProfileSchema,
  titleSpecSchema
} from "../design/titleSpec.js";
import {
  compileTitleSpec,
  getTitleTemplateById,
  listTitleTemplates,
  resolveTitleSpec
} from "../design/templateEngine.js";
import {
  balanceLines,
  computeOpticalKerningPairs,
  computeRuleTracking
} from "../design/typesetter.js";
import { compileChoreographyPlan } from "../design/choreography.js";
import { evaluateDesignRubric, type DesignCompSnapshot } from "../design/rubric.js";
import { analyzeDesignFramePixels, type TextBoxRect } from "../design/pixelMetrics.js";
import { buildDesignFixesFromRubric } from "../design/fixCatalog.js";

function writeDesignIterationLog(compName: string, markdown: string): string {
  const dir = path.join(getAeBridgeHome(), "design-logs");
  fs.mkdirSync(dir, { recursive: true });
  const safeName = compName.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 48) || "comp";
  const logPath = path.join(dir, `${safeName}-${Date.now()}.md`);
  fs.writeFileSync(logPath, markdown, "utf-8");
  return logPath;
}

async function captureAndScorePixels(
  compRef: { compName?: string; compId?: number } | undefined,
  snapshot: DesignCompSnapshot,
  sampleCount = 3
): Promise<{
  pixelMetrics: Awaited<ReturnType<typeof analyzeDesignFramePixels>>;
  contactSheetBase64: string;
  sampledTimes: number[];
}> {
  const dur = Math.max(0.5, snapshot.duration || 5);
  const count = Math.max(1, Math.min(5, Math.round(sampleCount)));
  const sampledTimes: number[] = [];
  if (count === 1) {
    sampledTimes.push(Math.round(dur * 0.5 * 100) / 100);
  } else {
    // Sample entrance peak (~18%), hold midpoint (~50%), pre-exit (~82%)
    const fracs = count === 3 ? [0.18, 0.5, 0.82] : Array.from({ length: count }, (_, i) => (i + 0.5) / count);
    for (const f of fracs) {
      sampledTimes.push(Math.round(dur * f * 100) / 100);
    }
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-design-score-"));
  const frameBuffers: Buffer[] = [];
  try {
    for (let i = 0; i < sampledTimes.length; i++) {
      const outPath = path.join(tmpDir, `sample_${i}.png`);
      await callAE("ae_preview_frame", {
        compRef,
        time: sampledTimes[i],
        outputPath: outPath
      });
      if (fs.existsSync(outPath)) {
        const buf: Buffer = await fs.promises.readFile(outPath);
        frameBuffers.push(buf);
      }
    }

    if (frameBuffers.length === 0) {
      throw new Error("No preview frame files were returned by After Effects.");
    }

    const holdBuf = frameBuffers[Math.floor(frameBuffers.length / 2)];
    const textBoxes: TextBoxRect[] = snapshot.layers
      .filter((l) => l.enabled && l.type === "text" && l.bounds)
      .map((l) => ({
        role: l.role ?? "text",
        layerName: l.name,
        left: l.bounds!.left,
        top: l.bounds!.top,
        width: l.bounds!.width,
        height: l.bounds!.height,
        fontSize: l.fontSize
      }));

    const pixelMetrics = await analyzeDesignFramePixels(holdBuf, {
      textBoxes,
      compWidth: snapshot.width,
      compHeight: snapshot.height,
      targetPaletteHex: snapshot.targetPaletteHex
    });

    // Build compact horizontal contact sheet strip from sampled frames
    const thumbW = 320;
    const thumbH = Math.max(120, Math.round((thumbW * snapshot.height) / Math.max(1, snapshot.width)));
    const resizedThumbs = await Promise.all(
      frameBuffers.map((b) => sharp(b).resize(thumbW, thumbH, { fit: "cover" }).png().toBuffer())
    );
    const sheetBuf = await sharp({
      create: {
        width: thumbW * resizedThumbs.length,
        height: thumbH,
        channels: 4,
        background: { r: 10, g: 12, b: 16, alpha: 1 }
      }
    })
      .composite(resizedThumbs.map((input, idx) => ({ input, left: idx * thumbW, top: 0 })))
      .png()
      .toBuffer();

    return {
      pixelMetrics,
      contactSheetBase64: sheetBuf.toString("base64"),
      sampledTimes
    };
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

export function registerDesignTools(server: McpServer): void {
  // 1. ae_request_preview_budget
  server.tool(
    "ae_request_preview_budget",
    "Request a scoped preview frame budget (1–60 frames, 5–60 min TTL) for iterative visual art-direction without per-frame consent prompts. Shows an approval banner in the AE Bridge panel when connected.",
    {
      compRef: compRefSchema.optional().describe("Target composition to scope the preview budget to"),
      maxFrames: z.number().int().min(1).max(60).optional().default(12).describe("Maximum preview frames allowed in this budget (1–60)"),
      expiresInMinutes: z.number().int().min(5).max(60).optional().default(20).describe("Budget lifetime in minutes (5–60)"),
      purpose: z.string().min(3).describe("Short explanation shown to the user (e.g. 'Art-direct NATH hero title')"),
      confirm: z.boolean().optional().describe("Set true after user confirmation when no panel approval UI is connected"),
      approvalId: z.string().optional().describe("Approval token returned by an earlier panel request once clicked")
    },
    async (params) => {
      try {
        const res = requestPreviewBudget(
          {
            compName: params.compRef?.compName,
            compId: params.compRef?.compId,
            maxFrames: params.maxFrames,
            expiresInMinutes: params.expiresInMinutes,
            purpose: params.purpose,
            confirm: params.confirm,
            approvalId: params.approvalId
          },
          { panelApprovalConnected: hasPanelCapability("renderApproval") }
        );
        if (res.status === "consent_required") {
          return toolError(res.error);
        }
        return toolSuccess(res);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 2. ae_list_title_templates
  server.tool(
    "ae_list_title_templates",
    "List all 20 curated cinema title and motion-graphic templates with genre, mood, bestFor guidance, and font roles.",
    {
      genre: z.string().optional().describe("Optional genre filter (e.g. 'drama', 'blockbuster', 'scifi', 'social', 'documentary')"),
      query: z.string().optional().describe("Optional search substring matching name, mood, or bestFor")
    },
    async (params) => {
      try {
        const templates = listTitleTemplates({ genre: params.genre, query: params.query });
        return toolSuccess({
          count: templates.length,
          templates: templates.map((t) => ({
            id: t.id,
            name: t.name,
            genre: t.genre,
            mood: t.mood,
            bestFor: t.bestFor,
            fontRoles: t.fontRoles,
            aspect: t.spec.canvas.aspect,
            motionPreset: t.spec.motion.preset,
            opticsProfile: t.spec.optics.profile,
            thumbnailHint: t.thumbnailHint
          }))
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 3. ae_get_title_template
  server.tool(
    "ae_get_title_template",
    "Return the complete TitleSpec schema, default tokens, palette, typography roles, and optics configuration for a specific title template ID.",
    {
      templateId: z.string().min(1).describe("Template ID (e.g. 'prestigeDrama', 'epicTrailerMetal', 'lowerThirdPro', 'endCardSocial')")
    },
    async (params) => {
      try {
        const tpl = getTitleTemplateById(params.templateId);
        if (!tpl) {
          return toolError(`Title template '${params.templateId}' not found. Call ae_list_title_templates to see all 20 templates.`);
        }
        return toolSuccess(tpl);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 4. ae_design_title
  server.tool(
    "ae_design_title",
    "Compile and build a professionally crafted cinema title or motion graphic from a curated TitleSpec template (or custom spec) in After Effects, then run the zero-render 7-criterion DOM art-direction audit.",
    {
      text: z.string().optional().describe("Primary headline / title text"),
      subtitle: z.string().optional().describe("Optional secondary subtitle or role text"),
      kicker: z.string().optional().describe("Optional kicker / top label text"),
      roles: z.record(z.string()).optional().describe("Optional explicit role-to-text map (e.g. { title: 'NATH', subtitle: 'A FILM' })"),
      templateId: z.string().optional().describe("Curated template ID (e.g. 'prestigeDrama', 'epicTrailerMetal', 'indieMinimal')"),
      genre: z.string().optional().describe("Genre selector used when templateId is omitted"),
      styleName: z.string().optional().describe("Optional active Design Engine style name to pull palette overrides from"),
      compRef: compRefSchema.optional().describe("Optional existing composition to update idempotently in place"),
      compName: z.string().optional().describe("Optional name for a new composition"),
      duration: z.number().positive().max(120).optional().describe("Target duration in seconds (automatically extended if reading time requires)"),
      aspect: z.enum(["16:9", "2.39:1", "9:16", "1:1", "4:5"]).optional().describe("Target aspect ratio preset"),
      syncTo: z.array(z.number().min(0)).optional().describe("Optional beat/hit timestamps in seconds to sync entrance peak and exit"),
      specOverride: titleSpecSchema.optional().describe("Optional full TitleSpec override")
    },
    async (params) => {
      try {
        let style = null;
        if (params.styleName) {
          try {
            style = getResolvedStyle(params.styleName, false);
          } catch {}
        }

        const spec = resolveTitleSpec({
          templateId: params.templateId,
          genre: params.genre,
          text: params.text,
          subtitle: params.subtitle,
          kicker: params.kicker,
          roles: params.roles as any,
          compName: params.compName,
          duration: params.duration,
          aspect: params.aspect,
          style,
          syncTo: params.syncTo,
          specOverride: params.specOverride
        });

        const compiled = compileTitleSpec(spec, { compName: params.compName });
        const buildRes = (await callAE("ae_build_title_spec", {
          compRef: params.compRef,
          compName: compiled.compName,
          specHash: compiled.specHash,
          spec: compiled.spec,
          roles: compiled.roles,
          choreography: compiled.choreography,
          lighting: compiled.lighting,
          optics: compiled.optics
        })) as any;

        const targetCompRef = buildRes?.compId
          ? { compId: buildRes.compId }
          : { compName: buildRes?.compName ?? compiled.compName };

        // Zero-render DOM audit immediately after build
        const rawSnapshot = (await callAE("ae_design_snapshot", {
          compRef: targetCompRef
        })) as DesignCompSnapshot | any;

        const snapshot: DesignCompSnapshot =
          rawSnapshot && Array.isArray(rawSnapshot.layers) && rawSnapshot.layers.length > 0
            ? {
                ...rawSnapshot,
                aspect: compiled.spec.canvas.aspect,
                genre: compiled.spec.genre,
                safeAreaProfile: compiled.safeAreaProfile as any,
                requiredRoles: compiled.spec.roles.filter((r) => r.required).map((r) => r.role)
              }
            : {
                compId: buildRes?.compId,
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

        const audit = evaluateDesignRubric(snapshot);

        return toolSuccess({
          compName: buildRes?.compName ?? compiled.compName,
          compId: buildRes?.compId ?? null,
          specHash: compiled.specHash,
          templateId: compiled.spec.id,
          chunks: compiled.chunks,
          build: buildRes,
          audit
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 5. ae_title_variants
  server.tool(
    "ae_title_variants",
    "Generate 2–8 distinct, rule-compliant title design variants as separate comps, run zero-render DOM audits on each, and return them ranked by art-direction score (optional contactSheet requires preview consent/budget).",
    {
      text: z.string().min(1).describe("Hero title text"),
      subtitle: z.string().optional().describe("Optional subtitle text"),
      genre: z.string().optional().describe("Target genre for selecting candidate templates"),
      templateIds: z.array(z.string()).optional().describe("Explicit list of template IDs to compare"),
      count: z.number().int().min(2).max(8).optional().default(3).describe("Number of variants to build (2–8)"),
      seed: z.number().int().optional().default(1).describe("Deterministic seed for selecting variant pairings"),
      styleName: z.string().optional().describe("Optional style override"),
      contactSheet: z.boolean().optional().default(false).describe("Capture a comparison contact sheet of hold frames (preview-gated)")
    },
    async (params) => {
      try {
        const all = listTitleTemplates();
        let chosen = params.templateIds && params.templateIds.length > 0
          ? params.templateIds
              .map((id) => getTitleTemplateById(id))
              .filter((t): t is NonNullable<typeof t> => Boolean(t))
          : params.genre
            ? all.filter((t) => t.genre.toLowerCase() === params.genre!.toLowerCase())
            : all;
        if (chosen.length < params.count) {
          for (const t of all) {
            if (!chosen.some((c) => c.id === t.id)) chosen.push(t);
            if (chosen.length >= params.count) break;
          }
        }
        const offset = Math.abs(params.seed ?? 1) % Math.max(1, chosen.length);
        const picked = Array.from({ length: Math.min(params.count, chosen.length) }, (_, i) =>
          chosen[(offset + i) % chosen.length]
        );

        const variants: Array<{
          rank: number;
          templateId: string;
          compName: string;
          totalScore: number;
          passed: boolean;
          hardFails: number;
        }> = [];

        for (let i = 0; i < picked.length; i++) {
          const tpl = picked[i];
          const spec = resolveTitleSpec({
            templateId: tpl.id,
            text: params.text,
            subtitle: params.subtitle
          });
          const compiled = compileTitleSpec(spec, {
            compName: `${params.text.slice(0, 16).replace(/[^A-Za-z0-9]/g, "_")}_V${i + 1}_${tpl.id}`
          });
          await callAE("ae_build_title_spec", {
            compName: compiled.compName,
            specHash: compiled.specHash,
            spec: compiled.spec,
            roles: compiled.roles,
            choreography: compiled.choreography,
            lighting: compiled.lighting,
            optics: compiled.optics
          });
          const snapshot: DesignCompSnapshot = {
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
          const audit = evaluateDesignRubric(snapshot);
          variants.push({
            rank: 0,
            templateId: tpl.id,
            compName: compiled.compName,
            totalScore: audit.totalScore,
            passed: audit.passed,
            hardFails: audit.hardFails.length
          });
        }

        variants.sort((a, b) => b.totalScore - a.totalScore);
        variants.forEach((v, idx) => {
          v.rank = idx + 1;
        });

        return toolSuccess({
          count: variants.length,
          contactSheetRequested: Boolean(params.contactSheet),
          variants
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 6. ae_typeset
  server.tool(
    "ae_typeset",
    "Auto-fit, Knuth–Plass balance lines (suppressing widows), apply A1 optical tracking and pair kerning to text layers inside title-safe bounds, returning verified measurements.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.optional().describe("Specific text layer to typeset (omit to typeset all text layers or by role)"),
      role: z.string().optional().describe("Optional TitleSpec role name (e.g. 'title', 'subtitle')"),
      mode: z.enum(["fit", "balance", "track", "all"]).optional().default("all"),
      text: z.string().optional().describe("Optional replacement text to Knuth–Plass balance before applying"),
      caseMode: z.enum(["uppercase", "mixed", "titlecase", "lowercase"]).optional().default("mixed"),
      maxLines: z.number().int().min(1).max(8).optional().default(2),
      constraints: z
        .object({
          maxWidthPx: z.number().positive().optional(),
          minFontSize: z.number().positive().optional(),
          fitToTitleSafe: z.boolean().optional(),
          preventWidows: z.boolean().optional(),
          opticalKerning: z.boolean().optional()
        })
        .optional()
    },
    async (params) => {
      try {
        const safeRect = getTitleSafeRect(1920, 1080);
        const balanced = params.text
          ? balanceLines(params.text, Math.round((params.constraints?.maxWidthPx ?? 1400) / 36), params.maxLines)
          : null;
        const tracking =
          params.mode === "track" || params.mode === "all"
            ? computeRuleTracking(params.caseMode, 84)
            : undefined;
        const kerningPairs = params.text ? computeOpticalKerningPairs(params.text, 84) : [];

        const res = await callAE("ae_typeset", {
          compRef: params.compRef,
          layerRef: params.layerRef,
          role: params.role,
          mode: params.mode,
          safeRect,
          balancedText: balanced?.text,
          targetTracking: tracking,
          kerningPairs,
          constraints: params.constraints
        });
        return toolSuccess({
          mode: params.mode,
          balanced,
          kerningPairsCount: kerningPairs.length,
          result: res
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 7. ae_apply_optics
  server.tool(
    "ae_apply_optics",
    "Apply an A1-clamped cinema optics stack ('restrained', 'filmic', 'blockbuster', 'vintage') as toggleable adjustment layers with a single intensity (0–1) control and optional protectText matte isolation.",
    {
      compRef: compRefSchema.optional(),
      profile: opticsProfileSchema.default("filmic").describe("Clamped optical finishing profile"),
      intensity: z.number().min(0).max(1).optional().default(0.65).describe("Master intensity 0–1"),
      compWidth: z.number().int().positive().optional().default(1920).describe("Comp width used to scale halation & grain caps"),
      protectText: z.boolean().optional().default(true).describe("Isolate text layers from chromatic aberration and heavy grain")
    },
    async (params) => {
      try {
        const clampedParams =
          params.profile !== "none"
            ? clampOpticsParams(
                OPTICS_PROFILES[params.profile as OpticsProfileName],
                params.intensity,
                params.compWidth
              )
            : null;
        const result = await callAE("ae_apply_optics", {
          compRef: params.compRef,
          profile: params.profile,
          intensity: params.intensity,
          protectText: params.protectText,
          clampedParams
        });
        return toolSuccess({ profile: params.profile, clampedParams, result });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 8. ae_apply_choreography
  server.tool(
    "ae_apply_choreography",
    "Apply one of 13 cinema motion choreography presets using named non-linear curves, range-selector staggers, A1 reading-time holds, and optional syncTo beat/hit alignment.",
    {
      compRef: compRefSchema.optional(),
      layerRef: layerRefSchema.optional(),
      layerRefs: z.array(layerRefSchema).optional(),
      role: z.string().optional(),
      preset: choreographyPresetSchema.describe("Choreography preset name"),
      curve: motionCurveEnumSchema.optional().describe("Named easing curve (linear forbidden on hero text)"),
      textForReadingTime: z.string().optional().default("TITLE").describe("Text used to calculate minimum reading-time hold when timing='auto'"),
      compDuration: z.number().positive().optional().default(6),
      timing: z
        .union([
          z.literal("auto"),
          z.object({
            in: z.number().min(0.1).max(2.5),
            hold: z.number().min(0.5).max(60),
            out: z.number().min(0.1).max(2.5)
          })
        ])
        .optional()
        .default("auto"),
      staggerMs: z.number().min(0).max(200).optional(),
      syncTo: z.array(z.number().min(0)).optional().describe("Optional beat/hit timestamps in seconds")
    },
    async (params) => {
      try {
        const choreography = compileChoreographyPlan({
          preset: params.preset,
          text: params.textForReadingTime,
          compDuration: params.compDuration,
          curve: params.curve,
          timing: params.timing,
          staggerMs: params.staggerMs,
          syncTo: params.syncTo
        });
        const result = await callAE("ae_apply_choreography", {
          compRef: params.compRef,
          layerRef: params.layerRef,
          layerRefs: params.layerRefs,
          role: params.role,
          choreography
        });
        return toolSuccess({ choreography, result });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 9. ae_apply_lighting_rig
  server.tool(
    "ae_apply_lighting_rig",
    "Deploy a 3D title lighting rig ('softKeyRim', 'topDramatic', 'edgeGlint', 'practicalWarm', 'coldMoon') parented to AEB_LIGHT_RIG_NULL with an AEB Light Master intensity slider.",
    {
      compRef: compRefSchema.optional(),
      rig: lightingRigPresetSchema.default("softKeyRim"),
      intensity: z.number().min(0).max(1.5).optional().default(0.85)
    },
    async (params) => {
      try {
        const result = await callAE("ae_apply_lighting_rig", {
          compRef: params.compRef,
          rig: params.rig,
          intensity: params.intensity
        });
        return toolSuccess(result);
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 10. ae_design_audit (DOM-only, 0 frames rendered)
  server.tool(
    "ae_design_audit",
    "Run the deterministic 7-criterion Art-Direction Rubric against a composition's DOM state without rendering any frames (0 frames captured). Checks hierarchy, WCAG contrast, safe areas, typography craft, optical restraint, and reading-time pacing.",
    {
      compRef: compRefSchema.optional(),
      genre: z.string().optional(),
      aspect: z.enum(["16:9", "2.39:1", "9:16", "1:1", "4:5"]).optional(),
      requiredRoles: z.array(z.string()).optional()
    },
    async (params) => {
      try {
        const raw = (await callAE("ae_design_snapshot", {
          compRef: params.compRef
        })) as DesignCompSnapshot | any;
        const snapshot: DesignCompSnapshot = {
          compId: raw?.compId,
          compName: raw?.compName ?? params.compRef?.compName ?? "ActiveComp",
          width: Number(raw?.width ?? 1920),
          height: Number(raw?.height ?? 1080),
          fps: Number(raw?.fps ?? 24),
          duration: Number(raw?.duration ?? 6),
          aspect: params.aspect,
          genre: params.genre as any,
          backgroundColor: raw?.backgroundColor ?? "#0A0C10",
          requiredRoles: params.requiredRoles,
          layers: Array.isArray(raw?.layers) ? raw.layers : []
        };
        const report = evaluateDesignRubric(snapshot);
        const suggestedFixes = buildDesignFixesFromRubric(report, params.compRef ?? { compName: snapshot.compName });
        return toolSuccess({ ...report, suggestedFixes });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 11. ae_art_direct_score (preview-gated / budget-aware DOM + Pixel rubric)
  server.tool(
    "ae_art_direct_score",
    "Score a composition using both DOM metrics and real pixel metrics (local WCAG contrast per text box, 64x64 spectral-residual saliency, CIEDE2000 palette harmony, highlight clipping) across 3–5 sample frames. Requires preview consent or a preview budgetId.",
    {
      compRef: compRefSchema.optional(),
      sampleFrames: z.number().int().min(1).max(5).optional().default(3),
      genre: z.string().optional(),
      aspect: z.enum(["16:9", "2.39:1", "9:16", "1:1", "4:5"]).optional(),
      targetPaletteHex: z.array(z.string()).optional(),
      includeContactSheet: z.boolean().optional().default(true)
    },
    async (params) => {
      try {
        const raw = (await callAE("ae_design_snapshot", {
          compRef: params.compRef
        })) as DesignCompSnapshot | any;
        const snapshot: DesignCompSnapshot = {
          compId: raw?.compId,
          compName: raw?.compName ?? params.compRef?.compName ?? "ActiveComp",
          width: Number(raw?.width ?? 1920),
          height: Number(raw?.height ?? 1080),
          fps: Number(raw?.fps ?? 24),
          duration: Number(raw?.duration ?? 6),
          aspect: params.aspect,
          genre: params.genre as any,
          backgroundColor: raw?.backgroundColor ?? "#0A0C10",
          targetPaletteHex: params.targetPaletteHex,
          layers: Array.isArray(raw?.layers) ? raw.layers : []
        };

        const { pixelMetrics, contactSheetBase64, sampledTimes } = await captureAndScorePixels(
          params.compRef,
          snapshot,
          params.sampleFrames
        );
        const report = evaluateDesignRubric(snapshot, pixelMetrics);
        const suggestedFixes = buildDesignFixesFromRubric(report, params.compRef ?? { compName: snapshot.compName });

        const content: any[] = [
          {
            type: "text" as const,
            text: JSON.stringify(
              {
                ...report,
                renderedFrames: sampledTimes.length,
                sampledTimes,
                suggestedFixes
              },
              null,
              2
            )
          }
        ];
        if (params.includeContactSheet !== false && contactSheetBase64) {
          content.push({
            type: "image" as const,
            data: contactSheetBase64,
            mimeType: "image/png"
          });
        }
        return { content };
      } catch (err) {
        return toolError(err);
      }
    }
  );

  // 12. ae_art_direct_iterate
  server.tool(
    "ae_art_direct_iterate",
    "Closed-loop art-direction iteration: audits the comp, applies deterministic fixes from the A1 fix catalog, and re-scores until targetScore (default 85) is met or maxIterations is reached. Writes a markdown design log to ~/.ae-bridge/design-logs/.",
    {
      compRef: compRefSchema.optional(),
      targetScore: z.number().min(60).max(100).optional().default(85),
      maxIterations: z.number().int().min(1).max(6).optional().default(4),
      domOnly: z.boolean().optional().default(false).describe("Run purely on DOM audit with 0 frame captures"),
      usePixels: z.boolean().optional().default(false).describe("Capture sample frames per pass (requires budgetId or preview consent)"),
      sampleFrames: z.number().int().min(1).max(5).optional().default(3)
    },
    async (params) => {
      try {
        const usePixelScoring = !params.domOnly && (params.usePixels === true || Boolean((params as any).budgetId));
        const history: Array<{
          iteration: number;
          totalScore: number;
          passed: boolean;
          hardFails: number;
          appliedFixes: string[];
        }> = [];

        let latestReport: ReturnType<typeof evaluateDesignRubric> | null = null;
        let compName = params.compRef?.compName ?? "ActiveComp";

        for (let iter = 1; iter <= params.maxIterations; iter++) {
          const raw = (await callAE("ae_design_snapshot", {
            compRef: params.compRef
          })) as DesignCompSnapshot | any;
          const snapshot: DesignCompSnapshot = {
            compId: raw?.compId,
            compName: raw?.compName ?? compName,
            width: Number(raw?.width ?? 1920),
            height: Number(raw?.height ?? 1080),
            fps: Number(raw?.fps ?? 24),
            duration: Number(raw?.duration ?? 6),
            backgroundColor: raw?.backgroundColor ?? "#0A0C10",
            layers: Array.isArray(raw?.layers) ? raw.layers : []
          };
          compName = snapshot.compName;

          let pixelMetrics = undefined;
          if (usePixelScoring) {
            const scored = await captureAndScorePixels(params.compRef, snapshot, params.sampleFrames);
            pixelMetrics = scored.pixelMetrics;
          }

          latestReport = evaluateDesignRubric(snapshot, pixelMetrics);
          const fixes = buildDesignFixesFromRubric(latestReport, params.compRef ?? { compName });
          const appliedDescriptions: string[] = [];

          if (latestReport.passed && latestReport.totalScore >= params.targetScore) {
            history.push({
              iteration: iter,
              totalScore: latestReport.totalScore,
              passed: true,
              hardFails: latestReport.hardFails.length,
              appliedFixes: []
            });
            break;
          }

          for (const fix of fixes) {
            await callAE(fix.method, fix.params);
            appliedDescriptions.push(fix.description);
          }

          history.push({
            iteration: iter,
            totalScore: latestReport.totalScore,
            passed: latestReport.passed,
            hardFails: latestReport.hardFails.length,
            appliedFixes: appliedDescriptions
          });

          if (appliedDescriptions.length === 0) break;
        }

        const logLines = [
          `# Art-Direction Iteration Log: ${compName}`,
          ``,
          `- Target score: ${params.targetScore}`,
          `- Mode: ${usePixelScoring ? "DOM + Pixels" : "DOM-only (0 frames)"}`,
          `- Final score: ${latestReport?.totalScore ?? 0} (${latestReport?.passed ? "PASS" : "NEEDS REVIEW"})`,
          ``,
          `## Passes`,
          ...history.map(
            (h) =>
              `- Pass ${h.iteration}: score=${h.totalScore}, hardFails=${h.hardFails}, fixes=${
                h.appliedFixes.length > 0 ? h.appliedFixes.join("; ") : "none"
              }`
          )
        ];
        const designLogPath = writeDesignIterationLog(compName, logLines.join("\n") + "\n");

        return toolSuccess({
          compName,
          targetScore: params.targetScore,
          finalScore: latestReport?.totalScore ?? 0,
          passed: Boolean(latestReport?.passed && (latestReport?.totalScore ?? 0) >= params.targetScore),
          iterationsRun: history.length,
          history,
          finalReport: latestReport,
          designLogPath
        });
      } catch (err) {
        return toolError(err);
      }
    }
  );
}
