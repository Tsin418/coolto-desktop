import type { CooltoAgent } from "../../agent/coolto-agent.js";
import type { TurnSignals } from "../../agent/tool-group-intent.js";
import type { ApprovalDecision } from "../../approvals/types.js";
import { JD_SAVE_ACTION_TYPE } from "../../jd/approval-draft.js";
import type { AgentPromptInput } from "../shared/types.js";
import { resumeGenerationWasRequested } from "./jd-continuation.js";
import { userMessageTexts } from "./mail-connections/user-message-texts.js";

/** What came with a message besides its words. */
export function promptSignals(input: AgentPromptInput, attachments: number): TurnSignals {
  const { jdReference, resumeReference } = input;
  return {
    attachments: attachments > 0,
    ...(jdReference ? { jobAction: jdReference.action } : {}),
    editableResume: resumeReference !== undefined &&
      (resumeReference.source !== "cloud" || resumeReference.operationMode === "create_local_copy"),
  };
}

/** After a card the Agent goes on with the request that led to it, or with the answer typed into it. */
export function continuationScope(
  agent: Pick<CooltoAgent, "getMessages">,
  decision: ApprovalDecision,
  actionType: string | undefined,
): [text: string | undefined, signals: TurnSignals] {
  if (decision.type === "custom") return [decision.text, {}];
  const messages = agent.getMessages();
  return [userMessageTexts(messages).at(-1), {
    ...(actionType === JD_SAVE_ACTION_TYPE && resumeGenerationWasRequested(messages)
      ? { jobAction: "generate" as const } : {}),
  }];
}
