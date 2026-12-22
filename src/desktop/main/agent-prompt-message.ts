import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { UserMessage } from "@earendil-works/pi-ai";

import type { AgentPromptInput, MessageAttachment } from "../shared/types.js";
import { promptWithJdReference, promptWithResumeReference } from "./agent-prompt-reference.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { buildAttachmentNotice } from "./conversation-attachments.js";

/**
 * The transcript message for one send. Its timestamp is fixed here, before the
 * run starts, because attachments and the saved copy are matched by it.
 */
export function createPromptMessage(
  prompt: AgentPromptInput,
  attachments: MessageAttachment[],
  timestamp = Date.now(),
): UserMessage {
  if (prompt.resumeReference && prompt.jdReference) {
    throw new Error("一次消息不能同时引用 JD 和 Resume");
  }
  const text = prompt.jdReference
    ? promptWithJdReference(prompt.text, prompt.jdReference)
    : prompt.resumeReference
      ? promptWithResumeReference(prompt.text, prompt.resumeReference)
      : prompt.text;
  const notice = attachments.length > 0 ? buildAttachmentNotice(attachments) : "";
  return textMessage(text + notice, timestamp);
}

export function textMessage(text: string, timestamp: number): UserMessage {
  return { role: "user", content: [{ type: "text", text: text.trim() }], timestamp };
}

export function messageText(message: UserMessage): string {
  return typeof message.content === "string" ? message.content : message.content
    .flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
}

/** The agent transcript plus the sent message while no model call has consumed it yet. */
export function transcriptWithSentMessage(context: ConversationAgentContext): AgentMessage[] {
  const messages = context.agent.getMessages();
  const sent = context.sentMessage;
  if (!sent || !messageText(sent) || messages.some((message) =>
    message.role === "user" && message.timestamp === sent.timestamp)) return messages;
  return [...messages, sent];
}

/** Keeps a message whose run was stopped or failed before the model saw it. */
export function keepSentMessage(context: ConversationAgentContext): void {
  if (context.sentMessage && !context.agent.isRunning) {
    context.agent.replaceMessages(transcriptWithSentMessage(context));
  }
}
