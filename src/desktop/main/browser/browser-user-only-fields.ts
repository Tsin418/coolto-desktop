import type { WebContents } from "electron";

import { isUserOnlyField, type PageFieldDescriptor } from "../../../browser/user-only-field-policy.js";
import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_LABEL_SCRIPT } from "./browser-field-label-script.js";
import { runPageScript } from "./browser-page-script.js";

const USER_ONLY_FIELD_MESSAGE =
  "sensitive_field：出生日期、证件号码、性别、民族/种族、残障、薪资历史和验证码等字段只能由用户本人填写，" +
  "同意条款、声明、签名和人机验证也只能由用户本人完成，Agent 不能填写、选择或点击。请告诉用户在浏览器中处理这一项，再继续其余内容。";

/** Refuses to touch a field that only the user may answer; runs before every field write. */
export async function assertNotUserOnlyField(
  contents: WebContents,
  fillId: string,
): Promise<void> {
  const field = await runPageScript<PageFieldDescriptor | null>(
    contents, buildFieldDescriptorScript(fillId),
  );
  if (field && isUserOnlyField(field)) throw new Error(USER_ONLY_FIELD_MESSAGE);
}

/**
 * The same check for the field the next key press would reach. `types`: outside a text field a
 * letter is a shortcut of the page, and shortcuts archive, delete or send.
 */
export async function assertFocusNotUserOnlyField(contents: WebContents, types = false): Promise<void> {
  const field = await runPageScript<PageFieldDescriptor & { editable?: boolean } | null>(
    contents, buildFieldDescriptorScript(null),
  );
  if (field && isUserOnlyField(field)) throw new Error(USER_ONLY_FIELD_MESSAGE);
  if (types && !field?.editable) throw new Error("当前焦点不是可以打字的字段；字母键在这里是网页的快捷键，Agent 不能按");
}

/**
 * Collects what the page calls a field; the decision is made in the host. Returns null when
 * the element is missing or is an ordinary button or link. `null` reads the focused element.
 */
export function buildFieldDescriptorScript(fillId: string | null): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${FIELD_LABEL_SCRIPT}
  const focused = () => {
    let el = document.activeElement;
    for (let depth = 0; el && depth < 20; depth += 1) {
      let inner = el.shadowRoot && el.shadowRoot.activeElement;
      if (!inner && el.tagName === 'IFRAME') {
        try { inner = el.contentDocument && el.contentDocument.activeElement; }
        catch (e) { inner = null; }
      }
      if (!inner) return el;
      el = inner;
    }
    return el;
  };
  const start = ${fillId === null ? "focused()" : `findEl(${JSON.stringify(fillId)})`};
  if (!start) return null;
  const clean = (value) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, 300);
  const attr = (el, name) => clean(el.getAttribute && el.getAttribute(name));
  const textOf = (el) => el ? clean(el.innerText || el.textContent) : '';
  const roleOf = (el) => attr(el, 'role').toLowerCase();
  const rootOf = (el) => (el.getRootNode && el.getRootNode()) || el.ownerDocument;
  const byId = (el, id) => {
    const root = rootOf(el);
    return (root.getElementById && root.getElementById(id)) || el.ownerDocument.getElementById(id);
  };
  const labelledBy = (el) => attr(el, 'aria-labelledby').split(' ')
    .filter(Boolean).map((id) => textOf(byId(el, id)));
  const wrapping = start.closest && start.closest('label');
  const option = start.closest && start.closest('[role="option"],[role="radio"],[role="menuitemradio"]');
  const el = option || (wrapping && wrapping.control) || start;
  const role = roleOf(el);
  const type = el.tagName === 'INPUT' ? String(el.type || 'text').toLowerCase() : '';
  const typed = el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable ||
    (el.tagName === 'INPUT' && !['button', 'submit', 'reset', 'image', 'file', 'hidden'].includes(type));
  const widget = ['option', 'radio', 'menuitemradio', 'checkbox', 'switch', 'combobox', 'listbox',
    'textbox', 'searchbox', 'spinbutton'].includes(role) || attr(el, 'aria-haspopup') === 'listbox';
  const button = el.tagName === 'BUTTON' || role === 'button';
  const caption = textOf(el);
  if (!typed && !widget && !button) {
    // A plain element can be a home-made select or one of its answers; links cannot.
    const alike = up(el) ? Array.from(up(el).children).filter((item) => item.tagName === el.tagName).slice(0, 30).map(textOf) : [];
    return el.tagName === 'A' || role ? null : { names: [caption.length <= 6 ? caption : '',
      ...textsAround(el, isOther, caption)].filter(Boolean),
    group: '', autocomplete: '', choices: alike, password: false, statement: /\\p{L}/u.test(caption) ? caption : textsAround(el, isOther, caption)[0] || '' };
  }
  const namesOf = (item) => [
    ...(item.labels ? Array.from(item.labels).map(textOf) : []), ...labelledBy(item),
    ...['aria-label', 'placeholder', 'title', 'name', 'id'].map((name) => attr(item, name)),
  ];
  const asked = () => { try { return clean(captionOf(el)); } catch (e) { return ''; } };
  // Toggle and Yes/No buttons answer a question; any other button counts only as a short
  // answer such as "Female", so "Next" beside a personal question stays clickable.
  if (!typed && !widget && !attr(el, 'aria-pressed') && !/^(?:yes|no|是|否|有|无)$/i.test(caption)) {
    return { names: caption.length <= 6 ? [caption] : [], group: '', autocomplete: '',
      choices: [], password: false, caption };
  }
  // The question can stand under the caption of a whole block, and the words of a tick on the box drawn around it.
  const askedAt = (item) => { try { return clean((nearCaption(item) || {}).text); } catch (e) { return ''; } };
  const drawn = drawnBox(el);
  const names = [...namesOf(el), fieldCaption(el), choiceQuestion(el), button ? asked() : '', askedAt(el),
    ...(drawn ? [...namesOf(drawn), textOf(drawn)] : [])];
  if (!typed || type === 'checkbox' || type === 'radio') names.push(caption);
  const list = role === 'option' && el.closest('[role="listbox"]');
  if (list) {
    names.push(...namesOf(list));
    if (list.id) {
      for (const owner of rootOf(el).querySelectorAll('[aria-controls],[aria-owns]')) {
        const ids = (attr(owner, 'aria-controls') + ' ' + attr(owner, 'aria-owns')).split(' ');
        if (ids.includes(list.id)) names.push(...namesOf(owner));
      }
    }
  }
  const box = el.closest('fieldset,[role="radiogroup"],[role="group"]');
  const legend = box && box.querySelector('legend');
  const group = box ? [textOf(legend), attr(box, 'aria-label'), ...labelledBy(box)].join(' ') : '';
  let choices = [];
  if (el.tagName === 'SELECT') choices = Array.from(el.options || []).map((item) => item.text);
  else if (type === 'radio' && el.name) {
    choices = Array.from(rootOf(el).querySelectorAll('input[type="radio"]'))
      .filter((item) => item.name === el.name)
      .map((item) => namesOf(item)[0] || String(item.value || ''));
  } else if (type === 'checkbox' && box) {
    choices = Array.from(box.querySelectorAll('input[type="checkbox"]')).filter((item) => askedAt(item) === askedAt(el))
      .map((item) => namesOf(item)[0] || '');
  } else if (list) choices = Array.from(list.querySelectorAll('[role="option"]')).map(textOf);
  // Many drawn checkboxes have no label, only the sentence beside them.
  const beside = () => { try { return fieldLabel(el) || textsAround(el, isOther, caption)[0] || ''; } catch (e) { return ''; } };
  const chosen = !typed || type === 'checkbox' || type === 'radio' || el.tagName === 'SELECT';
  return {
    statement: chosen ? [...names, beside()].filter(Boolean).join(' ') : '', editable: typed && !chosen,
    names: names.filter(Boolean), group: clean(group), autocomplete: attr(el, 'autocomplete'),
    choices: choices.slice(0, 30).map(clean), password: type === 'password',
  };
})();`;
}
