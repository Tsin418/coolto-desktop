import { SEND_GUARD_KEY } from "./browser-send-guard-script.js";

/**
 * Mouse and focus as a component expects them. Many open a list on mousedown and not on click, and
 * wait for focus events, which a page does not send while its window is behind the chat window.
 */
export const PRESS_SCRIPT = `
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const hasFocus = (el) => {
    const root = el.getRootNode ? el.getRootNode() : el.ownerDocument;
    return root.activeElement === el;
  };
  /** Runs an action and sends the focus events the browser itself held back. */
  const withFocusEvents = (el, names, action) => {
    const sent = new Set();
    const note = (event) => sent.add(event.type);
    for (const name of names) el.addEventListener(name, note, true);
    try { action(); } finally {
      for (const name of names) el.removeEventListener(name, note, true);
    }
    const view = viewOf(el);
    for (const name of names) {
      if (!sent.has(name)) el.dispatchEvent(new view.FocusEvent(name, { bubbles: name.startsWith('focus') && name !== 'focus', composed: true }));
    }
  };
  const enterField = (el) => {
    if (hasFocus(el) && el.ownerDocument.hasFocus()) return;
    const root = el.getRootNode ? el.getRootNode() : el.ownerDocument;
    const before = root.activeElement;
    // Without window focus the field that is left gets no blur either.
    if (before && before !== el && before !== el.ownerDocument.body && !el.ownerDocument.hasFocus()) leaveField(before);
    withFocusEvents(el, ['focus', 'focusin'], () => el.focus({ preventScroll: true }));
  };
  const leaveField = (el) => {
    if (!hasFocus(el)) return;
    withFocusEvents(el, ['blur', 'focusout'], () => el.blur());
  };
  /** A mouse always hits the innermost element, and some components listen only there. */
  const innermost = (el) => {
    const says = (item) => String(item.innerText || '').replace(/\\s+/g, ' ').trim();
    const child = Array.from(el.children || []).find((item) => says(item) && says(item) === says(el) &&
      item.getBoundingClientRect().width > 1 && !['BUTTON', 'A', 'INPUT'].includes(item.tagName));
    return child ? innermost(child) : el;
  };
  /** What the mouse does before the click itself, on exactly this element. False: it became another one under the mouse. */
  const pointAt = (el, isChanged = () => false) => {
    const view = viewOf(el);
    const rect = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, view, detail: 1, button: 0,
      clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 };
    const pointer = (type, buttons) => el.dispatchEvent(new view.PointerEvent(type,
      { ...at, buttons, pointerId: 1, pointerType: 'mouse', isPrimary: true }));
    const mouse = (type, buttons) => el.dispatchEvent(new view.MouseEvent(type, { ...at, buttons }));
    pointer('pointerover', 0); mouse('mouseover', 0); pointer('pointermove', 0); mouse('mousemove', 0);
    // Some buttons say something else once the mouse is on them, and some act before the click.
    if (el.isConnected && isChanged()) return false;
    pointer('pointerdown', 1);
    if (mouse('mousedown', 1)) {
      const target = el.closest('input,textarea,select,button,a[href],[tabindex],[contenteditable="true"]');
      if (target && !target.disabled) enterField(target);
    }
    pointer('pointerup', 0); mouse('mouseup', 0);
    return true;
  };
  /** Tells the guard which click is the assistant's; the page may press other buttons of its own because of it. */
  const asOwn = (el, act) => {
    const guard = window[${JSON.stringify(SEND_GUARD_KEY)}];
    if (guard) guard.own = el;
    try { act(); } finally { if (guard) guard.own = null; }
  };
  /** A list that closes on mousedown takes its entry away; the entry then gets no click. */
  const press = (el) => {
    pointAt(el);
    if (el.isConnected) asOwn(el, () => el.click());
  };
`;
