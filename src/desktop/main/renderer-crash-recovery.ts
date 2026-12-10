import type { BrowserWindow } from "electron";

import {
  recordLocalDiagnostic,
  type RecordLocalDiagnosticInput,
} from "../../diagnostics/local-event-log.js";

/** A renderer that crashes again within this window is left down, not reloaded. */
export const RENDERER_RELOAD_COOLDOWN_MS = 60_000;

export interface RendererCrashRecoveryOptions {
  /** Loads the renderer the same way the window first loaded it. */
  reload: () => Promise<unknown>;
  now?: () => number;
  record?: (input: RecordLocalDiagnosticInput) => void;
}

// Without this a crashed (or OOM-killed) renderer leaves a blank window that
// never comes back. Reload at most once per minute so a page that crashes on
// load cannot spin; every crash is kept in the local diagnostics log.
export function attachRendererCrashRecovery(
  window: BrowserWindow,
  options: RendererCrashRecoveryOptions,
): void {
  const now = options.now ?? Date.now;
  const record = options.record ?? recordLocalDiagnostic;
  let lastReloadAt = Number.NEGATIVE_INFINITY;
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
    if (!reloaded) return;
    lastReloadAt = at;
    void options.reload().catch(() => undefined);
  });
}
