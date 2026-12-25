/**
 * Another page can open without a click on this one: a reminder, a mail, the fill window, the
 * browser or a shortcut. A dialog the user has typed into would then go away with its page.
 */
import { ref } from "vue";

import { OVER_PAGES } from "./open-forms.js";

let ask: (() => Promise<boolean>) | undefined;

export function leavingAsks(question: (() => Promise<boolean>) | undefined): void { ask = question; }

/** False when the user stays with an open dialog. */
export const mayLeaveDialogs = async (): Promise<boolean> => await ask?.() ?? true;

/** The pages are drawn anew for each number. */
export const pageTurn = ref(0);

/** What opens may be on the page the dialog belongs to; the dialog would then stay on top of it. */
export function leaveDialogsBehind(): boolean {
  if ([...document.querySelectorAll('[aria-modal="true"]')].every((dialog) => dialog.matches(OVER_PAGES))) return false;
  pageTurn.value += 1;
  return true;
}
