import type { WebContents } from "electron";

import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { runPageScript } from "./browser-page-script.js";

/** Scrolls to a field and frames it for a moment. Changes nothing on the page. */
export async function revealPageField(contents: WebContents, fillId: string): Promise<boolean> {
  const shown = await runPageScript<unknown>(contents, `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  let el = findEl(${JSON.stringify(fillId)});
  if (!el) return false;
  // A field drawn by a component may have no size of its own.
  while (el.parentElement && (el.getBoundingClientRect().width < 24 || el.getBoundingClientRect().height < 12)) el = el.parentElement;
  el.scrollIntoView({ block: 'center', inline: 'nearest' });
  if (el.animate) el.animate([
    { outline: '3px solid #356fca', outlineOffset: '2px' },
    { outline: '3px solid #356fca', outlineOffset: '2px', offset: 0.8 },
    { outline: '3px solid transparent', outlineOffset: '2px' },
  ], { duration: 2400 });
  return true;
})()`).catch(() => false);
  return shown === true;
}
