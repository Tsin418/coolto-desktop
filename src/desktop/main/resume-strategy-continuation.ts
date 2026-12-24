import type { ApprovalDecision } from "../../approvals/types.js";
import type { CooltoAgent } from "../../agent/coolto-agent.js";
import { RESUME_STRATEGY_CHOICE_ACTION } from
  "../../resume/strategy/choice-approval.js";
import { appendControlledAssistantMessage } from "./resume-run-feedback.js";
import type { AgentRuntimeEvents } from "./agent-runtime-events.js";
import type { GeneralResumeSelection } from
  "./resume-strategy-general-selection.js";

export type ResumeStrategyChoice = "use_general_resume" | "stop_application";

export function pendingResumeStrategyChoice(
  agent: CooltoAgent,
  requestId: string,
  decision: ApprovalDecision,
): ResumeStrategyChoice | undefined {
  const matches = agent.getPendingApprovals().some((request) =>
    request.id === requestId &&
    request.actionType === RESUME_STRATEGY_CHOICE_ACTION
  );
  if (!matches) return undefined;
  return decision.type === "accept"
    ? "use_general_resume"
    : decision.type === "reject"
      ? "stop_application"
      : undefined;
}

export const STOP_APPLICATION_NOTICE =
  "好的，我不会继续生成或投递这个岗位。本次会话结束；当前草稿还不能使用，会保留在本机，不会用于投递。";

export const NO_GENERAL_RESUME_NOTICE =
  "你还没有通用简历。可以新建对话，发送“生成一份通用简历”；写好后就能用它投递这个岗位。当前草稿仍保留在本机。";

export async function continueAfterResumeStrategyChoice(input: {
  choice: ResumeStrategyChoice | undefined;
  cancelled: boolean;
  agent: CooltoAgent;
  events: AgentRuntimeEvents;
  conversationId: string;
  /** Undefined when the user has no general resume yet. */
  useGeneralResume(): Promise<GeneralResumeSelection | undefined>;
}): Promise<void> {
  if (input.choice === "use_general_resume" && !input.cancelled) {
    const selected = await input.useGeneralResume();
    const timestamp = Date.now();
    const notice = !selected ? NO_GENERAL_RESUME_NOTICE : selected.generationReady
      ? `已切换到通用简历《${selected.title}》，现在可以用它继续准备这个岗位的投递。`
      : selected.usable
        ? `已切换到通用简历《${selected.title}》。它可以使用，也还可以完善：打开预览能看到还差什么。`
        : `已切换到通用简历《${selected.title}》，但它还不能使用。打开预览能看到还差什么，补好后再用它投递。`;
    input.agent.replaceMessages(appendControlledAssistantMessage(
      input.agent.getMessages(), notice, timestamp,
    ));
    input.events.emitAssistantNotice(input.conversationId, notice, timestamp);
    return;
  }
  if (input.choice !== "stop_application") return;
  const timestamp = Date.now();
  input.agent.replaceMessages(appendControlledAssistantMessage(
    input.agent.getMessages(), STOP_APPLICATION_NOTICE, timestamp,
  ));
  input.events.emitAssistantNotice(
    input.conversationId,
    STOP_APPLICATION_NOTICE,
    timestamp,
  );
}
