import type { BrowserWindow } from "electron";

const ANSWER_MS = 2_000;
/** What is saved as it is typed may still be on its way; when that fails, the page has to be asked again. */
const ASK = `(async () => {
  const ask = () => {
    const event = Object.assign(new Event("beforeunload", { cancelable: true }), { saving: [] });
    window.dispatchEvent(event);
    return event;
  };
  const { defaultPrevented, saving } = ask();
  if (defaultPrevented || saving.length === 0) return defaultPrevented;
  await Promise.all(saving);
  return ask().defaultPrevented;
})()`;

/**
 * Asks the page's own beforeunload handlers whether it holds unsaved input, without unloading
 * it. Quitting for real would find out too, but only after the browser window and its tabs
 * were closed, and somebody who then stays would have lost them.
 */
export async function pageBlocksUnload(window: BrowserWindow): Promise<boolean> {
  if (window.isDestroyed()) return false;
  const answer: Promise<unknown> = window.webContents.executeJavaScript(ASK);
  // A page that hangs or crashed has nothing left to save.
  const silence = new Promise<false>((resolve) => { setTimeout(resolve, ANSWER_MS, false); });
  return Promise.race([answer, silence]).then((blocks) => blocks === true, () => false);
}
