import type { JdChatReference } from "@desktop/types";
import { buildInterviewQuestionsInstruction, buildJdActionInstruction } from
  "../../../../job-assets/job-action-instruction.js";
import { MAIL_UPDATE_REQUESTS } from "../../../../inbox-signals/mail-in-message.js";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { translateSentences } from "../i18n/host-sentences";
import { appLocale, translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";

interface ChatRequestDependencies {
  /** False while an answer is being written; the user was told so. */
  createChat(): Promise<boolean>;
  send(text: string, reference?: JdChatReference): Promise<void>;
  setError(message: string): void;
}

/** What a button on another page asks for, in a chat of its own. Each answers whether that chat opened. */
export function useChatRequests(deps: ChatRequestDependencies) {
  async function ask(text: string, reference?: JdChatReference): Promise<boolean> {
    if (!await deps.createChat()) return false;
    void deps.send(text, reference);
    return true;
  }

  const startInterviewPrep = (title: string, company?: string) =>
    ask(translateSentences(buildInterviewQuestionsInstruction(title, company)));

  /** The page names the application only; the request needs to say which job it is. */
  async function askAbout(
    applicationId: string,
    request: (title: string, company: string) => Promise<boolean>,
  ): Promise<boolean> {
    try {
      const application = await desktopApi.applications.get(applicationId);
      return await request(application.jdTitleSnapshot ?? application.roleName, application.companyName);
    } catch (error: unknown) {
      deps.setError(desktopErrorMessage(error));
      return false;
    }
  }

  return {
    startJdAction: (
      action: "generate" | "match",
      jdId: string,
      title: string,
      company?: string | null,
    ) => ask(translateSentences(buildJdActionInstruction(action, title, company)), { action, jdId, title }),
    startInterviewPrep,
    startInterviewPrepFor: (applicationId: string) => askAbout(applicationId, startInterviewPrep),
    startFollowUpFor: (applicationId: string) => askAbout(applicationId, (title, company) =>
      ask(translateFormat("请帮我写一条跟进消息，询问「{company}」的岗位「{title}」的进展。", { company, title }))),
    /** The first line also tells the host that the rest of the message is a mail. */
    startMailUpdate: (mail: string) =>
      ask(`${MAIL_UPDATE_REQUESTS[appLocale.value === "en-US" ? 1 : 0]}\n\n${mail}`),
  };
}
