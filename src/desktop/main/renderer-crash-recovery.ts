import type { BrowserWindow } from "electron";

import {
  recordLocalDiagnostic,
  type RecordLocalDiagnosticInput,
} from "../../diagnostics/local-event-log.js";

/** A renderer that crashes again within this window stays down until the window is focused. */
export const RENDERER_RELOAD_COOLDOWN_MS = 60_000;

export interface RendererCrashRecoveryOptions {
  /** Loads the renderer the same way the window first loaded it. */
  reload: () => Promise<unknown>;
  now?: () => number;
  record?: (input: RecordLocalDiagnosticInput) => void;
  /** Asks in place of a page that crashed again right away; resolves to true to load it anyway. */
  askToReload?: () => Promise<boolean>;
}

// Without this a crashed (or OOM-killed) renderer leaves a blank window that
// never comes back. Reload at most once per minute so a page that crashes on
// load cannot spin, and again when the user returns to a window left blank; every
// crash is kept in the local diagnostics log.
export function attachRendererCrashRecovery(
  window: BrowserWindow,
  options: RendererCrashRecoveryOptions,
): void {
  const now = options.now ?? Date.now;
  const record = options.record ?? recordLocalDiagnostic;
  let lastReloadAt = Number.NEGATIVE_INFINITY;
  let blank = false;
  let attempt = 0;
  const reload = (at: number): void => {
    const current = ++attempt;
    lastReloadAt = at;
    blank = false;
    // A load replaced by a newer one also rejects; it says nothing about the page.
    void options.reload().catch(() => { if (current === attempt) blank = true; });
  };
  let asking = false;
  const ask = async (question: () => Promise<boolean>): Promise<void> => {
    if (asking) return;
    asking = true;
    const again = await question().catch(() => false);
    asking = false;
    // Focusing the window may have loaded the page in the meantime.
    if (again && blank && !window.isDestroyed()) reload(now());
  };
  window.webContents.on("render-process-gone", (_event, details) => {
    if (details.reason === "clean-exit" || window.isDestroyed()) return;
    const at = now();
    const reloaded = at - lastReloadAt >= RENDERER_RELOAD_COOLDOWN_MS;
    record({
      action: "app_start",
      phase: "failure",
      detail: {
        stage: "renderer_gone",
        reason: details.reason,
        exitCode: details.exitCode,
        reloaded,
      },
    });
    if (reloaded) reload(at);
    else {
      blank = true;
      if (options.askToReload && window.isVisible()) void ask(options.askToReload);
    }
  });
  window.on("focus", () => {
    if (blank && !window.isDestroyed()) reload(now());
  });
}
