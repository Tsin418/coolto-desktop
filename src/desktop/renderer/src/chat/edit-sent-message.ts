import type { ChatMessage, MessageAttachment, ResumeChatReference } from "@desktop/types";

import { publishResumeReference } from "../resume-workspace/resume-reference-channel";
import { publishComposerDraft } from "./composer-draft-channel";
import { wholeRequest } from "./request-label";

/** Puts a sent message back into the message box. The conversation keeps it; sending adds a new one. */
export async function editSentMessage(message: ChatMessage, from: {
  restoreFile(file: MessageAttachment): Promise<void>;
  reference?: ResumeChatReference | undefined;
}): Promise<void> {
  publishComposerDraft(wholeRequest(message), { append: true });
  if (from.reference) publishResumeReference(from.reference);
  const [file] = message.attachments ?? [];
  if (file) await from.restoreFile(file);
}
