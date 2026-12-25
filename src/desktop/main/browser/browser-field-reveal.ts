import type { WebContents } from "electron";

import { DRAWN_BUTTONS_SCRIPT, PAGE_BUTTONS } from "./browser-drawn-buttons-script.js";
import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { executeInSameOriginFrames } from "./browser-frame-execution.js";
import { runPageScript } from "./browser-page-script.js";

const SHOW_SCRIPT = `
  const show = (el) => {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    if (el.animate) el.animate([
      { outline: '3px solid #356fca', outlineOffset: '2px' },
      { outline: '3px solid #356fca', outlineOffset: '2px', offset: 0.8 },
      { outline: '3px solid transparent', outlineOffset: '2px' },
    ], { duration: 2400 });
    return true;
  };`;

/** Scrolls to a field and frames it for a moment. Changes nothing on the page. */
export async function revealPageField(contents: WebContents, fillId: string): Promise<boolean> {
  const shown = await runPageScript<unknown>(contents, `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${SHOW_SCRIPT}
  let el = findEl(${JSON.stringify(fillId)});
  if (!el) return false;
  // A field drawn by a component may have no size of its own.
  while (el.parentElement && (el.getBoundingClientRect().width < 24 || el.getBoundingClientRect().height < 12)) el = el.parentElement;
  return show(el);
})()`).catch(() => false);
  return shown === true;
}

/** The same for the button with these words. It is only shown: pressing it stays with the user. */
export async function revealPageButton(contents: WebContents, words: string): Promise<void> {
  await executeInSameOriginFrames(contents, `(() => {
  ${SHOW_SCRIPT}
  const plain = (text) => String(text || '').replace(/\\s+/g, ' ').replace(/^[^\\p{L}]+|[^\\p{L}]+$/gu, '').trim();
  ${DRAWN_BUTTONS_SCRIPT}
  const wanted = ${JSON.stringify(words)};
  const found = [...document.querySelectorAll('${PAGE_BUTTONS}'), ...drawnButtons(document, (text) => plain(text) === wanted)].filter((el) => el.getClientRects().length > 0 &&
    [el.innerText, el.getAttribute('aria-label'), el.tagName === 'INPUT' ? el.value : ''].some((text) => plain(text) === wanted));
  const button = found.find((el) => !el.disabled) || found[0];
  return !!button && show(button);
})()`, { timeoutMs: 2_000 }).catch(() => []);
}
