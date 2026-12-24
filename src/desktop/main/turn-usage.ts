import type { AgentMessage } from "@earendil-works/pi-agent-core";

import type { ChatMessage, TurnUsage } from "../shared/types/conversations.js";

/**
 * Adds up what the answers to one message used, those that only call a tool included, and puts
 * it on the last answer of the turn that is shown. A turn ends at the next message that is shown.
 */
export function attachTurnUsage(messages: readonly AgentMessage[], shown: ChatMessage[]): void {
  const byTime = new Map(shown.map((message) => [`${message.role} ${message.createdAt}`, message]));
  let sum: TurnUsage | undefined;
  let last: ChatMessage | undefined;
  const close = (): void => {
    if (sum && last) last.usage = sum;
    sum = last = undefined;
  };
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const visible = typeof message.timestamp === "number"
      ? byTime.get(`${message.role} ${new Date(message.timestamp).toISOString()}`) : undefined;
    if (message.role === "user") {
      if (visible) close();
      continue;
    }
    last = visible ?? last;
    // Restored chats used no model here.
    if (!message.usage || message.model === "restored") continue;
    const { input, output, cacheRead, cacheWrite } = message.usage;
    sum ??= { requests: 0, input: 0, output: 0, cacheRead: 0 };
    // Copies the app made of an answer carry no counts.
    if (input + output + cacheRead + cacheWrite > 0) sum.requests += 1;
    sum.input += input + cacheRead + cacheWrite;
    sum.output += output;
    sum.cacheRead += cacheRead;
  }
  close();
}
