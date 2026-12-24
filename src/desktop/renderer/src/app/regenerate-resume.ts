import type { ConversationRunTerminal } from "@desktop/types";
import { buildJdActionInstruction } from "../../../../job-assets/job-action-instruction";
import { labelled } from "../chat/request-label";
import { translateSentences } from "../i18n/host-sentences";
import type { AppShell } from "./use-app-shell";

export const GENERAL_RESUME_PROMPT =
  "请基于我的全部经历生成一份不针对任何岗位的高质量一页通用简历。";

export function generalResumeRequest(): string {
  return labelled(translateSentences(GENERAL_RESUME_PROMPT), { line: "写一份通用简历", doing: "写通用简历" });
}

/** Writes the resume of an outdated draft again, in its language: the draft itself is no longer the subject. */
export async function regenerateResume(
  shell: Pick<AppShell, "clearResumeOperationContext" | "send">,
  terminal: ConversationRunTerminal,
): Promise<void> {
  const jd = terminal.regenerate?.jd;
  const language = terminal.regenerate?.language === "en-US" ? "简历用英文写。" : "简历用中文写。";
  await shell.clearResumeOperationContext();
  await (jd
    ? shell.send(labelled(translateSentences(buildJdActionInstruction("generate", jd.title) + language),
      { line: "重写简历：{what}", doing: "写简历", role: jd.title }), undefined, { ...jd, action: "generate" })
    : shell.send(labelled(translateSentences(GENERAL_RESUME_PROMPT + language),
      { line: "重写通用简历", doing: "写通用简历" })));
}
