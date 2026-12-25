import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_FACTS_SCRIPT } from "./browser-field-facts-script.js";
import { FIELD_LABEL_SCRIPT } from "./browser-field-label-script.js";

const DRAWN_NAME_SCRIPT = `
  const columnOf = (el) => {
    const cell = el.closest('td,[role="cell"],[role="gridcell"]');
    const table = cell && cell.closest('table,[role="table"],[role="grid"]');
    // A table can hold several lists, each with heads of its own.
    let head = cell && up(cell).previousElementSibling;
    while (head && (fieldsIn(head).length || head.children.length !== up(cell).children.length)) head = head.previousElementSibling;
    head = head || table && table.querySelector('tr,[role="row"]');
    const heads = head && !head.contains(cell) ? Array.from(head.children) : [];
    const named = heads[Array.from(cell && cell.parentElement.children || []).indexOf(cell)];
    return named && !fieldsIn(named).length ? labelText(named.innerText) : '';
  };
  /** What stands before a frame that holds nothing but this field. */
  const frameName = (el) => {
    const frame = el.ownerDocument.defaultView.frameElement;
    if (!frame || fieldsIn(el.ownerDocument.body).length > 2) return '';
    // Right in the page there is no box to name it, only the line before.
    const before = labelText((frame.previousElementSibling || {}).innerText);
    return [captionOf(frame), before.length <= 60 ? before : '', frame.getAttribute('title') || ''].join(' ');
  };
  /** "请注明" belongs to the question whose last answer is "其他". */
  const choiceBeside = (el) => {
    for (let box = up(el), depth = 0; !isChoice(el) && box && depth < 3; box = up(box), depth += 1) {
      const others = fieldsIn(box).filter((item) => item !== el);
      if (others.length) return others.every((item) => ['radio', 'checkbox'].includes(item.type)) ? choiceQuestion(others[0]) : '';
    }
    return '';
  };
  const picturesBeside = (el) => {
    const box = up(el);
    return !box || otherFields(box, el, matesOf(el)) ? [] : Array.from(box.querySelectorAll('img[alt]')).slice(0, 3).map((item) => item.getAttribute('alt'));
  };
`;

/** What the page writes around a field: its hints, the heading of its block, and what happens once it is answered. */
export const REMARK_SCRIPT = `
  const said = (el) => {
    const read = (find) => { try { return find() || ''; } catch (e) { return ''; } };
    const root = el.getRootNode && el.getRootNode() || el.ownerDocument;
    const byIds = (name) => (el.getAttribute(name) || '').split(/\\s+/).filter(Boolean)
      .map((id) => root.getElementById && root.getElementById(id) || el.ownerDocument.getElementById(id))
      .map((node) => node ? node.innerText : '');
    const own = matesOf(el);
    const linesAround = () => {
      let box = null;
      for (let at = up(el), depth = 0; at && depth < 6 && at.tagName !== 'BODY'; at = up(at), depth += 1) {
        if (otherFields(at, el, own) || String(at.innerText || '').length > 600) break;
        box = at;
      }
      return box ? box.innerText : '';
    };
    const SENDS = /提交|投[递遞]|送出|送信|応募|submit|sent|send|appl/i;
    const AT_ONCE = /自[动動]|即|就|便|直接|立[即刻]|[马馬]上|[视視]|automatic|instant|immediate|right away|as soon|submits|sends|once you|されます/i;
    return {
      remark: read(() => [linesAround(), ...byIds('aria-describedby'), ...byIds('aria-errormessage'), el.getAttribute('placeholder'),
        el.getAttribute('title'), el.getAttribute('aria-description')].filter(Boolean).join('\\n').slice(0, 1200)),
      notices: read(() => String(el.ownerDocument.body.innerText || '').slice(0, 60000).split('\\n').map(labelText)
        .filter((line) => line.length <= 240 && SENDS.test(line) && AT_ONCE.test(line)).slice(0, 20).join('\\n')),
      heading: read(() => sectionOf(el)),
    };
  };
`;

/**
 * Collects what the page calls a field; the decision is made in the host. Returns null when
 * the element is missing or is an ordinary button or link. `null` reads the focused element.
 */
export function buildFieldDescriptorScript(fillId: string | null): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${FIELD_LABEL_SCRIPT}
  ${FIELD_FACTS_SCRIPT}
  ${REMARK_SCRIPT}
  ${DRAWN_NAME_SCRIPT}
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
    group: '', autocomplete: '', choices: alike, password: false, ...said(el), statement: /\\p{L}/u.test(caption) ? caption : textsAround(el, isOther, caption)[0] || '' };
  }
  const namesOf = (item) => [
    ...(item.labels ? Array.from(item.labels).map(textOf) : []), ...labelledBy(item),
    ...['aria-label', 'placeholder', 'data-placeholder', 'aria-placeholder', 'title', 'name', 'id'].map((name) => attr(item, name)),
  ];
  /** The head of its column, and a picture that stands for its name. */
  const drawnNames = () => { try { return [columnOf(el), frameName(el), choiceBeside(el), ...picturesBeside(el)].map(clean); } catch (e) { return []; } };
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
  const names = [...namesOf(el), ...drawnNames(), fieldCaption(el), choiceQuestion(el), button ? asked() : '', askedAt(el),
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
    choices: choices.slice(0, 30).map(clean), password: type === 'password', ...said(el),
  };
})();`;
}
