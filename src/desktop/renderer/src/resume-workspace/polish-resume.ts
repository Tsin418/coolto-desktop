import type { ChatMessage, ConversationDetail, ResumeChatReference, ResumeDraftDetail } from "@desktop/types";
import { unansweredMessage } from "../chat/chat-session-helpers";
import { translate } from "../i18n/locale";

const REQUEST = "继续排版：把版面补满一些，修好偏短的最后一行";

interface PolishShell {
  resumeWorkspace: {
    activeDraft: { value: ResumeDraftDetail | undefined };
    /** False when an edit typed before was refused. */
    flushPendingEdits(): Promise<boolean>;
  };
  running: { value: boolean };
  send(text: string, reference: ResumeChatReference): Promise<unknown>;
}

/** Asks the assistant to fill the page and mend short last lines. The user may stop it at any time. */
export async function polishResume(shell: PolishShell): Promise<void> {
  if (shell.running.value || !await shell.resumeWorkspace.flushPendingEdits()) return;
  const draft = shell.resumeWorkspace.activeDraft.value;
  if (!draft) return;
  await shell.send(translate(REQUEST), {
    artifactId: draft.artifactId, targetType: "resume", targetId: draft.artifactId,
    label: "继续排版", source: "local", request: "polish_layout",
  });
}

type ReferenceOf = (message: ChatMessage) => ResumeChatReference | undefined;

/** The last message asked for this and was stopped before an answer. */
export function polishUnanswered(conversation: ConversationDetail | undefined, referenceOf: ReferenceOf): boolean {
  const last = unansweredMessage(conversation);
  if (!last) return false;
  const reference = referenceOf(last);
  // The request is not saved with the message, so after a restart its words are all there is.
  return reference ? reference.request === "polish_layout" : [REQUEST, translate(REQUEST)].includes(last.content);
}

/** Runs that request again: the same message when it is still known, a new one after a restart. */
export async function polishAgain(input: {
  shell: PolishShell;
  conversation: ConversationDetail | undefined;
  referenceOf: ReferenceOf;
  retry(): Promise<void>;
  openDraft(artifactId: string): Promise<void>;
}): Promise<void> {
  const last = unansweredMessage(input.conversation);
  if (!polishUnanswered(input.conversation, input.referenceOf) || input.referenceOf(last!)) return input.retry();
  const artifactId = input.conversation?.lastRun?.artifactId;
  const open = () => input.shell.resumeWorkspace.activeDraft.value?.artifactId;
  if (artifactId && open() !== artifactId) await input.openDraft(artifactId);
  // Without its resume there is nothing to lay out; the assistant can at least say so.
  if (!open()) return input.retry();
  await polishResume(input.shell);
}
