import { RESUME_GLOBAL_MINIMUM_USAGE_RATIO } from "../../resume/compiler-types.js";
import { belowStandardShortfalls } from "../../resume/workspace/below-standard-delivery.js";
import { usedEvidenceIds } from "../../resume/workspace/evidence-assessment-candidates.js";
import type { ResumeWorkspace } from "../../resume/workspace/types.js";
import { isDeliverable } from "../../resume/workspace/usable-delivery.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";

type Context = Pick<ConversationAgentContext, "activeEdit" | "workspaceStore">;

/** The user asked for a fuller page: only then do the page-fill and last-line steps run. */
export function beginLayoutPolish(context: Context, now = new Date()): boolean {
  const workspace = context.workspaceStore.latest();
  if (!context.activeEdit || !workspace || !isDeliverable(workspace)) return false;
  const { pageFillProgress: _fill, tailRepairProgress: _tails, lineRewriteProgress: _lines, ...draft } = workspace;
  context.workspaceStore.restore({ ...draft, layoutPolish: { requestedAt: now.toISOString() } });
  context.activeEdit.polish = { best: workspace };
  return true;
}

/** What the draft on screen may become: during polish only a usable page better than the last one. */
export function versionToPublish(context: Context): ResumeWorkspace | undefined {
  const latest = context.workspaceStore.latest();
  const polish = context.activeEdit?.polish;
  if (!latest || !polish) return latest;
  const next = withoutPolish(latest);
  if (!isBetterPage(next, polish.best)) return undefined;
  polish.best = next;
  return next;
}

/** However the run ended, the draft is the best usable version, and nothing polishes it further. */
export function endLayoutPolish(context: Context): void {
  if (!context.activeEdit?.polish) return;
  versionToPublish(context);
  context.workspaceStore.restore(context.activeEdit.polish.best);
}

function withoutPolish(workspace: ResumeWorkspace): ResumeWorkspace {
  const { layoutPolish: _polish, ...draft } = workspace;
  return draft;
}

const SAME_HEIGHT = 0.005;

export function isBetterPage(next: ResumeWorkspace, best: ResumeWorkspace): boolean {
  if (next.revision === best.revision || !isDeliverable(next)) return false;
  const [after, before] = [page(next), page(best)];
  if (after.other.some((code) => !before.other.includes(code)) || losesFacts(next, best)) return false;
  return after.empty < before.empty - SAME_HEIGHT ||
    (after.empty <= before.empty + SAME_HEIGHT && after.shortTails < before.shortTails);
}

/** A fuller page is not better when something true about the user is gone from it. */
function losesFacts(next: ResumeWorkspace, best: ResumeWorkspace): boolean {
  const kept = usedEvidenceIds(next);
  return [...usedEvidenceIds(best)].some((id) => !kept.has(id));
}

function page(workspace: ResumeWorkspace) {
  const { usageRatio, violations } = workspace.compileResult;
  return {
    empty: Math.max(0, RESUME_GLOBAL_MINIMUM_USAGE_RATIO - usageRatio),
    shortTails: violations.filter(({ code }) => code === "bullet_tail_too_short").length,
    other: (belowStandardShortfalls(workspace) ?? [])
      .filter((code) => code !== "page_underfilled" && code !== "bullet_tail_too_short"),
  };
}
