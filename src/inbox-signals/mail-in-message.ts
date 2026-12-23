import { hasMailHeader } from "./mail-segments.js";

/** The first line of a message the tracker writes for a mail the user put into its dialog. */
export const MAIL_UPDATE_REQUESTS = [
  "请根据这封邮件更新投递进度：",
  "Update my application tracker from this email:",
] as const;

/**
 * Whether a message carries a mail: a From line with a subject or date line next to it, or what a
 * mail site shows above an open mail. The words of a mail are somebody else's, so a run that carries
 * one gets only the tools a mail needs.
 */
export function carriesMail(text: string): boolean {
  return MAIL_UPDATE_REQUESTS.some((line) => text.trimStart().startsWith(line)) || hasMailHeader(text);
}
