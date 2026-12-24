import {
  RESUME_GLOBAL_MINIMUM_USAGE_RATIO,
  RESUME_LAYOUT_TOLERANCE_PX,
} from "../compiler-types.js";
import { usableBelowStandard } from "./below-standard-delivery.js";
import { assessmentCandidates } from "./evidence-assessment-candidates.js";
import { resumeGenerationReadiness } from "./generation-readiness.js";
import { groundedAdditionTargets, type GroundedAdditionTarget } from
  "./grounded-addition-targets.js";
import { observedWorkspaceItemLines } from "./item-line-budget.js";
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
  if (pageFillStalled(workspace)) return undefined;
  const facts = unwrittenFacts(workspace);
  if (!facts.length) return undefined;
  const linesToMinimum = Math.ceil(freeLines(workspace, RESUME_GLOBAL_MINIMUM_USAGE_RATIO));
  if (linesToMinimum > 0) return additions(workspace, facts, linesToMinimum, Math.ceil(linesToMinimum / 2));
  // The page is full enough, but the most relevant experience came out shorter than planned.
  const thin = thinMainItems(workspace);
  const linesLeft = Math.floor(freeLines(workspace, 1));
  return additions(workspace, facts.filter(({ itemId }) => thin.has(itemId)),
    linesLeft, Math.floor(linesLeft / 2));
}

/** A bullet takes about two lines, so `maximum` of them do not push the page over. */
function additions(
  workspace: ResumeWorkspace,
  facts: readonly GroundedAdditionTarget[],
  lines: number,
  maximum: number,
): ResumeUsageNextAction | undefined {
  const maximumAddedBullets = Math.min(facts.length, maximum);
  if (maximumAddedBullets <= 0) return undefined;
  // While room is short, only facts that come first are offered. After a refused round all are.
  const last = tierRank(workspace, facts[maximumAddedBullets - 1]!);
  return {
    mode: "increase_usage",
    additionalBodyLinesToMinimum: lines,
    requiredInput: "bulletAdditions",
    maximumAddedBullets,
    groundedAdditionTargets: workspace.pageFillProgress
      ? [...facts] : facts.filter((fact) => tierRank(workspace, fact) <= last),
    targetExpandedBullets: 0,
    lineExpansionTargets: [],
  };
}

/** Facts of the experiences that matter most for the job come first. */
function unwrittenFacts(workspace: ResumeWorkspace): GroundedAdditionTarget[] {
  const writable = new Set(
    assessmentCandidates(workspace).map((candidate) => candidate.evidenceId),
  );
  return groundedAdditionTargets(workspace, Number.POSITIVE_INFINITY)
    .filter((target) => workspace.itemTiers?.[target.itemId] &&
      target.evidenceIds.some((id) => writable.has(id)))
    .sort((left, right) => tierRank(workspace, left) - tierRank(workspace, right));
}

const TIERS = ["main", "secondary", "utility"] as const;

function tierRank(workspace: ResumeWorkspace, { itemId }: { itemId: string }): number {
  return TIERS.indexOf(workspace.itemTiers?.[itemId] ?? "utility");
}

function thinMainItems(workspace: ResumeWorkspace): ReadonlySet<string> {
  const lines = observedWorkspaceItemLines(workspace);
  return new Set(Object.entries(workspace.itemLineBudgets ?? {}).flatMap(([itemId, budget]) =>
    budget.tier === "main" && (lines[itemId] ?? 0) < budget.minimumLines ? [itemId] : []));
}

function freeLines(workspace: ResumeWorkspace, usageRatio: number): number {
  const { availableHeightPx, usedHeightPx, bodyLineHeightPx } = workspace.compileResult;
  return (availableHeightPx * usageRatio - usedHeightPx - RESUME_LAYOUT_TOLERANCE_PX) /
    Math.max(1, bodyLineHeightPx);
}
