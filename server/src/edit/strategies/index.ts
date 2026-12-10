import type { CutPlan } from "../cutPlan.js";
import type { StrategyInput } from "./types.js";
import { buildTalkingHeadPlan } from "./talkingHead.js";
import { buildMusicMontagePlan } from "./musicMontage.js";
import { buildTrailerPlan } from "./trailer.js";
import { buildSocialShortPlan } from "./socialShort.js";
import { buildInterviewDocPlan } from "./interviewDoc.js";
import { buildHighlightReelPlan } from "./highlightReel.js";

export type { EditBrief, StrategyInput } from "./types.js";

export function runEditStrategy(input: StrategyInput): CutPlan {
  switch (input.brief.style) {
    case "talkingHead":
      return buildTalkingHeadPlan(input);
    case "musicMontage":
      return buildMusicMontagePlan(input);
    case "trailer":
      return buildTrailerPlan(input);
    case "socialShort":
      return buildSocialShortPlan(input);
    case "interviewDoc":
      return buildInterviewDocPlan(input);
    case "highlightReel":
      return buildHighlightReelPlan(input);
  }
}
