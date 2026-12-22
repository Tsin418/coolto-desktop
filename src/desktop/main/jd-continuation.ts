import type { ApprovalEvent } from "../../approvals/types.js";
import { JD_SAVE_ACTION_TYPE } from "../../jd/approval-draft.js";
import { resumeRequestIntent } from "../../jd/resume-request-intent.js";
import type { CooltoAgent } from "../../agent/coolto-agent.js";
import type { ApprovalDecision } from "../../approvals/types.js";
import { wrapInternalPrompt } from "../../agent/internal-prompt.js";
import { projectConversationMessages } from "./conversation-presentation.js";
import { appendControlledAssistantMessage } from "./resume-run-feedback.js";
import type { AgentRuntimeEvents } from "./agent-runtime-events.js";

const RESUME_START_NOTICE =
  "OK，已经确认要生成简历了，我现在开始生成。";

export interface JdContinuationResult {
  getSavedJd: () => {
    jdId: string;
    title: string;
    resumeRequested: boolean;
  } | undefined;
}

export function prepareJdContinuation(
  agent: CooltoAgent,
  requestId: string,
  decision: ApprovalDecision,
): JdContinuationResult | undefined {
  if (decision.type !== "accept") return undefined;
  const pending = agent.getPendingApprovals();
  if (!pending.some((p) => p.id === requestId && p.actionType === JD_SAVE_ACTION_TYPE)) {
    return undefined;
  }
  const resumeRequested = resumeGenerationWasRequested(agent.getMessages());
  let savedJd: {
    jdId: string;
    title: string;
    resumeRequested: boolean;
  } | undefined;
  const unsub = agent.subscribe((event) => {
    if (
      event.type === "approval.completed" &&
      (event as ApprovalEvent & { requestId: string }).requestId === requestId
    ) {
      const details = (event as { details?: unknown }).details as
        | { jdId?: string; title?: string }
        | undefined;
      if (details?.jdId && details.title) {
        savedJd = { jdId: details.jdId, title: details.title, resumeRequested };
      }
    }
  });
  return {
    getSavedJd: () => {
      unsub();
      return savedJd;
    },
  };
}

export function resumeGenerationWasRequested(messages: ReturnType<CooltoAgent["getMessages"]>): boolean {
  const users = projectConversationMessages(messages)
    .filter((message) => message.role === "user")
    .map((message) => message.content);
  for (const text of users.reverse()) {
    const intent = resumeRequestIntent(text);
    if (intent) return intent === "requested";
    if (/JD|岗位/iu.test(text)) return false;
  }
  return false;
}

export function announceResumeGenerationStart(
  agent: CooltoAgent,
  events: AgentRuntimeEvents,
  conversationId: string,
): void {
  const timestamp = Date.now();
  agent.replaceMessages(appendControlledAssistantMessage(
    agent.getMessages(), RESUME_START_NOTICE, timestamp,
  ));
  events.emitAssistantNotice(conversationId, RESUME_START_NOTICE, timestamp);
}

/** `waiting`: the jobs whose cards the host shows after this run. */
export function buildJdContinuationPrompt(
  jd: { jdId: string; title: string }, waiting: string[] = [],
): string {
  return wrapInternalPrompt(
    `JD「${jd.title}」已保存到本机（jdId: ${jd.jdId}）。` +
    `请根据对话历史中用户当前最新、明确的意图继续下一步操作；若用户已修改或取消原始目标，不得继续旧目标。` +
    (waiting.length
      ? `还有 ${waiting.length} 个岗位等用户确认：${waiting.map((title) => `「${title}」`).join("")}。` +
        `你说完后宿主会自动显示下一张卡片，不要为它们再次调用 prepare_jd_import。`
      : "") +
    `如果用户给出的岗位里还有从未准备过的，请接着逐个调用 prepare_jd_import；用户拒绝过的不要再准备。` +
    `如果用户原本要求根据此 JD 生成简历，请使用 jdId 继续执行；` +
    `否则简要确认 JD 已保存到本机即可。`,
  );
}
