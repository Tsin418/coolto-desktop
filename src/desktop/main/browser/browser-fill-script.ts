import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_FACTS_SCRIPT } from "./browser-field-facts-script.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";
import { PRESS_SCRIPT } from "./browser-press-script.js";
import { SEEN_SCRIPT } from "./browser-seen-script.js";

/** Everything a write script needs to find, name, press and read a field. */
export const FIELD_WRITE_SCRIPTS = [ELEMENT_HELPERS_SCRIPT, FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT,
  FIELD_FACTS_SCRIPT, PRESS_SCRIPT].join("\n");

/** Types like a person: the page sees one edit of the whole text, trusted input events included. */
export const TYPE_SCRIPT = `
  const TYPED = ['text', 'search', 'tel', 'url', 'email', 'password', ''];
  const selectAll = (el) => {
    if (!el.isContentEditable) { el.select(); return; }
    const selection = el.ownerDocument.getSelection();
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    selection.removeAllRanges();
    selection.addRange(range);
  };
  const keyEvent = (el, type, value) => el.dispatchEvent(new (viewOf(el).KeyboardEvent)(type,
    { key: value.slice(-1) || 'Backspace', bubbles: true, composed: true }));
  const insert = (el, value) => {
    selectAll(el);
    return value ? el.ownerDocument.execCommand('insertText', false, value)
      : el.ownerDocument.execCommand('delete');
  };
  const typeText = async (el, value, isSame = () => true, isDraft = false) => {
    enterField(el);
    // The question can change once the field is entered.
    if (!isSame()) throw new Error('changed');
    keyEvent(el, 'keydown', value);
    const lines = (text) => String(text || '').replace(/\\r\\n?/g, '\\n');
    if (el.isContentEditable) {
      const before = labelText(el.innerText);
      selectAll(el);
      // Editors with a document of their own learn about the selection a moment later.
      await pause(120);
      const type = value ? 'insertText' : 'deleteContentBackward';
      let done = !el.dispatchEvent(new (viewOf(el).InputEvent)('beforeinput',
        { inputType: type, data: value || null, bubbles: true, cancelable: true, composed: true }));
      if (done) await pause(60);
      try { done = done || insert(el, value); } catch (e) { done = false; }
      if (value && labelText(el.innerText) === before && before !== labelText(value)) {
        // Editors that keep their own document take a paste.
        const data = new (viewOf(el).DataTransfer)();
        data.setData('text/plain', value);
        selectAll(el);
        const event = new (viewOf(el).ClipboardEvent)('paste',
          { clipboardData: data, bubbles: true, cancelable: true, composed: true });
        done = !el.dispatchEvent(event);
      }
      if (!done && labelText(el.innerText) === before) {
        el.textContent = value;
        el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
      }
    } else {
      const typed = el.tagName === 'TEXTAREA' || TYPED.includes(String(el.getAttribute('type') || '').toLowerCase());
      const before = el.value;
      let done = false;
      try { done = typed && insert(el, value); } catch (e) { done = false; }
      if (!done || (lines(el.value) === lines(before) && lines(before) !== lines(value))) setInputValue(el, value, isDraft);
    }
    keyEvent(el, 'keyup', value);
  };
  /** Leaves the field, so that checks which wait for blur or change have run. */
  const finishField = (el) => {
    if (!el.isConnected) return;
    if (!el.isContentEditable && (!hasFocus(el) || !el.ownerDocument.hasFocus())) {
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    leaveField(el);
  };
`;

/** Writes text and reports what the page holds afterwards, which can differ from what was typed. */
export function buildFillScript(fillId: string, value: string, offerSuggestions = false, label?: string): string {
  const text = JSON.stringify(value);
  return `(async () => {
  ${FIELD_WRITE_SCRIPTS}
  ${TYPE_SCRIPT}
  ${SEEN_SCRIPT}
  let el = findEl(${JSON.stringify(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found' };
  if (!el.isContentEditable) {
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return { ok: false, reason: 'not_text_input' };
    const type = (el.getAttribute('type') || '').toLowerCase();
    if (type === 'password') return { ok: false, reason: 'password_forbidden' };
    if (type === 'file') return { ok: false, reason: 'file_input_use_upload_tool' };
    if (['checkbox', 'radio'].includes(type)) return { ok: false, reason: 'not_text_input' };
    if (el.readOnly || choosesFromList(el) || (isClipped(el) && visibleTrigger(el))) return { ok: false, reason: 'opens_a_list' };
  }
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') return { ok: false, reason: 'element_disabled' };
  // A field that says it offers suggestions: its site often keeps only one that was picked from them.
  if (${offerSuggestions} && el.tagName === 'INPUT' && [el, up(el), up(el) && up(up(el))].some((near) => near &&
    /auto-?complete|typeahead|suggest|location-input/i.test(String(near.getAttribute('class') || '') + ' ' + el.id))) {
    return { ok: false, reason: 'offers_suggestions' };
  }
  // A masked box keeps the digits as they come, so a date is written in the order the box asks for.
  const mask = el.getAttribute('placeholder') || '';
  if (${/^\d{4}-\d{2}-\d{2}$/u.test(value)} && /^\s*(?:dd([-/. ])mm|mm([-/. ])dd)(?:\\1|\\2)yyyy\s*$/i.test(mask)) {
    return { ok: false, reason: 'masked_date', mask };
  }
  const known = ${JSON.stringify(label ?? null)};
  const isSame = () => known === null || nameKey(fieldLabel(el).slice(0, 200)) === nameKey(known);
  if (!isSame()) return { ok: false, reason: 'changed' };
  const read = (item) => item.isContentEditable ? String(item.innerText || '') : String(item.value || '');
  try {
    const valueBefore = read(el);
    const label = fieldLabel(el) || el.getAttribute('placeholder') || '';
    const elementType = el.isContentEditable ? 'contenteditable' : el.tagName === 'TEXTAREA' ? 'textarea' : 'input';
    const fields = fieldsIn(el.ownerDocument).length;
    // In a chat box every line break can send a message, and on some pages so does leaving it.
    const names = ['placeholder', 'aria-label', 'title'].map((name) => el.getAttribute(name)).join(' ');
    const around = [names, up(el) && up(el).innerText].join(' ').slice(0, 400);
    const sendsLines = /(?:回车|enter)[^。.]{0,12}(?:发送|發送|send)|(?:发送|發送|send)[^。.]{0,8}(?:回车|enter)/i.test(around);
    const isDraft = sendsLines || ['placeholder', 'aria-label', 'title'].some((name) => WRITES_TO.test(el.getAttribute(name) || ''));
    await typeText(el, sendsLines ? ${text}.replace(/\\s*\\n\\s*/g, ' ') : ${text}, isSame, isDraft);
    await pause(30);
    if (!isDraft) finishField(el);
    await pause(120);
    el = findEl(${JSON.stringify(fillId)}) || el;
    return {
      ok: true, elementType, label: label.slice(0, 200),
      valueBefore: valueBefore.slice(0, 500), valueAfter: read(el).slice(0, 20000),
      problem: el.isConnected ? problemOf(el) : '',
      newFields: Math.max(0, fieldsIn(el.ownerDocument).length - fields),
    };
  } catch (e) {
    return { ok: false, reason: (e && e.message) || 'fill_failed' };
  }
})();`;
}
