import { isContextOverflow, type AssistantMessage } from "@earendil-works/pi-ai";

import { isTransientModelError } from "./agent-errors.js";
import type { PROVIDER_ERRORS, ProviderRequestOutcome } from "./provider-error-message.js";

export type ProviderErrorReason = keyof typeof PROVIDER_ERRORS;

/** Up to 120 characters of one sentence; a dot inside a name such as `llama3.2` does not end it. */
const NEAR = String.raw`(?:[^.\n]|\.(?=\S)){0,120}?`;
const UNSUPPORTED = "not support|unsupported|not enabled";
const PARAMETER_UNSUPPORTED = new RegExp(UNSUPPORTED, "iu");
const TOOLS_UNSUPPORTED = new RegExp([
  `(?:tool|function)[^.]{0,60}(?:${UNSUPPORTED})`, `(?:${UNSUPPORTED})[^.]{0,60}(?:tool|function)`,
  "endpoints found that support tool", "requires --enable-auto-tool-choice",
].join("|"), "iu");
const MODEL_MISSING = new RegExp([
  `models?\\b${NEAR}(?:not (?:exist|found|available)|no longer available)`, "(?:unknown|invalid|no such) model",
  "model_not_found", "ModelNotFound", "not a valid model", "no models? (?:is |are )?loaded", "no endpoints found",
  "no allowed providers", "模型不存在", "无可用渠道",
].join("|"), "iu");
const OUTPUT_LIMIT = /max_(?:completion_|output_|new_)?tokens/iu;
const QUOTA = new RegExp([
  "insufficient_quota", "insufficient[_ ]?(?:balance|credit|funds|quota)", "exceeded your current quota",
  "(?:balance|quota|credits?|funds)(?: is| are)? (?:insufficient|not enough|exhausted)", "exceeded_current_quota",
  "billing", "arrear", "overdue", "欠费", "余额", "(?:额度|余量)(?:不足|已?用尽|已?用完|已?耗尽)",
  // Claude, Aliyun's and Volcengine's free allowances, OpenRouter's limit on a key.
  "balance is too low", "reached your specified (?:API )?usage limits", "free ?tier(?:only|[^.]{0,60}exhausted)",
  "free allocated quota", "free trial quota", "key limit exceeded",
].join("|"), "iu");
/** Limits per minute, which several services also call a quota. */
const RATE = /RateQuota|AllocationQuota(?!\.FreeTierOnly)|(?<!free )allocated quota|(?:try again|retry) (?:in|after) [\d.]+ ?(?:ms|s|m)|per[- ]minute|\b[RT]PM\b/iu;
const KEY_REFUSED = /api[_ ]?key (?:is )?(?:not valid|invalid|expired|not found)|(?:invalid|incorrect)[_ ]api[_ ]?key|pass a valid api key|API_KEY_INVALID|login fail/iu;
const REGION = /location is not supported|unsupported_country|(?:country|region)[^.]{0,40}not (?:supported|available)/iu;
const BLOCKED = new RegExp([
  "content[_ ]?filter", "content[_ ](?:policy|management)", "(?<!(?:internal_error|timeout|throttling)\\.)data_?inspection", "inappropriate content", "high risk",
  "requires moderation", "flagged for", "unsafe_request", "SensitiveContentDetected", "finish_reason: (?:recitation|other_safety)", "不安全或敏感", "敏感内容",
  "(?:input|output)[^.]{0,20}(?<!case[- ])sensitive",
].join("|"), "iu");
const TOO_LONG = /(?:prompt|input|messages?|context|提示词|上下文)[^.\n]{0,40}(?:too long|超长|过长|超出|超过)|exceeds?[^.\n]{0,40}context (?:window|length|size)|max_model_seq_len|context_length_exceeded/iu;
/** Servers that turn the model's text into calls say so when it did not have the right form. */
const CALL_FAILED = /tool_use_failed|failed to call a function/iu;
/** A service that talks about its models was reached at the right address. */
const ABOUT_A_MODEL = /\bmodels?\b|\bdeployment\b|模型/iu;
const NO_SUCH_PATH = /unexpected endpoint|invalid url|no route|unknown (?:url|path|request url)/iu;

/** Waiting does not help, only money or another key does. */
export function isSpentQuota(said: string): boolean {
  return QUOTA.test(said) && !RATE.test(said);
}

/** Why a request failed, as something the user can act on. Undefined keeps the original text. */
export function refusalReason(
  message: AssistantMessage,
  outcome: ProviderRequestOutcome,
  provider: { apiKey: string; local: boolean },
): ProviderErrorReason | undefined {
  if (outcome.failure) return unreachableReason(outcome.failure, provider.local);
  if (outcome.wroteCall) return "toolCallAsText";
  const { refusal } = outcome;
  const raw = refusal?.raw || (message.errorMessage ?? "");
  const answered = (outcome.status ?? 0) < 400;
  if (answered && !refusal) {
    // A web page instead of a reply: the address is the service's site, not its API.
    if (outcome.contentType?.includes("html")) return "addressNotFound";
    if (!raw.includes("finish_reason:")) return undefined;
  }
  const status = answered ? refusal?.status ?? 0 : outcome.status!;
  if (status === 401) return provider.apiKey ? "keyRejected" : "keyRequired";
  if (status === 402) return "quota";
  if (BLOCKED.test(raw)) return "contentBlocked";
  if (status < 404 || status === 429) {
    if (KEY_REFUSED.test(raw)) return provider.apiKey ? "keyRejected" : "keyRequired";
    if (isSpentQuota(raw)) return "quota";
    if (REGION.test(raw)) return "forbidden";
  }
  if (status === 429) return "rateLimited";
  if (status === 403) return "forbidden";
  if (status === 408) return "timeout";
  if (isTooLong(message, raw) || status === 413) return "contextTooLong";
  if (CALL_FAILED.test(raw)) return "toolCallAsText";
  if (TOOLS_UNSUPPORTED.test(raw)) return "toolsUnsupported";
  if (/data policy|guardrail/iu.test(raw)) return "forbidden";
  if (status < 500 && MODEL_MISSING.test(raw)) return "modelNotFound";
  if (status === 404 && ABOUT_A_MODEL.test(refusal?.message ?? "")) return "modelNotFound";
  if (status === 404 || status === 405 || NO_SUCH_PATH.test(raw)) return "addressNotFound";
  if (answered) return "interrupted";
  // Leaves gateway timeouts to the agent's own retry, which recognises the original text.
  if (status >= 500) return isTransientModelError(`${message.errorMessage ?? ""}\n${raw}`) ? undefined : "serverError";
  return OUTPUT_LIMIT.test(raw) && !PARAMETER_UNSUPPORTED.test(raw) ? "outputLimit" : "badRequest";
}

function isTooLong(message: AssistantMessage, raw: string): boolean {
  return TOO_LONG.test(raw) || (raw !== "" && !/^\d{3}\b.*\(no body\)$/iu.test(raw) &&
    isContextOverflow({ ...message, stopReason: "error", errorMessage: raw }));
}

/** Failures a retry cannot fix. The rest keep pi-ai's text and the agent retries once. */
function unreachableReason(failure: string, local: boolean): ProviderErrorReason | undefined {
  if (/CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_/u.test(failure)) return "insecure";
  if (!/^(?:ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|EADDRNOTAVAIL)$/u.test(failure)) return undefined;
  return local ? "localUnreachable" : "unreachable";
}
