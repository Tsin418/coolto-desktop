import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { DRAWN_BUTTONS_SCRIPT } from "./browser-drawn-buttons-script.js";
import { LEFT_ANSWER_SCRIPT } from "./browser-left-answer-script.js";

const KEY = "__coolto_left";
const PRESS_KEY = "__coolto_left_press";

/** `answers`: a question, which is done once its answer is chosen, whichever it is. */
export interface MarkedButton { id: string; text: string; answers?: boolean }
/** What became of a button since it was marked. `at`: when the user began to press it last. `pressed`: and let go, or chose an answer. */
export interface MarkState { id: string; found: boolean; at: number; pressed: boolean; /** The ids of all options of a question. */ options?: string[] }
/** The `count`th press on a marked button. */
export interface MarkPress { id: string; at: number; count: number }

/**
 * Frames the buttons that are left to the user, for as long as they are left, and notes when the user
 * presses one. The frame is an animation, so the page's own styles stay as they are. An element the
 * page has drawn anew is found again by its words. Buttons that are not in the list lose their frame.
 */
export function buildMarkScript(buttons: readonly MarkedButton[]): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${buttons.some(({ answers }) => answers) ? LEFT_ANSWER_SCRIPT : ""}
  ${DRAWN_BUTTONS_SCRIPT}
  const wanted = ${JSON.stringify(buttons)};
  const state = window[${JSON.stringify(KEY)}] || (window[${JSON.stringify(KEY)}] = {});
  const words = (el) => String(el.innerText || el.value || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim();
  const isShown = (el) => el.getClientRects().length > 0;
  const redrawn = (text) => {
    if (!text) return null;
    const docs = [document];
    for (const frame of document.querySelectorAll('iframe')) { try { if (frame.contentDocument) docs.push(frame.contentDocument); } catch (e) { /* another site */ } }
    const alike = docs.flatMap((doc) => [...doc.querySelectorAll('button,a,[role="button"],input[type="button"]'), ...drawnButtons(doc, (said) => said === text)]).filter((el) => isShown(el) && words(el) === text);
    return alike.length === 1 ? alike[0] : null;
  };
  const unmark = (id) => {
    const mark = state[id];
    if (mark && mark.frame) mark.frame.cancel();
    delete state[id];
  };
  for (const id of Object.keys(state)) if (!wanted.some((button) => button.id === id)) unmark(id);
  return wanted.map(({ id, text, answers }) => {
    let el = findEl(id);
    if ((!el || !isShown(el)) && !answers) el = redrawn(text) || el;
    const mark = state[id] || (state[id] = { at: 0, pressed: false });
    if (el && el !== mark.el) {
      if (mark.frame) mark.frame.cancel();
      mark.el = el;
      el.setAttribute('data-fill-id', id);
      const asks = answers ? question.of(el) : { frame: el, touch: [el], chosenBy: [el] };
      mark.shown = asks.frame;
      mark.options = answers ? asks.chosenBy : [];
      if (answers && mark.first === undefined) mark.first = question.now(el);
      const look = { outline: '3px solid #356fca', outlineOffset: '2px' };
      mark.frame = asks.frame.animate ? asks.frame.animate([look, look], { duration: 86400000 }) : null;
      const down = (event) => {
        if (!event.isTrusted || state[id] !== mark) return;
        mark.at = Date.now();
        const told = window[${JSON.stringify(PRESS_KEY)}];
        if (told) told.tell({ id, at: mark.at });
      };
      for (const part of asks.touch) {
        part.addEventListener('pointerdown', down, true);
        part.addEventListener('keydown', (event) => { if (answers || ['Enter', ' '].includes(event.key)) down(event); }, true);
        // Enter in a field presses the button of its form without touching it.
        part.addEventListener('click', (event) => { if (event.isTrusted) { down(event); if (asks.chosenBy.includes(part)) mark.pressed = true; } }, true);
      }
    }
    if (answers && el) {
      const now = question.now(el);
      // Seen twice: a list passes through other values while the user moves in it.
      if (now !== mark.first && now === mark.now && !question.isOpen(el)) mark.pressed = true;
      mark.now = now;
    }
    return { id, found: !!el && (isShown(el) || isShown(mark.shown)), at: mark.at, pressed: mark.pressed, options: (mark.options || []).map((option) => option.getAttribute('data-fill-id')).filter(Boolean) };
  });
})()`;
}

/**
 * Answers the moment the user begins to press a marked button, before anything can come of the press.
 * `after`: how many presses are known already, so that none is missed between two calls.
 */
export function buildPressScript(after: number): string {
  return `new Promise((resolve) => {
  const key = ${JSON.stringify(PRESS_KEY)};
  const told = window[key] || (window[key] = { count: 0, last: null, tell: null });
  const answer = () => resolve({ ...told.last, count: told.count });
  told.tell = (press) => { told.count += 1; told.last = press; answer(); };
  if (told.last && told.count > ${Math.trunc(after)}) answer();
})`;
}
