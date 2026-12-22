import type { WebContents } from "electron";

import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";
import type { BrowserFieldWriteMeta } from "./browser-fill-log.js";
import { runPageScript } from "./browser-page-script.js";

/** What a clicked element shows, and whether it is a field or part of an open menu. */
export interface ChoiceField { value: string; label: string; isField: boolean }
export type ReadChoiceField = (
  contents: WebContents, fillId: string, openFieldId: string | null,
) => Promise<ChoiceField | null>;

const SETTLE_CHECKS = 6;
const SETTLE_MS = 60;

/**
 * Custom selects, cascaders and date panels are filled by clicks: open the field, pick an entry.
 * This notices which field a pick changed, so the user reviews it like every typed value.
 */
export class BrowserChoiceWatcher {
  #open: { tabId: string; fillId: string; label: string; before: string } | null = null;

  public constructor(private readonly read: ReadChoiceField = readChoiceField) {}

  /** Runs `click`; returns the field whose value the click changed. */
  public async around(
    contents: WebContents, tabId: string, fillId: string, click: () => Promise<void>,
  ): Promise<{ fillId: string; meta: BrowserFieldWriteMeta } | null> {
    if (this.#open?.tabId !== tabId) this.#open = null;
    const clicked = await this.#look(contents, fillId);
    await click();
    if (clicked?.isField && this.#open?.fillId !== fillId) {
      this.#open = { tabId, fillId, label: clicked.label, before: clicked.value };
      return null;
    }
    const open = this.#open;
    if (!open || open.fillId === fillId) return null;
    for (let check = 0; check < SETTLE_CHECKS; check += 1) {
      const now = await this.#look(contents, open.fillId);
      // The menu opened a new page or replaced the field: nothing left to review here.
      if (!now) return null;
      if (now.value !== open.before) {
        return { fillId: open.fillId, meta: {
          elementType: "choice", label: open.label, valueBefore: open.before, valueAfter: now.value,
        } };
      }
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    }
    return null;
  }

  #look(contents: WebContents, fillId: string): Promise<ChoiceField | null> {
    return this.read(contents, fillId, this.#open?.fillId ?? null).catch(() => null);
  }
}

function readChoiceField(
  contents: WebContents, fillId: string, openFieldId: string | null,
): Promise<ChoiceField | null> {
  return runPageScript<ChoiceField | null>(contents, `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${FIELD_LABEL_SCRIPT}
  ${PLAIN_CONTROL_SCRIPT}
  const el = findEl(${JSON.stringify(fillId)});
  if (!el) return null;
  const open = ${JSON.stringify(openFieldId)} && findEl(${JSON.stringify(openFieldId)});
  const layer = floatingLayer(el);
  const inMenu = !!open && open !== el && !!layer && layer !== floatingLayer(open);
  const role = el.getAttribute('role') || '';
  const plain = ['A', 'BUTTON', 'OPTION'].includes(el.tagName) && role !== 'combobox';
  const label = fieldLabel(el) || (plain ? '' : textAround(el));
  const opens = role === 'combobox' || el.hasAttribute('aria-haspopup') ||
    (el.tagName === 'INPUT' ? el.readOnly : !plain);
  return { value: labelText('value' in el ? el.value : el.innerText).slice(0, 200),
    label: label.slice(0, 200), isField: !inMenu && opens && !!label };
})();`);
}
