import type { JdChatReference, ResumeChatReference } from "@desktop/types";
import { toMessageAttachment } from "../attachments/attachment-formatters";
import type { useConversationAttachment } from "../attachments/use-conversation-attachment";
import type { createAnswerEnd } from "../chat/answer-end";
import type { useChatSession } from "../chat/use-chat-session";

/** Sends what the user wrote together with the file beside it, and takes that file off afterwards. */
export function useChatSending(input: {
  session: Pick<ReturnType<typeof useChatSession>, "current" | "runError" | "send" | "retry" | "resumeTask">;
  attachment: Pick<ReturnType<typeof useConversationAttachment>, "attachment" | "chosen" | "takeOff">;
  answerEnd: ReturnType<typeof createAnswerEnd>;
  beforeSending(): void;
  restoreContext(): Promise<unknown>;
}) {
  const { session, attachment, answerEnd } = input;

  /** False: nothing was sent, because the chat was busy or another one was opened meanwhile. */
  async function send(
    text: string,
    resumeReference?: ResumeChatReference,
    jdReference?: JdChatReference,
    fromBrowser = false,
  ): Promise<boolean> {
    input.beforeSending();
    return whenSaved((file) => {
      // A file the user has just added is for their own next message.
      const sent = fromBrowser ? undefined : file;
      return { sent, run: session.send(text, resumeReference, jdReference, sent ? [toMessageAttachment(sent)] : undefined) };
    });
  }

  async function retry(): Promise<void> {
    await whenSaved((file) => ({ sent: file, run: session.retry() }));
  }

  /**
   * The buttons of an ended run ask this first. A chat that is still saving its answer would
   * call the click handled and do nothing. True: nothing else is to be sent.
   */
  async function resumeTask(): Promise<boolean> {
    const chat = session.current.value?.id;
    await answerEnd.saved();
    return session.current.value?.id !== chat || session.resumeTask();
  }

  type File = typeof attachment.attachment.value;
  async function whenSaved(start: (file: File) => { sent: File; run: Promise<boolean> }): Promise<boolean> {
    const chat = session.current.value?.id;
    await answerEnd.saved();
    await attachment.chosen();
    if (!chat || session.current.value?.id !== chat) return false;
    const { sent, run } = start(attachment.attachment.value);
    const whole = run.then(async (done) => {
      if (done) await afterRun(chat, sent?.id);
      return done;
    });
    answerEnd.follow(chat, whole);
    return whole;
  }

  async function afterRun(chat: string, fileId: string | undefined): Promise<void> {
    await input.restoreContext();
    // A message that failed can be sent again, and needs its file for that.
    if (fileId && !session.runError.value) await attachment.takeOff(chat, fileId);
  }

  return { send, retry, resumeTask };
}
