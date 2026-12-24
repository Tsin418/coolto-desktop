import type { WebContents } from "electron";

import { executeInSameOriginFrames } from "./browser-frame-execution.js";

const EVERY_MS = 400;
/** Unchanged this many looks in a row, the site is done with the file. */
const CALM_LOOKS = 4;
const MAX_LOOKS = 25;

/** What the form holds, and whether the page says it is still reading the file. */
export const FORM_SNAPSHOT_SCRIPT = `(() => {
  const shown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const busy = Array.from(document.querySelectorAll('[aria-busy="true"],[role="progressbar"]:not([aria-valuenow])')).some(shown) ||
    /解析中|正在解析|正在识别|parsing your (?:resume|cv)|autofilling/i.test((document.body && document.body.innerText || '').slice(0, 20000));
  const values = Array.from(document.querySelectorAll('input:not([type="hidden"]):not([type="password"]),textarea,select'))
    .slice(0, 300).map((el) => el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : String(el.value || '').slice(0, 200));
  return (busy ? 'busy|' : 'calm|') + values.join('\\u0001');
})()`;

/**
 * Many sites read an uploaded resume and fill the form with their own guess a moment later. Writing
 * before they are done would be undone, so this waits until the form holds still.
 */
export async function waitForStillForm(
  read: () => Promise<string | null>,
  pause: (ms: number) => Promise<unknown> = (ms) => new Promise((done) => setTimeout(done, ms)),
): Promise<void> {
  let last: string | null = null;
  let calm = 0;
  for (let look = 0; look < MAX_LOOKS && calm < CALM_LOOKS; look += 1) {
    await pause(EVERY_MS);
    const now = await read().catch(() => null);
    // A page that cannot be read is not waited for.
    if (now === null) return;
    calm = now === last && !now.startsWith("busy|") ? calm + 1 : 0;
    last = now;
  }
}

export async function readFormSnapshot(contents: WebContents): Promise<string | null> {
  const frames = await executeInSameOriginFrames<unknown>(contents, FORM_SNAPSHOT_SCRIPT, { timeoutMs: 2_000 });
  const parts = frames.map(({ value }) => value).filter((value): value is string => typeof value === "string");
  if (!parts.length) return null;
  return (parts.some((part) => part.startsWith("busy|")) ? "busy|" : "calm|") + parts.join("\u0002");
}
