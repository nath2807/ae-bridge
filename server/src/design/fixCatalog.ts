/**
 * Deterministic Art-Direction Fix Catalog (A8 — v2.3).
 * Maps rubric hard-fails and deductions into concrete AE bridge tool patches
 * executed inside ae_art_direct_iterate.
 */

import type { DesignRubricReport } from "./rubric.js";

export interface DesignFixAction {
  issueCode: string;
  layerName?: string;
  tool: "ae_typeset" | "ae_apply_choreography" | "ae_apply_optics" | "ae_update_comp" | "ae_update_text";
  method: string;
  params: Record<string, unknown>;
  description: string;
}

/**
 * Generates an ordered, de-duplicated list of concrete tool patches for the issues
 * reported by evaluateDesignRubric().
 */
export function buildDesignFixesFromRubric(
  report: DesignRubricReport,
  compRef: { compName?: string; compId?: number }
): DesignFixAction[] {
  const actions: DesignFixAction[] = [];
  const seen = new Set<string>();

  const pushUnique = (key: string, action: DesignFixAction) => {
    if (!seen.has(key)) {
      seen.add(key);
      actions.push(action);
    }
  };

  // 1. Hard fails first
  for (const hf of report.hardFails) {
    if (hf.code === "OUTSIDE_TITLE_SAFE") {
      pushUnique(`fit:${hf.layerName ?? "all"}`, {
        issueCode: hf.code,
        layerName: hf.layerName,
        tool: "ae_typeset",
        method: "ae_typeset",
        params: {
          compRef,
          layerRef: hf.layerName ? { layerName: hf.layerName } : undefined,
          mode: "all",
          constraints: { fitToTitleSafe: true, preventWidows: true }
        },
        description: `Auto-fit '${hf.layerName ?? "text layers"}' inside title-safe bounds`
      });
    } else if (hf.code === "HOLD_BELOW_READING_TIME") {
      pushUnique("timing:hold", {
        issueCode: hf.code,
        layerName: hf.layerName,
        tool: "ae_apply_choreography",
        method: "ae_apply_choreography",
        params: {
          compRef,
          layerRef: hf.layerName ? { layerName: hf.layerName } : undefined,
          preset: "trackingIn",
          timing: "auto"
        },
        description: "Extend hold duration to satisfy A1 reading-time rule"
      });
    } else if (hf.code === "CONTRAST_BELOW_3_TO_1") {
      pushUnique(`contrast:${hf.layerName ?? "all"}`, {
        issueCode: hf.code,
        layerName: hf.layerName,
        tool: "ae_update_text",
        method: "ae_update_text",
        params: {
          compRef,
          layerRef: hf.layerName ? { layerName: hf.layerName } : { layerIndex: 1 },
          fillColor: "#F5F7FA"
        },
        description: `Lift text luminance on '${hf.layerName ?? "hero text"}' to meet WCAG >= 4.5:1`
      });
    } else if (hf.code === "TEXT_BOX_CLIPPED_PIXELS") {
      pushUnique("optics:clamp", {
        issueCode: hf.code,
        layerName: hf.layerName,
        tool: "ae_apply_optics",
        method: "ae_apply_optics",
        params: {
          compRef,
          profile: "restrained",
          intensity: 0.45,
          protectText: true
        },
        description: "Clamp bloom/glow and isolate text from optical effects to stop highlight clipping"
      });
    }
  }

  // 2. Criteria deductions
  for (const crit of Object.values(report.criteria)) {
    for (const d of crit.deductions) {
      if (d.code === "WIDOW_LINE" || d.code === "TRACKING_OUT_OF_RANGE" || d.code === "NON_OPTICAL_KERNING" || d.code === "TEXT_TOO_SMALL") {
        pushUnique(`typeset:${d.layerName ?? "all"}`, {
          issueCode: d.code,
          layerName: d.layerName,
          tool: "ae_typeset",
          method: "ae_typeset",
          params: {
            compRef,
            layerRef: d.layerName ? { layerName: d.layerName } : undefined,
            mode: "all",
            constraints: { fitToTitleSafe: true, preventWidows: true, opticalKerning: true }
          },
          description: `Retypeset '${d.layerName ?? "text"}' (${d.code})`
        });
      } else if (
        d.code === "LINEAR_HERO_KEYFRAMES" ||
        d.code === "ENTRANCE_TIMING_OUT_OF_RANGE" ||
        d.code === "EXIT_TIMING_OUT_OF_RANGE" ||
        d.code === "EXCESSIVE_HOLD_DRIFT" ||
        d.code === "STAGGER_OUT_OF_RANGE"
      ) {
        pushUnique(`choreo:${d.layerName ?? "all"}`, {
          issueCode: d.code,
          layerName: d.layerName,
          tool: "ae_apply_choreography",
          method: "ae_apply_choreography",
          params: {
            compRef,
            layerRef: d.layerName ? { layerName: d.layerName } : undefined,
            preset: "trackingIn",
            timing: "auto"
          },
          description: `Apply eased A1 choreography curve on '${d.layerName ?? "hero text"}'`
        });
      } else if (
        d.code === "BLOOM_THRESHOLD_TOO_LOW" ||
        d.code === "HALATION_RADIUS_TOO_LARGE" ||
        d.code === "VIGNETTE_TOO_HEAVY" ||
        d.code === "EXCESSIVE_CA" ||
        d.code === "HIGHLIGHT_CLIPPING" ||
        d.code === "TRIPLE_LAYER_STYLE_ANTIPATTERN"
      ) {
        pushUnique("optics:clamp", {
          issueCode: d.code,
          layerName: d.layerName,
          tool: "ae_apply_optics",
          method: "ae_apply_optics",
          params: {
            compRef,
            profile: "restrained",
            intensity: 0.5,
            protectText: true
          },
          description: "Clamp optical stack to A1 caps with text protection"
        });
      } else if (d.code === "CONTRAST_BELOW_TARGET") {
        pushUnique(`contrast:${d.layerName ?? "all"}`, {
          issueCode: d.code,
          layerName: d.layerName,
          tool: "ae_update_text",
          method: "ae_update_text",
          params: {
            compRef,
            layerRef: d.layerName ? { layerName: d.layerName } : { layerIndex: 1 },
            fillColor: "#F5F7FA"
          },
          description: `Increase contrast on '${d.layerName ?? "text"}'`
        });
      }
    }
  }

  return actions;
}
