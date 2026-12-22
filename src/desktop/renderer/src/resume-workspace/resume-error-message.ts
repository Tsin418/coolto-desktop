import { desktopErrorMessage } from "../chat/desktop-error-message.js";

/** Why an action on a resume failed. Messages for developers are English and help no user. */
export function resumeErrorMessage(error: unknown): string {
  const text = desktopErrorMessage(error).replace(/^\w*Error:\s*/u, "");
  return /\p{Script=Han}/u.test(text) ? text : "操作未完成，请重新打开当前内容后再试。";
}
