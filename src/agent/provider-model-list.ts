import type { AssistantMessage } from "@earendil-works/pi-ai";

import type { AiProviderConfig } from "../ai-provider-config.js";
import { isAnthropicAddress, isLoopbackAddress, worksWithoutKey } from "./provider-address.js";
import { isProviderError, providerErrorMessage, PROVIDER_ERRORS, type ProviderRequestOutcome } from
  "./provider-error-message.js";
import type { ProviderErrorReason } from "./provider-refusal-reason.js";
import { refusalFrom } from "./provider-refusal.js";
import { observedFetch } from "./provider-request.js";

export type ProviderModelList =
  | { status: "ok"; baseUrl: string; models: string[] }
  /** The key or the address does not work: the chat would fail for the same reason. */
  | { status: "refused"; message: string }
  /** No list, which says nothing about the chat: the user can still name a model. */
  | { status: "unavailable"; message: string };

const TIMEOUT_MS = 15_000;
const MAX_BYTES = 12_000_000;
const MAX_MODELS = 2_000;
const FATAL: readonly ProviderErrorReason[] = ["keyRequired", "keyRejected", "quota", "unreachable", "localUnreachable",
  "insecure"];
/** Models that do something else than answer in a chat. */
const NOT_FOR_CHAT = new RegExp([
  "embed", "rerank", "\\btts\\b", "-tts", "tts-", "\\basr\\b", "whisper", "transcri", "speech", "audio", "voice", "realtime",
  "-live\\b", "image", "imagen", "video", "\\bveo\\b", "\\bsora\\b", "wan\\d", "seedance", "seedream", "cogview", "cogvideo",
  "\\bflux\\b", "stable-diffusion", "dall-e", "kolors", "\\bocr\\b", "-ocr", "moderation", "guard\\b", "\\bbge\\b", "bge-", "\\bgte\\b",
  "gte-", "-mt\\b", "-mt-", "translat", "music", "\\bs2s\\b", "aqa$",
].join("|"), "iu");

type Entry = { id?: unknown; supported_parameters?: unknown };

/** Asks the service which models this key may use. Sends the key only to the address it is given with. */
export async function listProviderModels(config: AiProviderConfig, timeoutMs = TIMEOUT_MS): Promise<ProviderModelList> {
  const apiKey = config.apiKey.trim();
  const baseUrl = config.baseUrl.trim().replace(/\/+$/u, "");
  if (!apiKey && !worksWithoutKey(baseUrl)) return { status: "refused", message: PROVIDER_ERRORS.keyRequired };
  // No service hands out such a key, and a request with it fails as if the service were not there.
  if (/[^\x21-\x7e]/u.test(apiKey)) return { status: "refused", message: PROVIDER_ERRORS.keyRejected };
  const answer = await ask(baseUrl, apiKey, timeoutMs);
  // Half of the addresses people type miss the version. It is the same server, so the key may go there.
  if (answer.status !== "ok" && new URL(baseUrl).pathname === "/" && !FATAL.some((reason) => isProviderError(answer.message, reason))) {
    const versioned = await ask(`${baseUrl}/v1`, apiKey, timeoutMs);
    if (versioned.status === "ok") return versioned;
  }
  return answer;
}

async function ask(baseUrl: string, apiKey: string, timeoutMs: number): Promise<ProviderModelList> {
  const outcome: ProviderRequestOutcome = { sent: false };
  const anthropic = isAnthropicAddress(baseUrl);
  const provider = { apiKey, local: isLoopbackAddress(baseUrl) };
  const describe = () => providerErrorMessage({ role: "assistant", content: [], errorMessage: "" } as unknown as AssistantMessage,
    outcome, provider);
  try {
    const response = await observedFetch(undefined, outcome)(`${baseUrl}/models${anthropic ? "?limit=1000" : ""}`, {
      headers: {
        accept: "application/json",
        ...(!apiKey ? {} : anthropic ? { "x-api-key": apiKey, "anthropic-version": "2023-06-01" }
          : { authorization: `Bearer ${apiKey}` }),
      },
      // A followed redirect could carry the key to another server.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await limitedText(response);
    if (response.ok) {
      const models = modelIds(text);
      if (models) return { status: "ok", baseUrl, models };
    }
    outcome.refusal = refusalFrom(text);
    // A page, or a redirect to one: there is no list at this address.
    if (response.status < 400) outcome.status = 404;
  } catch {
    // However the connection broke off, there was no answer: that is not a service without a list.
    const why = outcome.failure ? describe() : "";
    return { status: "refused", message: isProviderError(why, "insecure") ? why
      : provider.local ? PROVIDER_ERRORS.localUnreachable : PROVIDER_ERRORS.unreachable };
  }
  const message = describe() || PROVIDER_ERRORS.serverError;
  return { status: FATAL.some((reason) => isProviderError(message, reason)) ? "refused" : "unavailable", message };
}

function modelIds(text: string): string[] | undefined {
  let parsed: { object?: unknown; data?: unknown; models?: unknown } | unknown[];
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    return undefined;
  }
  const list = Array.isArray(parsed) ? parsed : parsed?.data ?? parsed?.models
    // Ollama without a single model answers with `"data": null`.
    ?? (parsed?.object === "list" ? [] : undefined);
  if (!Array.isArray(list)) return undefined;
  const ids = (list as Entry[]).filter((entry) => typeof entry?.id === "string" && usable(entry))
    // Gemini lists "models/gemini-…" and takes the plain name in a request, as its docs write it.
    .map((entry) => String(entry.id).replace(/^models\//u, "").trim());
  return [...new Set(ids)].filter((id) => id && id.length <= 200).slice(0, MAX_MODELS);
}

/** OpenRouter says which models take tools; without them Coolto cannot work. */
function usable(entry: Entry): boolean {
  if (Array.isArray(entry.supported_parameters) && !entry.supported_parameters.includes("tools")) return false;
  return !NOT_FOR_CHAT.test(String(entry.id));
}

/** Stops reading a body that is too large to be a list; what cannot be read as a list is no list. */
async function limitedText(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return Buffer.concat(parts).toString("utf8");
    size += value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel().catch(() => undefined); return ""; }
    parts.push(value);
  }
}
