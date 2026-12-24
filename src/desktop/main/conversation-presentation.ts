import type { AgentMessage } from "@earendil-works/pi-agent-core";

import {
  isWrappedInternalPrompt,
  isWrappedResumeGenerationFollowUp,
  withoutHostBlocks,
} from "../../agent/internal-prompt.js";
import { presentAssistantText } from "../../agent/user-visible-text.js";
import type { ChatMessage, MessageAttachment } from "../shared/types.js";
import type { ShownUserMessage } from "./agent-prompt-message.js";
import { isConversationMessage } from "./conversation-history.js";
import { attachTurnUsage } from "./turn-usage.js";
import type { StoredMessageAttachment } from "./conversation-record.js";
import { DERIVED_TITLE_LENGTH, derivedTitle, RENAMED_TITLE_LENGTH, singleLineTitle, truncateTitle, UNTITLED_CONVERSATION } from
  "./conversation-title.js";
import {
  INITIAL_MATERIAL_MARKER,
  SCENARIO_PROBE_MARKER,
} from "../../resume/workspace/material-question.js";

export function projectConversationMessages(
  messages: AgentMessage[],
  messageAttachments?: StoredMessageAttachment[],
  assistantTimings?: Record<string, string>,
): ChatMessage[] {
  // The Agent transcript is recovery state, not a UI transcript. The App only
  // projects user-originated input and assistant output; host continuations,
  // system/tool traffic, and embedded reference metadata remain internal.
  const attachmentsByTimestamp = new Map<number, MessageAttachment[]>();
  for (const stored of messageAttachments ?? []) {
    const group = attachmentsByTimestamp.get(stored.messageTimestamp) ?? [];
    group.push({
      fileId: stored.fileId,
      filename: stored.filename,
      type: stored.type,
      sizeBytes: stored.sizeBytes,
      status: stored.status,
    });
    attachmentsByTimestamp.set(stored.messageTimestamp, group);
  }
  const visible: ChatMessage[] = [];
  const usedIds = new Map<string, number>();
  messages.filter(isConversationMessage).forEach((message, index, spoken) => {
    if (
      message.role === "assistant" &&
      isWrappedResumeGenerationFollowUp(extractText(spoken[index + 1]?.content))
    ) return;
    const raw = extractText(message.content);
    if (isHiddenInternalPrompt(raw)) return;
    if (message.role === "assistant" && isInternalResumeNarration(raw)) return;
    const shownAs = message.role === "user" ? (message as ShownUserMessage).shownAs : undefined;
    const content = shownAs ?? presentConversationContent(raw, message.role);
    if (!content.trim()) return;
    const timestamp =
      typeof message.timestamp === "number"
        ? new Date(message.timestamp).toISOString()
        : new Date().toISOString();
    const attachments =
      message.role === "user"
        ? attachmentsByTimestamp.get(message.timestamp)
        : undefined;
    const completedAt =
      message.role === "assistant"
        ? assistantTimings?.[String(message.timestamp)]
        : undefined;
    visible.push({
      id: stableMessageId(`${message.role}-${message.timestamp ?? index}`, usedIds),
      role: message.role,
      content,
      // Editing or asking again needs the request itself, not its short line.
      ...(shownAs ? { original: presentConversationContent(raw, "user") } : {}),
      createdAt: timestamp,
      ...(completedAt ? { completedAt } : {}),
      ...(message.role === "assistant" && message.stopReason === "length" ? { cutOff: true as const } : {}),
      ...(message.role === "assistant" && message.stopReason === "error" ? { unfinished: true as const } : {}),
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
    });
  });
  attachTurnUsage(messages, visible);
  return visible;
}

/** Independent of the transcript position, so cards keep their message on compaction. */
function stableMessageId(base: string, used: Map<string, number>): string {
  const repeats = used.get(base) ?? 0;
  used.set(base, repeats + 1);
  return repeats === 0 ? base : `${base}.${repeats}`;
}

function isHiddenInternalPrompt(value: string): boolean {
  if (isWrappedInternalPrompt(value)) return true;
  const normalized = value.trim();
  return (
    /^JD「[\s\S]+」已保存到本地同步队列（jdId: [^)]+）。请根据对话历史中用户的原始意图继续下一步操作。/u.test(
      normalized,
    ) ||
    (/^浏览器写权限已授予（意图：/u.test(normalized) &&
      normalized.includes("browser_start_review"))
  );
}

function isInternalResumeNarration(value: string): boolean {
  const text = value.trim();
  if (!/^(?:I (?:need|should|must|will)\b|Let me\b|My previous submission)/iu.test(text)) {
    return false;
  }
  const markers = [
    "currentText", "tailRewrites", "availableEvidence", "sourceQuotes",
    "nextAction", "candidateId", "expectedRevision", "lengthBudget",
  ].filter((marker) => text.includes(marker)).length;
  return markers >= 2 && /\b(?:CJK|CEU|bulletIds?|revisedText)\b/iu.test(text);
}

export function presentConversationContent(
  value: string,
  role: "user" | "assistant",
): string {
  const stripped = withoutHostBlocks(value);
  if (role !== "user") return presentAssistantText(authoritativeAssistantContent(stripped));
  return stripped.replace(
    /^请针对 JD「([^」]+)」（jdId:\s*[^）]+）(生成针对性简历。|匹配经历库并给出匹配结果。)$/u,
    (_match, title: string, action: string) =>
      `请为岗位「${title}」${action === "生成针对性简历。"
        ? action
        : "匹配经历库，并给出匹配结果。"}`,
  );
}

function authoritativeAssistantContent(value: string): string {
  const positions = [INITIAL_MATERIAL_MARKER, SCENARIO_PROBE_MARKER]
    .map((marker) => value.indexOf(marker))
    .filter((position) => position >= 0);
  return positions.length ? value.slice(Math.min(...positions)) : value;
}

/** The title taken from the first thing the user said, or "" when there is none. */
export function firstMessageTitle(messages: AgentMessage[]): string {
  const firstUser = projectConversationMessages(messages).find(
    (message) => message.role === "user",
  );
  return derivedTitle(singleLineTitle(firstUser?.content ?? ""));
}

/**
 * The name the chat gets from the app's newest request or saved job, or undefined: a chat keeps the
 * name it has unless that is still only the start of the first message (the user did not rename it).
 */
export function nameFor(storedTitle: string, messages: AgentMessage[], name: string | undefined): string | undefined {
  if (!name) return undefined;
  return storedTitle === UNTITLED_CONVERSATION || storedTitle === firstMessageTitle(messages)
    ? truncateTitle(singleLineTitle(name), RENAMED_TITLE_LENGTH) : undefined;
}

export function requestedName(messages: AgentMessage[]): string | undefined {
  return (messages.filter((message) => message.role === "user").at(-1) as ShownUserMessage | undefined)?.chatName;
}

/**
 * Titles derived by earlier versions may hold an internal id, leaked reference
 * markup or half an emoji. Those are derived again; a title the user chose is not.
 */
export function presentConversationTitle(
  storedTitle: string,
  messages: AgentMessage[],
): string {
  if (!storedTitle.includes("jdId:") && !isRawDerivedTitle(storedTitle, messages)) {
    return storedTitle;
  }
  return firstMessageTitle(messages) || storedTitle;
}

function isRawDerivedTitle(storedTitle: string, messages: AgentMessage[]): boolean {
  if (storedTitle.length !== DERIVED_TITLE_LENGTH) return false;
  const first = messages.filter((message) => message.role === "user")
    .map((message) => extractText(message.content))
    .find((text) => !isHiddenInternalPrompt(text) && text.trim());
  return singleLineTitle(first ?? "").slice(0, DERIVED_TITLE_LENGTH) === storedTitle;
}

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (
        part &&
        typeof part === "object" &&
        "type" in part &&
        part.type === "text" &&
        "text" in part &&
        typeof part.text === "string"
      ) {
        return part.text;
      }
      return "";
    })
    .filter(Boolean)
    .join("\n");
}
