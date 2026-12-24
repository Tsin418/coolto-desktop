import type { ChatMessage, ConversationDetail, ResumeChatReference, ResumeDraftDetail } from "@desktop/types";
import { unansweredMessage } from "../chat/chat-session-helpers";
import { translate } from "../i18n/locale";

interface PolishShell {
  resumeWorkspace: {
    activeDraft: { value: ResumeDraftDetail | undefined };
    /** False when an edit typed before was refused. */
    flushPendingEdits(): Promise<boolean>;
  };
  running: { value: boolean };
  send(text: string, reference: ResumeChatReference): Promise<void>;
}

/** Asks the assistant to fill the page and mend short last lines. The user may stop it at any time. */
export async function polishResume(shell: PolishShell): Promise<void> {
  if (shell.running.value || !await shell.resumeWorkspace.flushPendingEdits()) return;
  const draft = shell.resumeWorkspace.activeDraft.value;
  if (!draft) return;
  await shell.send(translate("继续排版：把版面补满一些，修好偏短的最后一行"), {
    artifactId: draft.artifactId, targetType: "resume", targetId: draft.artifactId,
    label: "继续排版", source: "local", request: "polish_layout",
  });
}

/** The last message asked for this and was stopped before an answer. */
export function polishUnanswered(
  conversation: ConversationDetail | undefined,
  referenceOf: (message: ChatMessage) => ResumeChatReference | undefined,
): boolean {
  const last = unansweredMessage(conversation);
  return Boolean(last && referenceOf(last)?.request === "polish_layout");
}
