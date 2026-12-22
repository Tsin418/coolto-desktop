/**
 * How the page names a field, executed in the page. Many application forms (Moka, Beisen and
 * other component libraries) have no label element: the name is only text beside the field.
 */
export const FIELD_LABEL_SCRIPT = `
  const labelText = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
  const inside = (el, box) => {
    for (let at = el; at; at = at.parentElement) if (at === box) return true;
    return false;
  };
  const otherFields = (box, el, isOwn) => Array.from(box.querySelectorAll(
    'input:not([type="hidden"]),textarea,select,[role="combobox"],[contenteditable="true"]',
  )).some((item) => !inside(el, item) && !inside(item, el) && !isOwn(item));
  const isOther = () => false;
  /** The text beside an element, from near to far, until another field begins. */
  const textsAround = (el, isOwn, own) => {
    const texts = [];
    // The element's own text and any menu or calendar open beside it do not name it.
    const ignored = [own];
    let box = el.parentElement;
    for (let depth = 0; box && depth < 5; depth += 1, box = box.parentElement) {
      if (otherFields(box, el, isOwn)) break;
      for (const child of Array.from(box.children || [])) {
        if (inside(el, child)) continue;
        const position = child.ownerDocument.defaultView.getComputedStyle(child).position;
        if (position === 'absolute' || position === 'fixed') ignored.push(labelText(child.innerText));
      }
      const text = labelText(ignored.reduce((rest, part) => rest.replace(part, ''),
        labelText(box.innerText))).slice(0, 120);
      if (text && !texts.includes(text)) texts.push(text);
    }
    return texts;
  };
  const textAround = (el) => textsAround(el, isOther, labelText(el.innerText))[0] || '';
  const fieldCaption = (el) => {
    const type = el.tagName === 'INPUT' ? String(el.type || 'text').toLowerCase() : '';
    const field = type ? !['button', 'submit', 'reset', 'image', 'checkbox', 'radio'].includes(type)
      : ['TEXTAREA', 'SELECT'].includes(el.tagName) || el.getAttribute('role') === 'combobox' ||
        !!el.isContentEditable;
    return field ? textAround(el) : '';
  };
  /** A radio or checkbox has two names: its own answer and the question above the group. */
  const choiceParts = (el) => {
    if (el.tagName !== 'INPUT' || !['checkbox', 'radio'].includes(el.type)) return {};
    const mate = (item) => item !== el && !!el.name && item.name === el.name;
    const hasMate = (box) => Array.from(box.querySelectorAll('input')).some(mate);
    let option = '';
    let box = el.parentElement;
    for (let depth = 0; box && depth < 4 && !hasMate(box); depth += 1, box = box.parentElement) {
      option = option || labelText(box.innerText);
    }
    const set = el.closest('fieldset');
    const legend = set && set.querySelector('legend');
    if (legend && labelText(legend.innerText)) return { option, question: labelText(legend.innerText) };
    if (!box || !hasMate(box)) return { option: '', question: textsAround(el, mate, '')[0] || '' };
    const options = labelText(box.innerText);
    return { option, question: textsAround(box, mate, options)[0] || options.slice(0, 120) };
  };
  const choiceQuestion = (el) => choiceParts(el).question || '';
  const fieldLabel = (el) => {
    const root = el.getRootNode ? el.getRootNode() : el.ownerDocument;
    if (el.id) {
      const found = (root.querySelector ? root : el.ownerDocument)
        .querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (found && labelText(found.innerText)) return labelText(found.innerText);
    }
    const wrap = el.closest && el.closest('label');
    if (wrap && labelText(wrap.innerText)) return labelText(wrap.innerText);
    const byId = (id) => (root.getElementById && root.getElementById(id)) ||
      (el.ownerDocument.getElementById && el.ownerDocument.getElementById(id));
    const named = (el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean)
      .map((id) => labelText((byId(id) || {}).innerText)).filter(Boolean).join(' ');
    return named || labelText(el.getAttribute('aria-label')) || labelText(el.getAttribute('title')) ||
      fieldCaption(el) || choiceParts(el).option || '';
  };
`;

/** Selects, menus and calendars that a page builds from plain elements without any role. */
export const PLAIN_CONTROL_SCRIPT = `
  const floatingLayer = (from) => {
    const doc = from.ownerDocument;
    for (let at = from; at && at !== doc.body; at = at.parentElement) {
      if (['listbox', 'menu', 'grid', 'tree'].includes(at.getAttribute('role'))) return at;
      if (['absolute', 'fixed'].includes(doc.defaultView.getComputedStyle(at).position)) return at;
    }
    return null;
  };
  /** A plain element that reacts to clicks: an entry of an open layer, or a captioned field. */
  const isPlainControl = (el) => {
    if (!['DIV', 'SPAN', 'LI', 'TD'].includes(el.tagName) || el.getAttribute('role') ||
        el.isContentEditable ||
        el.querySelector('input,textarea,select,button,a[href],[role]')) return false;
    const pointer = (item) => !!item &&
      el.ownerDocument.defaultView.getComputedStyle(item).cursor === 'pointer';
    if (!pointer(el) || (pointer(el.parentElement) && !el.hasAttribute('tabindex'))) return false;
    const text = labelText(el.innerText);
    return text.length <= 60 && (floatingLayer(el) ? !!text : !!textAround(el));
  };
`;
