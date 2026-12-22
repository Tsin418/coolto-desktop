import type { BrowserWindow } from "electron";

const ANSWER_MS = 1_000;

/**
 * Asks the page's own beforeunload handlers whether it holds unsaved input, without unloading
 * it. Quitting for real would find out too, but only after the browser window and its tabs
 * were closed, and somebody who then stays would have lost them.
 */
export async function pageBlocksUnload(window: BrowserWindow): Promise<boolean> {
  if (window.isDestroyed()) return false;
  const answer: Promise<unknown> = window.webContents.executeJavaScript(
    '!window.dispatchEvent(new Event("beforeunload", { cancelable: true }))',
  );
  // A page that hangs or crashed has nothing left to save.
  const silence = new Promise<false>((resolve) => { setTimeout(resolve, ANSWER_MS, false); });
  return Promise.race([answer, silence]).then((blocks) => blocks === true, () => false);
}
