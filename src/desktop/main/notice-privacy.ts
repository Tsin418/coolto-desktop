/** Whether system notifications leave out who and what they are about. Set from the window settings. */
let hidden = false;

export const noticesHidden = (): boolean => hidden;
export function setNoticesHidden(value: boolean): void { hidden = value; }
