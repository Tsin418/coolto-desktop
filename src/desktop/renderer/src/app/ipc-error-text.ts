import { translate } from "../i18n/locale";

/**
 * Why an action failed, in the user's language and without the wrapper Electron puts around
 * what an IPC handler throws ("Error invoking remote method 'x:y': Error: …").
 */
export function ipcErrorText(cause: unknown, fallback = "操作未完成，请稍后重试"): string {
  const reason = cause instanceof Error
    ? cause.message.replace(/^Error invoking remote method '[^']+':\s*(?:\w*Error:\s*)?/u, "")
    : "";
  return translate(reason || fallback);
}
