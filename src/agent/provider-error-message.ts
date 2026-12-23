import type { AssistantMessage } from "@earendil-works/pi-ai";

import { redactDiagnosticText } from "../diagnostics/sanitize.js";
import { isTransientModelError, MODEL_BROKE_OFF_ERROR } from "./agent-errors.js";
import type { ProviderRefusal } from "./provider-refusal.js";
import { refusalReason, type ProviderErrorReason } from "./provider-refusal-reason.js";

/**
 * What the user reads when the model service refuses a request: which setting to fix.
 * Each text is fixed, so the renderer can translate it; what the service itself said
 * follows on its own line. No text may match the renderer's Credit rules ("402", 余额不足).
 */
export const PROVIDER_ERRORS = {
  notConfigured: "尚未配置 AI 模型接口，请在「设置 → AI 接口」填写接口地址、模型名和 API Key。",
  keyRequired: "这个模型服务需要 API Key，请在「设置 → AI 接口」填写。",
  keyRejected: "模型服务不接受这个 API Key。请在「设置 → AI 接口」检查 Key 是否填写正确、是否属于这个接口地址。",
  forbidden: "模型服务拒绝了访问。请检查 API Key 是否有权使用这个模型，以及服务商是否支持你所在的地区。",
  quota: "模型服务的账户额度已用完或已欠费。请到服务商处充值，或在「设置 → AI 接口」换一个 API Key。",
  rateLimited: "模型服务提示请求过于频繁，请稍后再试。如果一直出现，请到服务商处查看账户的用量限制。",
  modelNotFound: "模型服务找不到这个模型。请在「设置 → AI 接口」核对模型名；本机模型服务需要先下载该模型。",
  addressNotFound: "这个接口地址没有提供模型服务。请在「设置 → AI 接口」核对接口地址，多数服务的地址以 /v1 结尾。",
  addressInvalid: "接口地址无效，请填写以 http:// 或 https:// 开头的完整地址",
  toolsUnsupported: "这个模型不支持工具调用，无法在 Coolto 中使用。请在「设置 → AI 接口」换一个支持工具调用的模型。",
  contextTooLong: "这次对话超过了模型能处理的长度。请新建对话、减少材料，或换用上下文更长的模型；如果服务能处理更长的内容，请在「设置 → AI 接口」填写它的上下文长度。",
  outputLimit: "模型服务不接受当前的回复长度上限。请用环境变量 LLM_MAX_TOKENS 设置一个更小的值，然后重启应用。",
  badRequest: "模型服务不接受这次请求。请在「设置 → AI 接口」核对接口地址和模型名是否匹配。",
  toolCallAsText: "模型把要执行的操作写成了文字，没有真正执行。可以再试一次；如果一直这样，请在「设置 → AI 接口」换一个支持工具调用的模型，或在本机模型服务里打开工具调用。",
  contentBlocked: "模型服务的内容审核拦下了这次请求或回答。请换一种说法、去掉可能敏感的内容后再试，或换一个模型。",
  serverError: "模型服务暂时出错，请稍后再试。",
  interrupted: MODEL_BROKE_OFF_ERROR,
  localUnreachable: "连接不上本机模型服务。请先启动它，并在「设置 → AI 接口」核对接口地址和端口。",
  unreachable: "连接不上模型服务。请在「设置 → AI 接口」核对接口地址，并检查网络或代理。",
  insecure: "无法与模型服务建立安全连接。请核对接口地址开头是 http 还是 https，并检查代理或证书。",
} as const;

/** What happened to one request, as seen where it was sent. */
export interface ProviderRequestOutcome {
  sent: boolean;
  status?: number;
  contentType?: string;
  /** Node's error code when no answer arrived, e.g. ECONNREFUSED. */
  failure?: string;
  /** What the service said, in a refused request or inside an answer that had begun. */
  refusal?: ProviderRefusal;
  /** The model wrote a tool call into its text. */
  wroteCall?: boolean;
}

const MAX_DETAIL = 300;
/** Quoting the service adds nothing here, and a rejected key is often quoted back. */
const SELF_EXPLANATORY = new Set<ProviderErrorReason>(["keyRequired", "keyRejected", "quota", "addressNotFound",
  "localUnreachable", "unreachable", "insecure", "toolCallAsText"]);

export function providerErrorMessage(
  message: AssistantMessage,
  outcome: ProviderRequestOutcome,
  provider: { apiKey: string; local: boolean },
): string {
  const raw = message.errorMessage ?? "";
  if (!outcome.sent) {
    return /invalid url/iu.test(raw) ? PROVIDER_ERRORS.addressInvalid : redact(raw, provider.apiKey);
  }
  const reason = refusalReason(message, outcome, provider);
  if (!reason) return redact(raw, provider.apiKey);
  const detail = SELF_EXPLANATORY.has(reason) ? "" : redact(detailOf(outcome.refusal?.message ?? ""), provider.apiKey);
  return detail ? `${PROVIDER_ERRORS[reason]}\n${detail}` : PROVIDER_ERRORS[reason];
}

/** Begins with the sentence of `reason`; what the service said may follow on its own line. */
export function isProviderError(text: string | undefined, reason: ProviderErrorReason): boolean {
  return text?.split("\n")[0] === PROVIDER_ERRORS[reason];
}

/** Another try often ends well: the answer broke off, or the model missed the form of a tool call. */
export function isWorthAnotherTry(message: string | undefined): boolean {
  return isTransientModelError(message) || isProviderError(message, "interrupted") ||
    isProviderError(message, "toolCallAsText");
}

/** One readable line of what the service said, without a status it repeats in front. */
function detailOf(said: string): string {
  const text = said.replace(/^\s*<?\d{3}>?[:\s]\s*/u, "").trim();
  return text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL)}…` : text;
}

/** Services quote a rejected key back, whole or with its middle hidden. */
function redact(text: string, apiKey: string): string {
  const withoutKey = apiKey.length >= 4 ? text.split(apiKey).join("[redacted]") : text;
  return redactDiagnosticText(withoutKey).replace(/\bsk-[^\s"',;)]+/gu, "[redacted]");
}
