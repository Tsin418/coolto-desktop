import type { JdChatReference } from "@desktop/types";
import { buildJdActionInstruction } from "../../../../job-assets/job-action-instruction";
import { translateSentences } from "../i18n/host-sentences";

export type JobStep = "match" | "generate" | "apply";

/** A saved job as the chat needs it. */
export interface ChatJob {
  jdId: string;
  title: string;
  company?: string | null | undefined;
  /** No description yet: nothing to match against or to write for. */
  lacksText?: boolean | undefined;
}

interface Chat {
  send(text: string, resume: undefined, job: JdChatReference): Promise<void>;
}

/** Asks the Agent about one job in the chat that is open, so that what was said before still counts. */
export function askAboutJob(chat: Chat, action: "match" | "generate", { jdId, title, company }: ChatJob): void {
  void chat.send(translateSentences(buildJdActionInstruction(action, title, company)), undefined, { action, jdId, title });
}
