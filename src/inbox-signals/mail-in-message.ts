import { hasMailHeader } from "./mail-segments.js";

/**
 * The first line of a message the app writes for what the user put into the notice dialog, in both
 * languages. The older pair stays: saved chats still carry it.
 */
export const NOTICE_UPDATE_REQUESTS = [
  "请根据这条通知更新投递进度：",
  "Update my application tracker from this message:",
] as const;
const OLDER_REQUESTS = ["请根据这封邮件更新投递进度：", "Update my application tracker from this email:"];

/** Whether the app put this text there for the user, from the notice dialog. */
export function fromNoticeDialog(text: string): boolean {
  return [...NOTICE_UPDATE_REQUESTS, ...OLDER_REQUESTS].some((line) => text.trimStart().startsWith(line));
}

/**
 * Whether a message carries a mail: a From line with a subject or date line next to it, or what a
 * mail site shows above an open mail. The words of a mail are somebody else's, so a run that carries
 * one gets only the tools a mail needs.
 */
export function carriesMail(text: string): boolean {
  return fromNoticeDialog(text) || hasMailHeader(text);
}
