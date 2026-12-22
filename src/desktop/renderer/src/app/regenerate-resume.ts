import type { ConversationRunTerminal } from "@desktop/types";
import { buildJdActionInstruction } from "../../../../job-assets/job-action-instruction";
import { translateSentences } from "../i18n/host-sentences";
import type { AppShell } from "./use-app-shell";

export const GENERAL_RESUME_PROMPT =
  "请基于我的全部经历生成一份不关联任何 JD 的高质量一页通用简历。";

/** Writes the resume of an outdated draft again, in its language: the draft itself is no longer the subject. */
export async function regenerateResume(
  shell: Pick<AppShell, "clearResumeOperationContext" | "send">,
  terminal: ConversationRunTerminal,
): Promise<void> {
  const jd = terminal.regenerate?.jd;
  const language = terminal.regenerate?.language === "en-US" ? "简历用英文写。" : "简历用中文写。";
  await shell.clearResumeOperationContext();
  await (jd
    ? shell.send(translateSentences(buildJdActionInstruction("generate", jd.title) + language), undefined,
      { ...jd, action: "generate" })
    : shell.send(translateSentences(GENERAL_RESUME_PROMPT + language)));
}
