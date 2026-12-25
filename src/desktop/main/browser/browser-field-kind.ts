import type { WebContents } from "electron";

import type { BrowserFieldKind } from "../../../browser/types.js";
import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_FACTS_SCRIPT } from "./browser-field-facts-script.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";
import { runPageScript } from "./browser-page-script.js";
import { assertNotUserOnlyField } from "./browser-user-only-fields.js";

/** How a field is answered, so that one call can fill fields of different kinds. */
export async function readFieldKind(contents: WebContents, fillId: string): Promise<BrowserFieldKind> {
  const kind = await runPageScript<unknown>(contents, `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${FIELD_LABEL_SCRIPT}
  ${PLAIN_CONTROL_SCRIPT}
  ${FIELD_FACTS_SCRIPT}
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
  if (el.tagName === 'INPUT' && !['button', 'submit', 'image', 'reset'].includes(type)) return el.readOnly || choosesFromList(el) ? 'list' : 'text';
  const answersHere = () => { try { return !!answerGroup(el); } catch (e) { return false; } };
  // Where all of them look picked, that says nothing: neither press nor claim it.
  const answer = () => !isPicked(el) ? 'button' : answersIn(answerGroup(el)).every(isPicked) ? 'action' : 'picked';
  // "Next" and "Add" are buttons too, but answer nothing.
  if (el.tagName === 'BUTTON' || type || role === 'button') return answersHere() ? answer() : 'action';
  const leads = el.tagName === 'A' && !/^(?:javascript:.*|#?)$/i.test(el.getAttribute('href') || '');
  if (leads || ['link', 'menuitem', 'tab'].includes(role)) return 'action';
  return answersHere() ? answer() : 'list';
})()`);
  // That it is picked already is an answer too: of a personal question it is not told.
  if (kind === "picked") await assertNotUserOnlyField(contents, fillId);
  return ["text", "list", "check", "button", "picked", "action", "file"].find((item) => item === kind) as BrowserFieldKind | undefined ?? "missing";
}
