import type { AssistantMessage } from "@earendil-works/pi-ai";

import { redactDiagnosticText } from "../diagnostics/sanitize.js";
import { isTransientModelError } from "./agent-errors.js";
import { PROVIDER_ERRORS } from "./provider-error-texts.js";
import type { ProviderRefusal } from "./provider-refusal.js";
import { refusalReason, type ProviderErrorReason } from "./provider-refusal-reason.js";

export { PROVIDER_ERRORS };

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
    isProviderError(message, "timeout") ||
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
