import type { JdChatReference, ResumeChatReference } from "@desktop/types";
import { buildInterviewQuestionsInstruction } from "../../../../job-assets/job-action-instruction.js";
import { NOTICE_UPDATE_REQUESTS } from "../../../../inbox-signals/mail-in-message.js";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { jobRequest } from "../chat/job-steps";
import { chatTitles, noticeChatLabel } from "../chat/notice-chat-name";
import { keepApart, labelled, shownFor } from "../chat/request-label";
import { translateSentences } from "../i18n/host-sentences";
import { appLocale } from "../i18n/locale";
import { interviewPrep } from "../today/today-chat-requests";

interface ChatRequestDependencies {
  /** False while an answer is being written; the user was told so. */
  createChat(): Promise<boolean>;
  send(text: string, reference?: JdChatReference, resume?: ResumeChatReference): Promise<unknown>;
  setError(message: string): void;
}

/** What a button on another page asks for, in a chat of its own. Each answers whether that chat opened. */
export function useChatRequests(deps: ChatRequestDependencies) {
  async function ask(text: string, reference?: JdChatReference, resume?: ResumeChatReference): Promise<boolean> {
    if (!await deps.createChat()) return false;
    if (shownFor(text)?.title) keepApart(text, await chatTitles());
    void deps.send(text, reference, resume);
    return true;
  }

  const startInterviewPrep = (title: string, company?: string) =>
    ask(labelled(translateSentences(buildInterviewQuestionsInstruction(title, company)),
      { line: "准备面试：{what}", doing: "面试准备", company, role: title }));

  /** The page names the application only; the request says which interview and job it is. */
  async function askAbout(
    request: () => Promise<{ text: string; job?: JdChatReference; resume?: ResumeChatReference }>,
  ): Promise<boolean> {
    try {
      const { text, job, resume } = await request();
      return await ask(text, job, resume);
    } catch (error: unknown) {
      deps.setError(desktopErrorMessage(error));
      return false;
    }
  }

  /** Reading who a notice is from takes a moment, in which the button can be pressed again. */
  let naming = false;

  return {
    startJdAction: (
      action: "generate" | "match",
      jdId: string,
      title: string,
      company?: string | null,
    ) => ask(jobRequest(action, title, company), { action, jdId, title }),
    startInterviewPrep,
    startInterviewPrepFor: (applicationId: string, interviewId?: string) =>
      askAbout(() => interviewPrep(applicationId, interviewId)),
    /** The first line also tells the host that the rest of the message is a mail. */
    async startMailUpdate(mail: string): Promise<boolean> {
      const text = `${NOTICE_UPDATE_REQUESTS[appLocale.value === "en-US" ? 1 : 0]}\n\n${mail}`;
      if (naming) return false;
      naming = true;
      try {
        const label = await noticeChatLabel(mail);
        return await ask(label ? labelled(text, label) : text);
      } finally {
        naming = false;
      }
    },
  };
}
