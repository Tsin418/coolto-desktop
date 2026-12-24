/**
 * Another page can open without a click on this one: a reminder, a mail, the fill window, the
 * browser or a shortcut. A dialog the user has typed into would then go away with its page.
 */
let ask: (() => Promise<boolean>) | undefined;

export function leavingAsks(question: (() => Promise<boolean>) | undefined): void { ask = question; }

/** False when the user stays with an open dialog. */
export const mayLeaveDialogs = async (): Promise<boolean> => await ask?.() ?? true;
