export type AuditSeverity = "error" | "warning" | "info";

export interface SuggestedFix {
  tool: string;
  args: Record<string, unknown>;
  description: string;
}

export interface AuditIssue {
  severity: AuditSeverity;
  category: "comp" | "effect" | "matte" | "layer" | "footage" | "expression";
  code: string;
  layerIndex?: number;
  layerName?: string;
  effectName?: string;
  message: string;
  suggestedFix?: SuggestedFix;
}

export interface CompAuditSnapshot {
  compId: number;
  compName: string;
  width: number;
  height: number;
  duration: number;
  frameRate: number;
  resolutionFactor: [number, number];
  draft3d: boolean;
  expectFinalQuality?: boolean;
  layers: Array<{
    index: number;
    name: string;
    type: string;
    enabled: boolean;
    isTrackMatte?: boolean;
    guideLayer?: boolean;
    inPoint: number;
    outPoint: number;
    opacitiesAtSampleTimes?: number[];
    hasMasks?: boolean;
    opaqueFootage?: boolean;
    footageMissing?: boolean;
    footagePath?: string | null;
    trackMatteType?: string;
    trackMatteLayerIndex?: number | null;
    effects?: Array<{
      index: number;
      name: string;
      matchName: string;
      enabled: boolean;
      layerInputProps?: Array<{ name: string; matchName: string; value: number }>;
      blurRadius?: number | null;
      glowBasedOn?: number | null;
    }>;
    expressionErrors?: Array<{
      path: string;
      error: string;
    }>;
  }>;
}

export interface CompAuditReport {
  compId: number;
  compName: string;
  status: "pass" | "warn" | "fail";
  renderedFrames: 0;
  summary: {
    errors: number;
    warnings: number;
    info: number;
    totalIssues: number;
  };
  issues: AuditIssue[];
}

const LAYER_INPUT_EFFECT_MATCHNAMES = new Set([
  "ADBE Camera Lens Blur",
  "ADBE Displacement Map",
  "ADBE Set Matte3",
  "ADBE Set Matte2",
  "ADBE Compound Blur",
  "ADBE Calculations",
  "ADBE Blend",
  "ADBE Texturize"
]);

/**
 * Pure deterministic DOM-only composition auditor (renders 0 frames).
 * Flags silent misconfigurations: non-Full resolution, Draft 3D, unlinked layer-input effects,
 * alpha-keyed glows on opaque footage, disabled/zero-opacity/trimmed layers, missing footage,
 * and expression errors—paired with one-call suggested fixes.
 */
export function evaluateCompAuditSnapshot(snapshot: CompAuditSnapshot): CompAuditReport {
  const issues: AuditIssue[] = [];
  const expectFinal = snapshot.expectFinalQuality !== false;
  const compRef = { compId: snapshot.compId };

  // 1. Resolution factor & Draft 3D
  const [rx, ry] = snapshot.resolutionFactor || [1, 1];
  if (expectFinal && (rx > 1 || ry > 1)) {
    const label = rx === 2 ? "Half" : rx === 3 ? "Third" : rx === 4 ? "Quarter" : `1/${rx}`;
    issues.push({
      severity: "error",
      category: "comp",
      code: "NON_FULL_RESOLUTION",
      message: `Composition '${snapshot.compName}' resolutionFactor is [${rx}, ${ry}] (${label}), not Full [1, 1]. Previews and metrics will be blurred/downsampled.`,
      suggestedFix: {
        tool: "ae_update_comp",
        args: { compRef, resolutionFactor: [1, 1] },
        description: "Set composition resolution to Full [1, 1]"
      }
    });
  }

  if (expectFinal && snapshot.draft3d) {
    issues.push({
      severity: "warning",
      category: "comp",
      code: "DRAFT_3D_ENABLED",
      message: `Composition '${snapshot.compName}' has Draft 3D enabled, disabling lights, shadows, and depth of field.`,
      suggestedFix: {
        tool: "ae_update_comp",
        args: { compRef, draft3d: false },
        description: "Disable Draft 3D mode"
      }
    });
  }

  const layers = snapshot.layers || [];
  const maxLayerIdx = layers.length;

  for (const layer of layers) {
    const layerRef = { index: layer.index };
    const isVisualLayer =
      layer.type !== "null" &&
      layer.type !== "camera" &&
      layer.type !== "light" &&
      layer.type !== "audio";

    // 2. Missing / offline footage
    if (layer.footageMissing) {
      issues.push({
        severity: "error",
        category: "footage",
        code: "MISSING_FOOTAGE",
        layerIndex: layer.index,
        layerName: layer.name,
        message: `Layer '${layer.name}' references missing/offline footage${layer.footagePath ? ` (${layer.footagePath})` : ""}.`,
        suggestedFix: {
          tool: "ae_audit_missing_assets",
          args: { includeUsedIn: true },
          description: "Inspect missing footage items for relinking"
        }
      });
    }

    // 3. Expression errors
    if (layer.expressionErrors && layer.expressionErrors.length > 0) {
      for (const exprErr of layer.expressionErrors) {
        issues.push({
          severity: "error",
          category: "expression",
          code: "EXPRESSION_ERROR",
          layerIndex: layer.index,
          layerName: layer.name,
          message: `Expression error on '${layer.name}' (${exprErr.path}): ${exprErr.error}`,
          suggestedFix: {
            tool: "ae_autofix_expressions",
            args: { compRef },
            description: "Run automated expression lint & autofix on composition"
          }
        });
      }
    }

    // 4. Effects: unlinked layer inputs & alpha-keyed glows on opaque footage
    if (layer.effects && layer.effects.length > 0) {
      for (const fx of layer.effects) {
        if (!fx.enabled) continue;

        if (fx.layerInputProps && fx.layerInputProps.length > 0) {
          for (const lp of fx.layerInputProps) {
            const isKnownLayerFx = LAYER_INPUT_EFFECT_MATCHNAMES.has(fx.matchName);
            const unlinked = Number(lp.value) === 0 || Number(lp.value) > maxLayerIdx;
            if (isKnownLayerFx && unlinked) {
              // For Camera Lens Blur, only warn/error if Blur Radius > 0 (otherwise effect is dormant)
              if (
                fx.matchName === "ADBE Camera Lens Blur" &&
                typeof fx.blurRadius === "number" &&
                fx.blurRadius <= 0
              ) {
                continue;
              }
              issues.push({
                severity: "error",
                category: "effect",
                code: "EFFECT_UNLINKED_LAYER_INPUT",
                layerIndex: layer.index,
                layerName: layer.name,
                effectName: fx.name,
                message: `Effect '${fx.name}' [${fx.matchName}] on layer '${layer.name}' has layer-input '${lp.name}' set to None (0) or invalid index.`,
                suggestedFix: {
                  tool: "ae_set_effect_property",
                  args: {
                    compRef,
                    layerRef,
                    effect: fx.name,
                    property: lp.name,
                    value: 1
                  },
                  description: `Link '${lp.name}' on '${fx.name}' to the intended map/source layer index`
                }
              });
            }
          }
        }

        // Glow (ADBE Glo2) keyed on Alpha Channel (2) over opaque footage/solid without masks
        if (
          fx.matchName === "ADBE Glo2" &&
          fx.glowBasedOn === 2 &&
          layer.opaqueFootage &&
          !layer.hasMasks
        ) {
          issues.push({
            severity: "warning",
            category: "effect",
            code: "GLOW_ALPHA_ON_OPAQUE",
            layerIndex: layer.index,
            layerName: layer.name,
            effectName: fx.name,
            message: `Glow '${fx.name}' on opaque layer '${layer.name}' is set to 'Glow Based On = Alpha Channel (2)', which produces a flat rectangular/disc halo instead of glowing color luminance.`,
            suggestedFix: {
              tool: "ae_set_effect_property",
              args: {
                compRef,
                layerRef,
                effect: fx.name,
                property: "Glow Based On",
                value: 1
              },
              description: "Switch Glow Based On to Color Channels (1)"
            }
          });
        }
      }
    }

    // 5. Broken track matte reference
    if (
      layer.trackMatteType &&
      layer.trackMatteType !== "NONE" &&
      (!layer.trackMatteLayerIndex || layer.trackMatteLayerIndex < 1 || layer.trackMatteLayerIndex > maxLayerIdx)
    ) {
      issues.push({
        severity: "error",
        category: "matte",
        code: "BROKEN_TRACK_MATTE",
        layerIndex: layer.index,
        layerName: layer.name,
        message: `Layer '${layer.name}' uses track matte '${layer.trackMatteType}' but its source matte layer is missing or out of range.`,
        suggestedFix: {
          tool: "ae_set_track_matte",
          args: { compRef, layerRef, matteType: "NONE" },
          description: "Clear or re-link broken track matte"
        }
      });
    }

    // 6. Layer visibility, zero opacity, or trimmed outside comp
    if (isVisualLayer) {
      if (!layer.enabled && !layer.isTrackMatte && !layer.guideLayer) {
        issues.push({
          severity: "info",
          category: "layer",
          code: "LAYER_DISABLED",
          layerIndex: layer.index,
          layerName: layer.name,
          message: `Visual layer '${layer.name}' (index ${layer.index}) is disabled (eyeball off) and not used as a track matte or guide.`,
          suggestedFix: {
            tool: "ae_update_layer",
            args: { compRef, layerRef, enabled: true },
            description: "Enable layer visibility if intended to render"
          }
        });
      }

      if (layer.outPoint <= layer.inPoint || layer.outPoint <= 0 || layer.inPoint >= snapshot.duration) {
        issues.push({
          severity: "warning",
          category: "layer",
          code: "LAYER_TRIMMED_OUTSIDE_COMP",
          layerIndex: layer.index,
          layerName: layer.name,
          message: `Layer '${layer.name}' is trimmed outside composition bounds (in=${layer.inPoint}s, out=${layer.outPoint}s, comp duration=${snapshot.duration}s).`,
          suggestedFix: {
            tool: "ae_update_layer",
            args: { compRef, layerRef, inPoint: 0, outPoint: snapshot.duration },
            description: "Reset layer in/out points inside composition duration"
          }
        });
      }

      if (
        layer.enabled &&
        layer.opacitiesAtSampleTimes &&
        layer.opacitiesAtSampleTimes.length > 0 &&
        layer.opacitiesAtSampleTimes.every((op) => op <= 0.01)
      ) {
        issues.push({
          severity: "warning",
          category: "layer",
          code: "LAYER_ZERO_OPACITY",
          layerIndex: layer.index,
          layerName: layer.name,
          message: `Enabled layer '${layer.name}' has 0% opacity across all sampled key times.`,
          suggestedFix: {
            tool: "ae_set_transform",
            args: { compRef, layerRef, opacity: 100 },
            description: "Raise layer opacity above 0% if intended to be visible"
          }
        });
      }
    }
  }

  let errors = 0;
  let warnings = 0;
  let info = 0;
  for (const iss of issues) {
    if (iss.severity === "error") errors++;
    else if (iss.severity === "warning") warnings++;
    else info++;
  }

  const status: "pass" | "warn" | "fail" = errors > 0 ? "fail" : warnings > 0 ? "warn" : "pass";

  return {
    compId: snapshot.compId,
    compName: snapshot.compName,
    status,
    renderedFrames: 0,
    summary: {
      errors,
      warnings,
      info,
      totalIssues: issues.length
    },
    issues
  };
}
