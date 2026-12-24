import type { AgentMessage } from "@earendil-works/pi-agent-core";
import type { UserMessage } from "@earendil-works/pi-ai";

import type { AgentPromptInput, MessageAttachment } from "../shared/types.js";
import { promptWithJdReference, promptWithResumeReference } from "./agent-prompt-reference.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import { buildAttachmentNotice, type AttachmentKinds } from "./attachment-notice.js";

/**
 * The transcript message for one send. Its timestamp is fixed here, before the
 * run starts, because attachments and the saved copy are matched by it.
 */
export function createPromptMessage(
  prompt: AgentPromptInput,
  attachments: MessageAttachment[],
  timestamp = Date.now(),
  hostNotice = "",
  kinds?: AttachmentKinds,
): UserMessage {
  // A resume that is only read may come with its job; one being edited stands alone.
  if (prompt.resumeReference && prompt.jdReference && !readOnly(prompt.resumeReference)) {
    throw new Error("一条消息不能同时引用岗位和简历");
  }
  const withResume = prompt.resumeReference
    ? promptWithResumeReference(prompt.text, prompt.resumeReference) : prompt.text;
  const text = prompt.jdReference ? promptWithJdReference(withResume, prompt.jdReference) : withResume;
  const notice = attachments.length > 0 ? buildAttachmentNotice(attachments, kinds) : "";
  return { ...textMessage(text + notice + hostNotice, timestamp), ...shownFields(prompt.shown) };
}

function readOnly(reference: NonNullable<AgentPromptInput["resumeReference"]>): boolean {
  return reference.source === "cloud" && reference.operationMode !== "create_local_copy";
}

/** Kept beside the content in the transcript; model providers read only the content. */
export type ShownUserMessage = UserMessage & { shownAs?: string; chatName?: string };

function shownFields(shown: AgentPromptInput["shown"]): Pick<ShownUserMessage, "shownAs" | "chatName"> {
  return { ...(shown?.text ? { shownAs: shown.text } : {}), ...(shown?.title ? { chatName: shown.title } : {}) };
}

export function textMessage(text: string, timestamp: number): UserMessage {
  return { role: "user", content: [{ type: "text", text: text.trim() }], timestamp };
}

export function messageText(message: UserMessage): string {
  return typeof message.content === "string" ? message.content : message.content
    .flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
}

/**
 * Takes the last message back out of the transcript when its run failed, so that asking
 * again sends the same message instead of a second one. Undefined when it never got there.
 */
export function takeFailedMessage(context: ConversationAgentContext, text: string): UserMessage | undefined {
  const transcript = context.agent.getMessages();
  const answer = transcript.at(-1);
  // Below it may stand what the model had written when it failed.
  const messages = answer?.role === "assistant" && answer.stopReason === "error" ? transcript.slice(0, -1) : transcript;
  const last = messages.at(-1);
  // Asked again from the chat, only the short line it shows may be left of the request.
  if (last?.role !== "user" || ((last as ShownUserMessage).shownAs !== text.trim() && !messageText(last).includes(text.trim()))) {
    return undefined;
  }
  context.agent.replaceMessages(messages.slice(0, -1));
  return last;
}

/** The agent transcript plus the sent message while no model call has consumed it yet. */
export function transcriptWithSentMessage(context: ConversationAgentContext): AgentMessage[] {
  const messages = context.agent.getMessages();
  const sent = context.sentMessage;
  if (!sent || !messageText(sent) || messages.some((message) =>
    message.role === "user" && message.timestamp === sent.timestamp)) return messages;
  return [...messages, sent];
}

/** The same plus the text of an answer that is still being written, kept like a stopped one. */
export function transcriptSoFar(context: ConversationAgentContext): AgentMessage[] {
  const messages = transcriptWithSentMessage(context);
  const reply = context.agent.replySoFar;
  if (reply?.role !== "assistant") return messages;
  const content = reply.content.filter((part) => part.type === "text" && part.text.trim());
  return content.length ? [...messages, { ...structuredClone(reply), content, stopReason: "aborted" }] : messages;
}

/** Keeps a message whose run was stopped or failed before the model saw it. */
export function keepSentMessage(context: ConversationAgentContext): void {
  if (context.sentMessage && !context.agent.isRunning) {
    context.agent.replaceMessages(transcriptWithSentMessage(context));
  }
}
