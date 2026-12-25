import { FIELD_FACTS_SCRIPT } from "./browser-field-facts-script.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";

/**
 * A question whose answer is left to the user, seen from the field or the option the assistant was about to
 * use: what else answers it, what to frame, and what is chosen now. The user may well take another option
 * than the assistant would have. Runs in the page.
 */
export const LEFT_ANSWER_SCRIPT = `
  const question = (() => {
  ${FIELD_LABEL_SCRIPT}
  ${PLAIN_CONTROL_SCRIPT}
  ${FIELD_FACTS_SCRIPT}
  const read = (what, otherwise) => { try { return what(); } catch (e) { return otherwise; } };
  const roleOf = (el) => String(el.getAttribute('role') || '').toLowerCase();
  const isNative = (el) => el.tagName === 'INPUT' && ['radio', 'checkbox'].includes(el.type);
  const isRadio = (el) => el.type === 'radio' || roleOf(el) === 'radio';
  const isOption = (el) => isNative(el) || ['radio', 'checkbox', 'switch', 'option', 'menuitemradio', 'menuitemcheckbox'].includes(roleOf(el));
  const partsOf = (el) => {
    const mate = isRadio(el) ? matesOf(el) : null;
    const mates = mate ? Array.from(el.getRootNode().querySelectorAll('input[type="radio"],[role="radio"]')).filter((item) => item === el || mate(item)) : [];
    if (isNative(el) || mates.length > 1) return mates.length > 1 ? mates : [el];
    const box = isOption(el) && roleOf(el) !== 'switch' && el.closest('[role="radiogroup"],[role="listbox"],[role="group"],[role="menu"]');
    const drawn = box ? null : answerGroup(el);
    return box ? Array.from(box.querySelectorAll('[role="' + roleOf(el) + '"]')) : drawn ? answersIn(drawn) : [el];
  };
  const seenHalf = (el) => {
    const label = isNative(el) ? labelNode(el) : null;
    if (label && inside(el, label) && isSeen(label)) return label;
    if (isSeen(el) && styleOf(el).opacity !== '0') return el;
    return label && isSeen(label) ? label : visibleTrigger(el) || el;
  };
  const frameOf = (el, parts) => {
    let box = parts.length > 1 ? up(el) : null;
    while (box && !parts.every((part) => inside(part, box))) box = up(box);
    // A box that holds other questions too would frame them all.
    return box && box.tagName !== 'BODY' && fieldsIn(box).every((item) => parts.includes(item)) ? box : seenHalf(el);
  };
  const says = (el) => isNative(el) ? el.checked : ['aria-checked', 'aria-selected', 'aria-pressed'].map((name) => el.getAttribute(name)).join() + isPicked(el);
  return {
    of: (el) => {
      const parts = read(() => partsOf(el), [el]);
      const frame = read(() => frameOf(el, parts), el);
      return { frame, touch: [...new Set([frame, ...parts])], chosenBy: parts.length > 1 || isOption(el) ? parts : [] };
    },
    now: (el) => read(() => { const parts = partsOf(el); return parts.length > 1 || isOption(el) ? parts.map(says).join('|') : shownValue(el); }, ''),
    /** Its list still lies open: what the field shows may only be what is searched for. */
    isOpen: (el) => el.getAttribute('aria-expanded') === 'true',
  };
  })();
`;
