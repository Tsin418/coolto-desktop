import { app } from "electron";

import { saveCookies } from "./quit-finish.js";
import type { UserServicesResolver } from "./user-services.js";

let pendingQuitFlush: Promise<void> | undefined;
let quitFlushRegistered = false;
let flushed = false;
/** The before-quit flush in flight; a cancelled one must not quit when it lands. */
let flushing: symbol | undefined;
let currentServices: UserServicesResolver | undefined;
let holdQuit: (() => boolean) | undefined;

// A window that refuses to close cancels the quit, but Electron still closes the other
// windows. The main window therefore answers here, before any window starts closing:
// `hold` returns true when it asks the user first and quits again itself afterwards.
export function setQuitHold(hold: () => boolean): void {
  holdQuit = hold;
}

export function setPendingQuitFlush(flush: Promise<void>): void {
  pendingQuitFlush = flush;
}

// A quit attempt was cancelled (a window prevented its close): the next quit
// must flush again instead of reusing this attempt's stale snapshot.
export function resetQuitFlush(): void {
  flushed = false;
  flushing = undefined;
  pendingQuitFlush = undefined;
}

// Each main window registers its own resolver. macOS recreates the window (and
// its resolver) on `activate` after the first one closed, so before-quit must
// flush the latest registration, not the cleared one from the first window.
export function registerQuitFlush(services: UserServicesResolver): void {
  currentServices = services;
  if (quitFlushRegistered) return;
  quitFlushRegistered = true;
  app.on("before-quit", (event) => {
    if (flushed) {
      if (holdQuit?.()) event.preventDefault();
      return;
    }
    event.preventDefault();
    // Quitting twice (Cmd+Q again, tray) must not exit under the running save.
    if (flushing) return;
    const attempt = flushing = Symbol("quit");
    void (async () => {
      try {
        await Promise.race([
          Promise.all([
            pendingQuitFlush ?? currentServices?.flushPending().catch(() => {}),
            saveCookies().catch(() => {}),
          ]),
          new Promise((resolve) => setTimeout(resolve, 2_000)),
        ]);
      } catch {
        // Never block quitting on a failed snapshot.
      }
      if (flushing !== attempt) return;
      flushing = undefined;
      flushed = true;
      app.quit();
    })();
  });
}
