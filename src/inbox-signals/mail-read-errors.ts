import type { ConnectedInboxProvider } from "./inbox-signal-types.js";
import { MailHttpError } from "./mail-http.js";

const RATE_LIMIT = /rateLimitExceeded|quotaExceeded|RESOURCE_EXHAUSTED/iu;
const API_DISABLED = /SERVICE_DISABLED|accessNotConfigured|has not been used in project|it is disabled/iu;

/**
 * What a failed check means for the Agent: a passing problem waits for the next check, and only
 * what the user can solve is put to the user. Reasons that already say so stay as they are.
 */
export function explainMailReadError(
  provider: ConnectedInboxProvider, cause: unknown, nextPollAt: string,
): Error {
  const name = provider === "gmail" ? "Gmail" : "Outlook";
  const later = `这通常会自行恢复，不需要用户处理；请用 task_wait(reason=timer, wakeAfter=${nextPollAt}) 等下一次检查`;
  if (isNetworkError(cause)) return new Error(`暂时连不上 ${name}（网络或代理）。${later}`);
  if (!(cause instanceof MailHttpError)) return cause instanceof Error ? cause : new Error(`无法读取 ${name}`);
  const { status, message } = cause;
  if (status === 429 || status >= 500 || RATE_LIMIT.test(message)) {
    return new Error(`${name} 暂时繁忙（HTTP ${status}）。${later}`);
  }
  if (status === 403 && provider === "gmail" && API_DISABLED.test(message)) {
    return new Error("Gmail API 没有启用。请让用户在创建客户端 ID 的 Google Cloud 项目里启用 Gmail API，几分钟后再检查");
  }
  if (status === 401 || status === 403) {
    return new Error(`${name} 拒绝了读取（HTTP ${status}）。请让用户在设置里断开并重新连接；公司或学校账号可能需要管理员允许`);
  }
  return cause;
}

function isNetworkError(cause: unknown): boolean {
  return cause instanceof TypeError && /fetch failed/iu.test(cause.message) ||
    cause instanceof DOMException && cause.name === "TimeoutError";
}
