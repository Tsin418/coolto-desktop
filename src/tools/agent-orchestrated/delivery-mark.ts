import type { AgentTool, AgentToolResult } from "@earendil-works/pi-agent-core";

import { resumeAgentNextAction } from "../../resume/workspace/agent-next-action.js";
import { isPageFillAttempt, recordPageFillOutcome } from
  "../../resume/workspace/page-fill-progress.js";
import type { ResumeWorkspace } from "../../resume/workspace/types.js";
import { isDeliverable } from "../../resume/workspace/usable-delivery.js";
import type { UserDraftEdit } from "../../resume/workspace/user-directed-edit.js";
import type { ResumeWorkspaceStore } from "../../resume/workspace/workspace-store.js";

/** This step finished the draft: the host ends the run here instead of asking the model again. */
export function finishedTheDraft(result: { details?: unknown }): boolean {
  return Boolean(result.details && typeof result.details === "object" &&
    (result.details as { draftFinished?: unknown }).draftFinished);
}

export function markFinishedDraft<Tool extends AgentTool<any>>(
  tool: Tool,
  store: ResumeWorkspaceStore,
  userEdit?: UserDraftEdit,
): Tool {
  const execute: Tool["execute"] = async (...input) => {
    const before = store.latest();
    const mode = before && resumeAgentNextAction(before).mode;
    const result = await tool.execute(...input);
    let after = store.latest();
    if (before && mode && after && sameState(before, after) && isDeliverable(before) &&
      isPageFillAttempt(before, mode) && !userEdit?.requested()) {
      // A refused write is a round that added nothing, too: two of them end the attempts.
      after = store.replace(recordPageFillOutcome(after, false), after.revision);
    }
    return mode !== "stop" && after && resumeAgentNextAction(after).mode === "stop"
      ? withMark(result) : result;
  };
  return { ...tool, execute };
}

function sameState(before: ResumeWorkspace, after: ResumeWorkspace): boolean {
  return before.candidateId === after.candidateId && before.revision === after.revision &&
    before.pageFillProgress?.consecutiveZeroGrowthRounds ===
      after.pageFillProgress?.consecutiveZeroGrowthRounds;
}

function withMark(result: AgentToolResult<any>): AgentToolResult<any> {
  return { ...result, details: { ...(result.details as object | undefined), draftFinished: true } };
}
