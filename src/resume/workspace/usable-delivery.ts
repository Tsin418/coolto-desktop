import {
  RESUME_GLOBAL_MINIMUM_USAGE_RATIO,
  RESUME_LAYOUT_TOLERANCE_PX,
} from "../compiler-types.js";
import { usableBelowStandard } from "./below-standard-delivery.js";
import { assessmentCandidates } from "./evidence-assessment-candidates.js";
import { resumeGenerationReadiness } from "./generation-readiness.js";
import { groundedAdditionTargets } from "./grounded-addition-targets.js";
import { pageFillStalled } from "./page-fill-progress.js";
import type { ResumeWorkspace } from "./types.js";
import type { ResumeUsageNextAction } from "./usage-next-action.js";

/** At the standard, or one complete and correct page the user may knowingly use as it is. */
export function isDeliverable(workspace: ResumeWorkspace): boolean {
  return usableBelowStandard(workspace) || resumeGenerationReadiness(workspace).ready;
}

/**
 * A usable draft is handed over at once. Only facts that are still missing on a page with room
 * for them come first; a fuller page and longer last lines are polish the user asks for.
 */
export function usableDeliveryAction(
  workspace: ResumeWorkspace,
): { mode: "stop" } | ResumeUsageNextAction | undefined {
  if (workspace.layoutPolish || !isDeliverable(workspace)) return undefined;
  return missingFactsAction(workspace) ?? { mode: "stop" };
}

function missingFactsAction(
  workspace: ResumeWorkspace,
): ResumeUsageNextAction | undefined {
  const compile = workspace.compileResult;
  const freeHeightPx = compile.availableHeightPx * RESUME_GLOBAL_MINIMUM_USAGE_RATIO -
    compile.usedHeightPx - RESUME_LAYOUT_TOLERANCE_PX;
  if (freeHeightPx <= 0 || pageFillStalled(workspace)) return undefined;
  const writable = new Set(
    assessmentCandidates(workspace).map((candidate) => candidate.evidenceId),
  );
  const facts = groundedAdditionTargets(workspace, Number.POSITIVE_INFINITY)
    .filter((target) => workspace.itemTiers?.[target.itemId] &&
      target.evidenceIds.some((id) => writable.has(id)));
  if (!facts.length) return undefined;
  const freeLines = Math.ceil(freeHeightPx / Math.max(1, compile.bodyLineHeightPx));
  return {
    mode: "increase_usage",
    additionalBodyLinesToMinimum: freeLines,
    requiredInput: "bulletAdditions",
    // A bullet takes about two lines, so this many cannot push the page over.
    maximumAddedBullets: Math.min(facts.length, Math.ceil(freeLines / 2)),
    groundedAdditionTargets: facts,
    targetExpandedBullets: 0,
    lineExpansionTargets: [],
  };
}
