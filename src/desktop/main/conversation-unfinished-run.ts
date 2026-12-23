import type { AgentTaskV1 } from "../../agent-task/task-types.js";
import type { ConversationDetail } from "../shared/types.js";

export const UNFINISHED_RUN_TEXTS = {
  interrupted: "上次的回答没有完成，Coolto 可能在途中关闭了。可以继续完成，或重新开始。",
  approvalLost: "Coolto 重新启动后，等你确认的那张卡片已经失效，没有执行任何操作。选择“继续完成”，Agent 会重新准备一份给你确认。",
  approvalCutOff: "你接受那张卡片之后 Coolto 就关闭了，这一步可能已经完成。请先看看内容是否已经保存，再决定要不要继续。",
} as const;

/** Such a task is on a timer again (revive-lost-approvals.ts) and shows its card itself; a chat message could not. */
export function taskShowsCardAgain(
  tasks: readonly Pick<AgentTaskV1, "conversationId" | "status" | "waiting">[], conversationId: string,
): boolean {
  return tasks.some((task) => task.conversationId === conversationId &&
    task.status === "waiting" && task.waiting?.reason === "timer");
}

/**
 * What a relaunch cuts off leaves no outcome on disk: an answer that never ended, or a card
 * that waited for the user (approvals live in memory only). The conversation says so when it
 * is opened, with the same choices as any other unfinished run.
 */
export function withUnfinishedRun(
  detail: ConversationDetail,
  state: { busy: boolean; awaitingApproval: boolean; cardReturns?: boolean },
): ConversationDetail {
  if (state.busy) return detail;
  const { lastRun } = detail;
  // The app may have closed right after an accepted card was carried out.
  const decided = detail.approvalResults?.some(({ createdAt }) => lastRun && createdAt > lastRun.updatedAt);
  const approvalLost = lastRun?.status === "completed" && lastRun.awaitingApproval &&
    !state.awaitingApproval && !state.cardReturns && !decided;
  const interrupted = !lastRun && detail.messages.at(-1)?.role === "user";
  // Accepted, but how it ended was not written down: the step may be done.
  const cutOff = approvalLost && (detail.acceptedCardAt ?? "") > lastRun.updatedAt;
  if (!approvalLost && !interrupted) return detail;
  return { ...detail, lastRun: {
    status: "failed",
    message: UNFINISHED_RUN_TEXTS[interrupted ? "interrupted" : cutOff ? "approvalCutOff" : "approvalLost"],
    artifactId: lastRun?.artifactId ?? null,
    canContinue: true,
    ...(cutOff ? { acceptedCard: true as const } : {}),
    updatedAt: detail.updatedAt,
  } };
}
