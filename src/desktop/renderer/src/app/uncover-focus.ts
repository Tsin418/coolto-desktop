/**
 * Closes the open menu that lies over the control which just got the focus. Menus stand next to
 * the button that opens them, in the same element; a click elsewhere closes them already.
 */
export function uncoverFocus(
  control: HTMLElement,
  page: Pick<Document, "elementFromPoint" | "querySelectorAll"> = document,
): void {
  const { left, top, width, height } = control.getBoundingClientRect();
  const over = page.elementFromPoint(left + width / 2, top + height / 2);
  if (!over || control.contains(over) || over.contains(control)) return;
  for (const trigger of page.querySelectorAll<HTMLElement>('button[aria-expanded="true"]')) {
    const place = trigger.parentElement;
    if (place?.contains(over) && !place.contains(control)) trigger.click();
  }
}
