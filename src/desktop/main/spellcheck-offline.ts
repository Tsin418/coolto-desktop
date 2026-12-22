import type { App, Session } from "electron";

/**
 * On Windows and Linux Chromium downloads a spelling dictionary from a Google server as soon
 * as a session starts on a computer whose language has one (English, not Chinese). Nobody asked
 * for that request, so the checker gets no language there. macOS has its own offline dictionaries.
 * Call before the app is ready: the default session is created then. Switching the checker off
 * instead (setSpellCheckerEnabled, webPreferences.spellcheck) does not stop the download.
 */
export function preventDictionaryDownload(
  app: Pick<App, "on">,
  platform: NodeJS.Platform = process.platform,
): void {
  if (platform === "darwin") return;
  app.on("session-created", (session: Session) => session.setSpellCheckerLanguages([]));
}
