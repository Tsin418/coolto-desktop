import { isContextOverflow, type AssistantMessage } from "@earendil-works/pi-ai";

import { redactDiagnosticText } from "../diagnostics/sanitize.js";
import { isTransientModelError } from "./agent-errors.js";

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
  serverError: "模型服务暂时出错，请稍后再试。",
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
}

const UNSUPPORTED = "not support|unsupported|not enabled";
const PARAMETER_UNSUPPORTED = new RegExp(UNSUPPORTED, "iu");
const TOOLS_UNSUPPORTED = new RegExp(
  `(?:tool|function)[^.]{0,60}(?:${UNSUPPORTED})|(?:${UNSUPPORTED})[^.]{0,60}(?:tool|function)`, "iu");
const MODEL_MISSING =
  /model[^.]{0,120}not (?:exist|found|available)|(?:unknown|invalid|no such) model|model_not_found|模型不存在/iu;
const OUTPUT_LIMIT = /max_(?:completion_|output_|new_)?tokens/iu;
const QUOTA = /insufficient_quota|insufficient[_ ]?(?:balance|credit|funds)|exceeded your current quota|billing|arrear|欠费|余额/iu;
const MAX_DETAIL = 300;

export function providerErrorMessage(
  message: AssistantMessage,
  outcome: ProviderRequestOutcome,
  provider: { apiKey: string; local: boolean },
): string {
  const raw = message.errorMessage ?? "";
  if (!outcome.sent) {
    return /invalid url/iu.test(raw) ? PROVIDER_ERRORS.addressInvalid : redact(raw, provider.apiKey);
  }
  const reason = reasonFor(message, raw, outcome, provider);
  if (!reason) return redact(raw, provider.apiKey);
  const detail = SELF_EXPLANATORY.has(reason) ? "" : redact(serviceText(raw), provider.apiKey);
  return detail ? `${PROVIDER_ERRORS[reason]}\n${detail}` : PROVIDER_ERRORS[reason];
}

type Reason = keyof typeof PROVIDER_ERRORS;
/** Quoting the service adds nothing here, and a rejected key is often quoted back. */
const SELF_EXPLANATORY = new Set<Reason>(
  ["keyRequired", "keyRejected", "quota", "addressNotFound", "localUnreachable", "unreachable", "insecure"]);

function reasonFor(
  message: AssistantMessage,
  raw: string,
  { status = 0, contentType, failure }: ProviderRequestOutcome,
  provider: { apiKey: string; local: boolean },
): Reason | undefined {
  if (failure) return unreachableReason(failure, provider.local);
  if (status === 401) return provider.apiKey ? "keyRejected" : "keyRequired";
  if (status === 402 || ((status === 429 || status === 403 || status === 400) && QUOTA.test(raw))) return "quota";
  if (status === 403) return "forbidden";
  if (status === 429) return "rateLimited";
  if (status === 404) return MODEL_MISSING.test(raw) ? "modelNotFound" : "addressNotFound";
  if (status === 405) return "addressNotFound";
  // A web page instead of a reply: the address is the service's site, not its API.
  if (status < 400) return contentType?.includes("html") ? "addressNotFound" : undefined;
  // Leaves gateway timeouts to the agent's own retry, which recognises the original text.
  if (status >= 500) return isTransientModelError(raw) ? undefined : "serverError";
  if (serviceText(raw) && isContextOverflow(message)) return "contextTooLong";
  if (TOOLS_UNSUPPORTED.test(raw)) return "toolsUnsupported";
  if (MODEL_MISSING.test(raw)) return "modelNotFound";
  return OUTPUT_LIMIT.test(raw) && !PARAMETER_UNSUPPORTED.test(raw) ? "outputLimit" : "badRequest";
}

/** Failures a retry cannot fix. The rest keep pi-ai's text and the agent retries once. */
function unreachableReason(failure: string, local: boolean): Reason | undefined {
  if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_/u.test(failure)) return "insecure";
  if (!/^(?:ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|EADDRNOTAVAIL)$/u.test(failure)) return undefined;
  return local ? "localUnreachable" : "unreachable";
}

/** The sentence inside the usual `400: {"message": …}` wrapping, or the text itself. */
function serviceText(raw: string): string {
  const quoted = /"message"\s*:\s*("(?:[^"\\]|\\.)*")/u.exec(raw)?.[1];
  const text = quoted ? JSON.parse(quoted) as string : raw.replace(/^\d{3}:?\s*/u, "");
  if (/^(?:status code )?\(no body\)$|^\s*</iu.test(text)) return "";
  return text.length > MAX_DETAIL ? `${text.slice(0, MAX_DETAIL)}…` : text;
}

/** Services quote a rejected key back, whole or with its middle hidden. */
function redact(text: string, apiKey: string): string {
  const withoutKey = apiKey.length >= 4 ? text.split(apiKey).join("[redacted]") : text;
  return redactDiagnosticText(withoutKey).replace(/\bsk-[^\s"',;)]+/gu, "[redacted]");
}
