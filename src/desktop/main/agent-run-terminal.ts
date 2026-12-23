import type {
  ConversationRunTerminal,
  ConversationRunStatus,
} from "../shared/types.js";
import { PROVIDER_ERRORS } from "../../agent/provider-error-message.js";
import type { ResumeWorkspaceStatus } from
  "../../resume/workspace/types.js";

export function createRunTerminal(input: {
  cancelled: boolean;
  workspaceStatus?: ResumeWorkspaceStatus;
  artifactId?: string;
  error?: unknown;
  now?: string;
}): ConversationRunTerminal {
  const status = runStatus(input);
  return {
    status,
    message: terminalMessage(status, input.error, input.artifactId !== undefined),
    artifactId: input.artifactId ?? null,
    canContinue: status !== "completed",
    updatedAt: input.now ?? new Date().toISOString(),
  };
}

function runStatus(input: {
  cancelled: boolean;
  workspaceStatus?: ResumeWorkspaceStatus;
  error?: unknown;
}): ConversationRunStatus {
  if (input.cancelled) return "cancelled";
  if (input.error !== undefined) return "failed";
  return input.workspaceStatus === "needs_user_decision"
    ? "needs_user_decision"
    : "completed";
}

function terminalMessage(
  status: ConversationRunStatus,
  error: unknown,
  draftKept: boolean,
): string | null {
  if (status === "completed") return null;
  const ending = draftKept ? "；最近一次有效草稿已保留。" : "。";
  if (status === "cancelled") {
    return `本次运行已停止${ending}`;
  }
  if (status === "needs_user_decision") {
    return "任务正在等待你补充信息，请查看对话中的最后一个问题。";
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  // Which setting to fix. Only the fixed sentence: what the service said may quote the request.
  const [reason = ""] = message.split("\n");
  if ((Object.values(PROVIDER_ERRORS) as string[]).includes(reason)) return reason;
  if (/insufficient[_ -]?credits|余额不足|(?<!\d)402(?!\d)/iu.test(message)) {
    return "模型服务账户余额不足，本次任务未完成。充值后可以继续。";
  }
  // Whole word only: "returned" in provider errors is not a turn limit.
  if (/停滞|重复|轮次|调用上限|operation limit|\bturns?\b/iu.test(message)) {
    return `任务因连续无有效进展而停止${ending}`;
  }
  if (/网络|network|timeout|temporar|连接/iu.test(message)) {
    return "任务因网络或服务暂时不可用而中断，可以稍后继续。";
  }
  return "任务未完成，可以重试。";
}
