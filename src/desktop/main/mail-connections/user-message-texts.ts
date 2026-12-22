import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { isWrappedInternalPrompt } from "../../../agent/internal-prompt.js";

/** What the user wrote or pasted in a conversation, oldest first; the host's own prompts are left out. */
export function userMessageTexts(messages: readonly AgentMessage[]): string[] {
  return messages.flatMap((message) => {
    if (message.role !== "user") return [];
    const text = typeof message.content === "string" ? message.content : message.content
      .flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
    return isWrappedInternalPrompt(text) ? [] : [text];
  });
}
