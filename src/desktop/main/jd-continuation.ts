import type { ApprovalEvent } from "../../approvals/types.js";
import { JD_SAVE_ACTION_TYPE } from "../../jd/approval-draft.js";
import type { SavedJobs } from "../../jd/jd-save-executor.js";
import { resumeRequestIntent } from "../../jd/resume-request-intent.js";
import type { CooltoAgent } from "../../agent/coolto-agent.js";
import type { ApprovalDecision } from "../../approvals/types.js";
import { wrapInternalPrompt } from "../../agent/internal-prompt.js";
import { projectConversationMessages } from "./conversation-presentation.js";
import { appendControlledAssistantMessage } from "./resume-run-feedback.js";
import type { AgentRuntimeEvents } from "./agent-runtime-events.js";

const RESUME_START_NOTICE =
  "OK，已经确认要生成简历了，我现在开始生成。";

export interface SavedJob {
  jdId: string;
  title: string;
  /** Set when the card had several jobs. */
  proposalId?: string;
}

export interface JdContinuationResult {
  resumeRequested: boolean;
  /** What the accepted card saved; empty when nothing was. */
  getSavedJobs: () => SavedJob[];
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
  let saved: SavedJob[] = [];
  const unsub = agent.subscribe((event) => {
    if (
      event.type === "approval.completed" &&
      (event as ApprovalEvent & { requestId: string }).requestId === requestId
    ) {
      const details = (event as { details?: unknown }).details as
        | { jdId?: string; title?: string } & Partial<SavedJobs>
        | undefined;
      if (details?.jobs) saved = details.jobs;
      else if (details?.jdId && details.title) saved = [{ jdId: details.jdId, title: details.title }];
    }
  });
  return {
    resumeRequested,
    getSavedJobs: () => {
      unsub();
      return saved;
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

/** `open`: jobs that could not be saved; the host shows their card again after this run. */
export function buildJdContinuationPrompt(saved: readonly SavedJob[], open: readonly string[] = []): string {
  return wrapInternalPrompt(
    `已保存到本机的岗位：${saved.map(({ jdId, title }) => `「${title}」（jdId: ${jdId}）`).join("、")}。` +
    `请根据对话历史中用户当前最新、明确的意图继续下一步操作；若用户已修改或取消原始目标，不得继续旧目标。` +
    (open.length
      ? `没有保存成功：${open.map((title) => `「${title}」`).join("")}。请如实告诉用户；` +
        `你说完后宿主会再次显示它们的卡片，不要为它们再次调用 prepare_jd_import。`
      : "") +
    `如果用户给出的岗位里还有从未准备过的，请接着调用 prepare_jd_import；用户拒绝或没有勾选的不要再准备。` +
    `如果用户原本要求据此匹配或生成简历，请使用 jdId 继续执行，有几个岗位而用户没有说是哪个时先问清楚；` +
    `否则简要确认岗位已保存到本机即可。`,
  );
}
