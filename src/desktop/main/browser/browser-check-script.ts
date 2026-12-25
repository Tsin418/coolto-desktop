import { FIELD_WRITE_SCRIPTS } from "./browser-fill-script.js";
import { SEEN_SCRIPT } from "./browser-seen-script.js";

/**
 * Answers a checkbox, a radio button or one of a row of answer buttons with a real click: React
 * listens to click here, so a changed property alone would look right and never reach the form.
 */
export function buildSetCheckedScript(fillId: string, checked: boolean, seen?: string): string {
  return `(async () => {
  ${FIELD_WRITE_SCRIPTS}
  ${SEEN_SCRIPT}
  const el = findEl(${JSON.stringify(fillId)});
  const wanted = ${checked};
  if (!el) return { ok: false, reason: 'element_not_found' };
  const role = String(el.getAttribute('role') || '').toLowerCase();
  const type = el.tagName === 'INPUT' ? String(el.type || '').toLowerCase() : '';
  const native = type === 'checkbox' || type === 'radio';
  if (!native && !['checkbox', 'radio', 'switch', 'menuitemcheckbox', 'menuitemradio'].includes(role)) {
    return { ok: false, reason: 'not_checkable' };
  }
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { ok: false, reason: 'element_disabled' };
  const read = () => native ? !!el.checked : el.getAttribute('aria-checked') === 'true';
  const before = read();
  const fields = fieldsIn(el.ownerDocument).length;
  const seen = ${JSON.stringify(seen ?? null)};
  if (seen !== null && seenOf(el) !== seen) return { ok: false, reason: 'changed' };
  if (before !== wanted) {
    if (!wanted && (type === 'radio' || role === 'radio')) return { ok: false, reason: 'radio_cannot_be_cleared' };
    if (native) asOwn(el, () => el.click()); else press(el);
    await pause(60);
    const label = native && labelNode(el);
    // Some components react only to a click on their label.
    if (read() !== wanted && label && (seen === null || seenOf(el) === seen)) { asOwn(label, () => label.click()); await pause(60); }
    if (read() !== wanted) return { ok: false, reason: 'not_kept' };
  }
  const answer = fieldLabel(el);
  const question = choiceQuestion(el);
  return {
    ok: true,
    valueBefore: before ? '选中' : '未选中',
    valueAfter: wanted ? '选中' : '未选中',
    label: (question && !question.startsWith(answer) ? question.slice(0, 120) + '：' + answer : answer || '').slice(0, 200),
    elementType: type === 'radio' || role === 'radio' ? 'radio' : 'checkbox',
    newFields: Math.max(0, fieldsIn(el.ownerDocument).length - fields),
  };
})();`;
}
