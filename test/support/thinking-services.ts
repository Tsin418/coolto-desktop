// Fake services that hold a request to their documented rule about earlier reasoning, and
// answer 400 when it is broken. Written from the services' pages of 2026-12-25, not from them.
import type { ServerResponse } from "node:http";

import type { MockAnswer, RecordedRequest } from "./provider-mock-server.js";

export interface ThinkingRule {
  address: string;
  model: string;
  /** "all": every turn's reasoning must come back. "turn": the running turn's; earlier ones are not wanted. */
  wants: "all" | "turn";
  field?: "reasoning_content" | "reasoning";
  /** Ark: the reasoning also arrives encrypted, and that has to come back untouched. */
  encrypted?: boolean;
}

export const THINKING_SERVICES = {
  deepseek: { address: "https://api.deepseek.com", model: "deepseek-v4-flash", wants: "all" },
  moonshot: { address: "https://api.moonshot.cn/v1", model: "kimi-k3", wants: "all" },
  minimax: { address: "https://api.minimax.cn/v1", model: "MiniMax-M4", wants: "all" },
  zhipu: { address: "https://open.bigmodel.cn/api/paas/v4", model: "glm-5.3-flash", wants: "all" },
  qianfan: { address: "https://qianfan.baidubce.com/v2", model: "deepseek-v3.2", wants: "turn" },
  tokenhub: { address: "https://tokenhub.tencentmaas.com/v1", model: "hy4", wants: "turn" },
  siliconflow: { address: "https://api.siliconflow.cn/v1", model: "deepseek-ai/DeepSeek-V3.2", wants: "turn" },
  ark: { address: "https://ark.cn-beijing.volces.com/api/v3", model: "doubao-seed-2-2-turbo-261215", wants: "turn", encrypted: true },
  openrouter: { address: "https://openrouter.ai/api/v1", model: "vendor/thinking-model", wants: "turn", field: "reasoning" },
} satisfies Record<string, ThinkingRule>;
export type ThinkingServiceName = keyof typeof THINKING_SERVICES;

export interface Reply { calls?: Array<{ name: string; args: object }>; text?: string }
type Message = Record<string, unknown> & { role: string; content?: unknown; tool_calls?: Array<{ id: string }> };
interface Issued { reasoning: string; encrypted?: string }

let made = 0;

export function thinkingService(name: ThinkingServiceName) {
  const rule: ThinkingRule = THINKING_SERVICES[name];
  const field = rule.field ?? "reasoning_content";
  const issued = new Map<string, Issued>();
  const refusals: string[] = [];
  const mine = `[${name} 思考`;

  const keyOf = (message: Message): string => message.tool_calls?.[0]?.id ?? String(message.content ?? "");

  const broken = ({ body }: RecordedRequest): string | undefined => {
    const messages = body.messages as Message[];
    // Another service's reasoning must not arrive in any field, nor as ordinary text.
    const foreign = /\[(\w+) 思考/gu;
    for (const [, from] of JSON.stringify(body).matchAll(foreign)) {
      if (from !== name) return `reasoning of ${from} was sent to ${name}`;
    }
    const turn = messages.findLastIndex((message) => message.role === "user");
    for (const [index, message] of messages.entries()) {
      if (message.role !== "assistant") continue;
      const own = issued.get(keyOf(message));
      const sent = message[field];
      if (!own) {
        // A service that wants everything back wants the field on a tool call it did not make, too.
        if (rule.wants === "all" && message.tool_calls && sent === undefined) return `thinking is enabled but ${field} is missing at index ${index}`;
        if (sent) return `unknown ${field} at index ${index}`;
      } else if (rule.wants === "all" || index > turn) {
        if (sent === undefined) return `thinking is enabled but ${field} is missing at index ${index}`;
        if (sent !== own.reasoning) return `${field} does not match what was sent at index ${index}`;
        if (message.encrypted_content !== own.encrypted) return "Invalid signature";
      } else if (sent || message.encrypted_content) {
        return `${field} of an earlier turn was sent at index ${index}`;
      }
    }
    return undefined;
  };

  const answer = (next: Reply | ((seen: string) => Reply)): MockAnswer => (request, response) => {
    const refused = broken(request);
    if (refused) {
      refusals.push(refused);
      response.writeHead(400, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { type: "invalid_request_error", message: refused } }));
      return;
    }
    const reply = typeof next === "function" ? next(JSON.stringify(request.body.messages)) : next;
    send(response, reply);
  };

  const send = (response: ServerResponse, reply: Reply): void => {
    made += 1;
    const reasoning = `${mine} ${made}] 先核对材料。\n再动笔。`;
    const encrypted = rule.encrypted ? `djF+${name}${made}==` : undefined;
    const calls = (reply.calls ?? []).map((call, index) => ({ index, id: `call_${name}_${made}_${index}`,
      type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } }));
    const text = calls.length > 0 ? undefined : `${reply.text} #${made}`;
    issued.set(calls[0]?.id ?? text!, { reasoning, ...(encrypted ? { encrypted } : {}) });
    const half = Math.ceil(reasoning.length / 2);
    const deltas: object[] = [
      { role: "assistant", [field]: reasoning.slice(0, half) }, { [field]: reasoning.slice(half) },
      // Ark: the whole ciphertext once, after the reasoning and before the answer.
      ...(encrypted ? [{ content: "", reasoning_content: "", encrypted_content: encrypted }] : []),
      ...(calls.length > 0 ? [{ tool_calls: calls }] : [{ content: text }]),
    ];
    const chunk = (delta: object, finish: string | null) => `data: ${JSON.stringify({ id: "1", object: "chat.completion.chunk",
      created: 1, model: rule.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.end(`${deltas.map((delta) => chunk(delta, null)).join("")}${chunk({}, calls.length > 0 ? "tool_calls" : "stop")}data: [DONE]\n\n`);
  };

  return { rule, field, answer, refusals };
}
