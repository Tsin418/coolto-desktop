import { app } from "electron";

import type { UserServicesResolver } from "./user-services.js";

let pendingQuitFlush: Promise<void> | undefined;
let quitFlushRegistered = false;
let flushed = false;
let currentServices: UserServicesResolver | undefined;

export function setPendingQuitFlush(flush: Promise<void>): void {
  pendingQuitFlush = flush;
}

// A quit attempt was cancelled (a window prevented its close): the next quit
// must flush again instead of reusing this attempt's stale snapshot.
export function resetQuitFlush(): void {
  flushed = false;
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
    if (flushed) return;
    flushed = true;
    event.preventDefault();
    void (async () => {
      try {
        await Promise.race([
          pendingQuitFlush ?? currentServices?.flushPending().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 2_000)),
        ]);
      } catch {
        // Never block quitting on a failed snapshot.
      } finally {
        app.quit();
      }
    })();
  });
}
