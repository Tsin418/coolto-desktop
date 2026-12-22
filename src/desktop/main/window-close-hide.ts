import type { BrowserWindow } from "electron";

/**
 * Closes a window to the tray. macOS keeps an empty black full-screen Space when a
 * window is hidden while still in native full screen, so leave full screen first.
 */
export function hideWindowToTray(window: BrowserWindow): void {
  if (process.platform !== "darwin" || !window.isFullScreen()) {
    window.hide();
    return;
  }
  window.once("leave-full-screen", () => {
    if (!window.isDestroyed()) window.hide();
  });
  window.setFullScreen(false);
}
