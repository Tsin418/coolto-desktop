import type { JdChatReference } from "../../../shared/types.js";
import { buildJdActionInstruction } from "../../../../job-assets/job-action-instruction.js";
import { buildMatchReportResumeInstruction } from "../../../../job-assets/match-report-resume-instruction.js";
import { translateSentences } from "../i18n/host-sentences.js";
import { labelled } from "./request-label.js";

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
  send(text: string, resume: undefined, job: JdChatReference): Promise<unknown>;
}

/** The request for one job, with what the chat shows for it. */
export function jobRequest(action: "match" | "generate", title: string, company?: string | null): string {
  return labelled(translateSentences(buildJdActionInstruction(action, title, company)), {
    line: action === "match" ? "匹配经历：{what}" : "写简历：{what}",
    doing: action === "match" ? "匹配经历" : "写简历", company, role: title,
  });
}

export function reportResumeRequest(title: string, company?: string | null): string {
  return labelled(translateSentences(buildMatchReportResumeInstruction(title)),
    { line: "写简历：{what}", doing: "写简历", company, role: title });
}

/** Asks the Agent about one job in the chat that is open, so that what was said before still counts. */
export function askAboutJob(chat: Chat, action: "match" | "generate", { jdId, title, company }: ChatJob): void {
  void chat.send(jobRequest(action, title, company), undefined, { action, jdId, title });
}
