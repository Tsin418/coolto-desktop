import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { isWrappedInternalPrompt } from "../../agent/internal-prompt.js";
import type { MessageAttachment } from "../shared/types.js";
import type { StoredMessageAttachment } from "./conversation-record.js";

/**
 * 把「本次发送时会话的附件快照」绑定到对应的用户消息。
 * 绑定锚点是用户消息的 timestamp（attachTimestamp，在运行开始前随消息一起保存）；
 * 未提供锚点或锚点消息不存在时回退到最后一条用户消息，宿主内部续写提示词不算。
 * 同一条消息上同一文件只绑定一次；不同消息之间不去重——发送完成后输入框附件即被
 * 清除，用户重新挂载同一文件属于一次新发送，应重新绑定（跨消息去重会让重复发送
 * 悄悄丢卡片）。已有绑定保持不变。只存元数据快照，文件本体留在原路径。
 */
export function mergeMessageAttachments(
  existing: StoredMessageAttachment[],
  pending: MessageAttachment[],
  messages: AgentMessage[],
  attachTimestamp?: number,
): StoredMessageAttachment[] {
  if (pending.length === 0) return existing;
  const sent = messages.filter((message) =>
    message.role === "user" && !isInternalPrompt(message.content));
  const anchor = sent.find((message) => message.timestamp === attachTimestamp) ?? sent.at(-1);
  if (!anchor) return existing;
  const merged = [...existing];
  for (const attachment of pending) {
    if (merged.some((stored) => stored.messageTimestamp === anchor.timestamp &&
      stored.fileId === attachment.fileId)) continue;
    merged.push({ messageTimestamp: anchor.timestamp, ...attachment });
  }
  return merged;
}

function isInternalPrompt(content: Extract<AgentMessage, { role: "user" }>["content"]): boolean {
  return isWrappedInternalPrompt(typeof content === "string" ? content : content
    .flatMap((part) => part.type === "text" ? [part.text] : []).join("\n"));
}
