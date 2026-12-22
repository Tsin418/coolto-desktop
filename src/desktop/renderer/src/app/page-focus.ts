import { keepFocus, type FocusNode } from "../lib/modal-focus";
import { uncoverFocus } from "./uncover-focus";

export function keepPageFocus(): void {
  document.addEventListener("focusin", ({ target }) => {
    if (target instanceof HTMLElement) uncoverFocus(target);
  });
  keepFocus({
    body: document.body,
    active: () => document.activeElement,
    modals: () => [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')],
    onFocus: (listener) => document.addEventListener("focusin", (event) => {
      if (event.target instanceof HTMLElement) listener(event.target as FocusNode);
    }),
    onKeydown: (listener, capture) => window.addEventListener("keydown", listener, capture),
    onChange: (listener) => new MutationObserver(listener)
      .observe(document.body, { childList: true, subtree: true }),
    copyKey: (event) => new KeyboardEvent("keydown", event as KeyboardEvent),
  });
}
