import type { ShouldStopAfterTurnContext } from "@earendil-works/pi-agent-core";

import { resumeAgentNextAction } from "../../resume/workspace/agent-next-action.js";
import { closedForMessage } from "../../resume/workspace/fact-neutral-stall.js";
import type { ResumeWorkspaceStore } from "../../resume/workspace/workspace-store.js";
import { finishedTheDraft } from "../../tools/agent-orchestrated/delivery-mark.js";
import { hasNoMoreResumeMaterialIntent } from "./no-material-intent.js";
import { asksForMore, asksSomethingElse } from "./own-request.js";
import {
  awaitingMaterialApproval,
  crossedResumeMaterialBoundary,
} from "./resume-material-boundary.js";

const USER_BOUNDARY_MODES = new Set([
  "stop_insufficient_material",
  "await_augmented_confirmation",
]);

/** Stops Pi before it polls follow-up queues once the assistant reaches a user boundary. */
export function createResumeInteractionStop(
  store: ResumeWorkspaceStore,
  currentUserMessageText: () => string | undefined = () => undefined,
  currentUserMessageTimestamp: () => number | undefined = () => undefined,
): (context: ShouldStopAfterTurnContext) => boolean {
  return (context) => {
    const workspace = store.latest();
    if (!workspace) return false;
    // Only the user can resolve the card; a follow-up prompt would push the model past it.
    if (awaitingMaterialApproval(context.toolResults)) return true;
    // Usable and written: the host itself says so, another model call would change nothing.
    if (context.toolResults.some(finishedTheDraft)) {
      const text = currentUserMessageText();
      return !asksForMore(text) && !asksSomethingElse(text);
    }
    const action = resumeAgentNextAction(workspace);
    if (action.mode === "stop_insufficient_material" &&
      !closedForMessage(workspace, currentUserMessageTimestamp()) &&
      hasNoMoreResumeMaterialIntent(currentUserMessageText())) {
      return false;
    }
    if (action.mode === "request_more_material") {
      return crossedResumeMaterialBoundary(context.toolResults) &&
        !rereadToUseAnAnswer(context, workspace.materialRequest?.requestedAt, currentUserMessageTimestamp());
    }
    if (context.toolResults.length) return false;
    return USER_BOUNDARY_MODES.has(action.mode);
  };
}

/** The user has already answered this question; the model only looked the draft up again. */
function rereadToUseAnAnswer(
  context: ShouldStopAfterTurnContext,
  requestedAt: string | undefined,
  userTimestamp: number | undefined,
): boolean {
  return Boolean(requestedAt && userTimestamp && Date.parse(requestedAt) <= userTimestamp) &&
    context.toolResults.every((result) => result.toolName === "get_resume_workspace");
}
