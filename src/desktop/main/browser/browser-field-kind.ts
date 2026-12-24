import type { WebContents } from "electron";

import type { BrowserFieldKind } from "../../../browser/types.js";
import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { runPageScript } from "./browser-page-script.js";

/** How a field is answered, so that one call can fill fields of different kinds. */
export async function readFieldKind(contents: WebContents, fillId: string): Promise<BrowserFieldKind> {
  const kind = await runPageScript<unknown>(contents, `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  const el = findEl(${JSON.stringify(fillId)});
  if (!el) return 'missing';
  const role = String(el.getAttribute('role') || '').toLowerCase();
  const type = el.tagName === 'INPUT' ? String(el.type || '').toLowerCase() : '';
  if (type === 'checkbox' || type === 'radio' || ['checkbox', 'radio', 'switch'].includes(role)) return 'check';
  if (type === 'file') return 'file';
  // A search box of a list keeps what was typed and chooses nothing.
  if (el.tagName === 'SELECT' || role === 'combobox' || el.hasAttribute('aria-haspopup') ||
    el.hasAttribute('aria-autocomplete')) return 'list';
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return 'text';
  if (el.tagName === 'INPUT' && !['button', 'submit', 'image', 'reset'].includes(type)) return el.readOnly ? 'list' : 'text';
  if (el.tagName === 'BUTTON' || type || role === 'button') return 'button';
  return 'list';
})()`);
  return ["text", "list", "check", "button", "file"].find((item) => item === kind) as BrowserFieldKind | undefined ?? "missing";
}
