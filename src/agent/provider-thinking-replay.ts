import type { AssistantMessage, Message } from "@earendil-works/pi-ai";

import { addressHost, isArkAddress, isDeepSeekAddress, isMiniMaxAddress } from "./provider-address.js";

/**
 * How much of its own earlier reasoning a service wants back: with every past turn, only with
 * the tool calls of the turn being answered, or none. Read on the services' pages, 2026-12-25.
 */
export type ThinkingReplay = "all" | "turn" | "none";

export function thinkingReplay(address: string, modelId: string): ThinkingReplay {
  const host = addressHost(address);
  const kimi = /kimi/iu.test(modelId);
  // DeepSeek refuses a request with tools that lacks any of it. Kimi and MiniMax ask for whole
  // answers back; GLM keeps earlier reasoning by default and pi-ai asks it to (clear_thinking).
  if (isDeepSeekAddress(address) || isMiniMaxAddress(address) ||
    /^(?:api\.moonshot\.(?:cn|ai)|open\.bigmodel\.cn|api\.z\.ai)$/u.test(host)) return "all";
  const tokenHub = /^tokenhub[\w-]*\.tencentmaas\.com$/u.test(host);
  // The hosts of a Kimi model that say it keeps the reasoning of every turn.
  if (kimi && (tokenHub || /^dashscope[\w-]*\.aliyuncs\.com$|\.maas\.aliyuncs\.com$/u.test(host))) return "all";
  if (tokenHub || isArkAddress(address) || /^(?:qianfan\.baidubce\.com|api\.siliconflow\.(?:cn|com))$/u.test(host)) return "turn";
  // Claude wants signed blocks, which pi-ai does not keep; bare text would not be them.
  return host === "openrouter.ai" && !modelId.startsWith("anthropic/") ? "turn" : "none";
}

/** Marks Ark's encrypted reasoning, carried with a tool call; it goes where the reasoning goes. */
export const CARRIED_ENCRYPTED = "coolto-encrypted-content";

/** An answer as it is saved: it remembers which server wrote its reasoning. */
type Answer = AssistantMessage & { thinkingFrom?: string };
interface Target { baseUrl: string; id: string; provider: string; api: string }

export function fromServer(message: AssistantMessage, baseUrl: string): Answer {
  return { ...message, thinkingFrom: server(baseUrl) };
}

/**
 * The history as one server may see it. Reasoning goes back unchanged to the server that
 * wrote it, as far as that server wants it, and never to another one. It is removed here
 * because pi-ai would turn the reasoning of another model into ordinary text.
 */
export function historyForServer(messages: Message[], model: Target): Message[] {
  const scope = thinkingReplay(model.baseUrl, model.id);
  const turn = messages.findLastIndex((message) => message.role === "user");
  return messages.map((message, index) => {
    if (message.role !== "assistant") return message;
    const from = (message as Answer).thinkingFrom;
    // Answers saved before the mark existed: only a service named by pi-ai can be recognised.
    const own = from ? from === server(model.baseUrl)
      : message.provider === model.provider && model.provider !== "openai-compatible";
    const keep = own && (scope === "all" || (scope === "turn" && index > turn));
    const content = message.content.flatMap<AssistantMessage["content"][number]>((part) => {
      if (part.type === "thinking") return keep ? [part] : [];
      if (part.type !== "toolCall" || !part.thoughtSignature) return [part];
      // A signature belongs to its server too, and encrypted reasoning is reasoning.
      const drop = (from && !own) || (!keep && part.thoughtSignature.includes(CARRIED_ENCRYPTED));
      if (!drop) return [part];
      const { thoughtSignature: _signature, ...call } = part;
      return [call];
    });
    // Another model of the same server: pi-ai must still read the reasoning as its own field.
    return { ...message, content,
      ...(keep ? { provider: model.provider, api: model.api, model: model.id } : {}) };
  });
}

function server(baseUrl: string): string {
  return URL.canParse(baseUrl) ? new URL(baseUrl).host : baseUrl;
}
