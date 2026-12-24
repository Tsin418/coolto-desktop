/** What a person sees about a field besides its name. Needs FIELD_LABEL_SCRIPT, runs in the page. */
export const FIELD_FACTS_SCRIPT = `
  const styleOf = (el, part) => el.ownerDocument.defaultView.getComputedStyle(el, part);
  /** Screen-reader copies of a list and trap fields have a size, but nobody can see them. */
  const isCut = (style) => /rect\\(([01])(?:px)?,? \\1(?:px)?,? \\1(?:px)?,? \\1/.test(style.clip || '') ||
    /inset\\((?:50|100)%|circle\\(0(?:px|%)?[\\s)]/.test(style.clipPath || '');
  const isClipped = (el) => {
    const view = el.ownerDocument.defaultView;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1) return true;
    // Traps stand off the page. A field that was only scrolled away, also in a panel, does not.
    let right = rect.right + (view.scrollX || 0);
    let bottom = rect.bottom + (view.scrollY || 0);
    for (let at = up(el); at && !['BODY', 'HTML'].includes(at.tagName); at = up(at)) {
      right += at.scrollLeft || 0;
      bottom += at.scrollTop || 0;
    }
    if (right <= 0 || bottom <= 0) return true;
    for (let at = el, depth = 0; at && depth < 6; at = up(at), depth += 1) {
      const box = at.getBoundingClientRect();
      if (isCut(styleOf(at)) || (box.width <= 1 || box.height <= 1) && /hidden|clip/.test(styleOf(at).overflow || '')) return true;
    }
    return false;
  };
  const hasSize = (el) => {
    const view = el.ownerDocument.defaultView;
    if (!view || !(el instanceof view.HTMLElement)) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = view.getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none';
  };
  const isSeen = (el) => hasSize(el) && !isClipped(el);
  /** The part of a component a person clicks, when its field exists only for the keyboard. */
  const visibleTrigger = (field) => {
    for (let box = up(field), depth = 0; box && depth < 3 && !otherFields(box, field, isOther); box = up(box), depth += 1) {
      const found = Array.from(box.querySelectorAll('a,div,span,button')).find((el) => isSeen(el) && !inside(field, el) &&
        !(el.tagName === 'BUTTON' && el.type === 'submit') && !/^https?:/.test(el.getAttribute('href') || '') &&
        (styleOf(el).cursor === 'pointer' || /select|choice|trigger|control/i.test(String(el.className || ''))));
      if (found) return found;
    }
    return null;
  };
  const isKeyboardField = (el) => el.tagName === 'INPUT' && !el.disabled && el.getAttribute('aria-hidden') !== 'true' &&
    el.getAttribute('tabindex') !== '-1' && (el.hasAttribute('aria-haspopup') || el.getAttribute('role') === 'combobox') &&
    hasSize(el) && !!visibleTrigger(el);
  const isVisible = (el) => {
    const type = el.tagName === 'INPUT' ? String(el.type || '').toLowerCase() : '';
    if (type === 'radio' || type === 'checkbox') {
      if (isSeen(el)) return true;
      const label = labelNode(el);
      return !!label && isSeen(label);
    }
    if (isKeyboardField(el)) return true;
    if (!isSeen(el) || isDecoy(el)) return false;
    return !(type && !el.getAttribute('role') && el.getAttribute('tabindex') === '-1' && styleOf(el).opacity === '0');
  };
  const STAR = /[*\\uFF0A\\u2731]/;
  /** The red star is often drawn by the style sheet and not part of the text. */
  const isStarred = (node) => {
    if (!node || !node.getAttribute) return false;
    const text = labelText(node.innerText);
    if (STAR.test(text.slice(0, 1)) || STAR.test(text.slice(-1)) || /\\(required\\)|（必填）|\\(必填\\)/i.test(text)) return true;
    return [node, ...Array.from(node.querySelectorAll('*')).slice(0, 12)].some((item) =>
      labelText(item.innerText).length === 1 && STAR.test(item.innerText) || ['::before', '::after'].some((part) => {
        const content = styleOf(item, part).content;
        return !!content && content !== 'none' && STAR.test(content);
      }));
  };
  /** The largest box around a field that holds no other field. */
  const itemBox = (el, isOwn) => {
    let box = null;
    for (let at = up(el), depth = 0; at && at.tagName !== 'BODY' && depth < 6; at = up(at), depth += 1) {
      if (otherFields(at, el, isOwn)) break;
      box = at;
    }
    return box;
  };
  const isRequired = (el) => {
    const asked = (item) => item.hasAttribute('required') || item.getAttribute('aria-required') === 'true';
    if (asked(el)) return true;
    const mate = isChoice(el) ? matesOf(el) : isOther;
    const group = isChoice(el) && el.closest('[role="radiogroup"],[role="group"],fieldset');
    if (group && asked(group)) return true;
    const parts = choiceParts(el);
    const label = labelNode(el);
    // With a label of its own, the text before a field belongs to the question above it.
    const caption = label && !isFileHint(seenText(label)) ? {} : nameNode(el) || {};
    if ([isChoice(el) && el.type !== 'checkbox' ? null : label, parts.node, caption.bare ? null : caption.node]
      .some(isStarred)) return true;
    const box = itemBox(el, mate);
    return !!box && (/(?:^|\\s)(?:is-)?required(?:\\s|$)/i.test(String(box.className || '')) ||
      Array.from(box.querySelectorAll('*')).some((item) =>
        !(item.children || []).length && /^[*\\uFF0A\\u2731]$/.test(labelText(item.innerText))));
  };
  /** Yes/No and toggle buttons answer a question, like radio buttons without the role. */
  const isAnswerButton = (el) => (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button') &&
    (el.hasAttribute('aria-pressed') && !!labelText(el.innerText) || /^(?:yes|no|是|否|有|无)$/i.test(labelText(el.innerText)));
  /** What a group of answer buttons asks; the legend stands inside its group. */
  const askedBy = (box) => {
    const legend = box.tagName === 'FIELDSET' && box.querySelector('legend');
    return legend && labelText(legend.innerText) || captionOf(box);
  };
  /** A card or tag drawn as an answer, one of a row of alike ones, with no input behind it. */
  const isAnswerCard = (el) => {
    const kind = ['DIV', 'SPAN', 'LI'].includes(el.tagName) && String(el.getAttribute('class') || '').split(/\\s+/)[0];
    if (!kind || !/radio|check|option|chip|tag|choice/i.test(kind) || el.getAttribute('role') || !up(el) || isFloating(up(el)) ||
      labelText(el.innerText).length > 20 || el.querySelector('input,textarea,select,button,a')) return false;
    const alike = Array.from(up(el).children).filter((item) => item.tagName === el.tagName &&
      String(item.getAttribute('class') || '').split(/\\s+/)[0] === kind);
    return alike.length > 1 && alike.length <= 12 && styleOf(el).cursor === 'pointer';
  };
  const answersIn = (box) => Array.from(box.querySelectorAll('button,[role="button"],div,span,li'))
    .filter((item) => isAnswerButton(item) || isAnswerCard(item));
  const answerGroup = (el) => {
    let box = isAnswerButton(el) || isAnswerCard(el) ? up(el) : null;
    for (let depth = 0; box && depth < 3; depth += 1, box = up(box)) {
      if ((up(box) || box).querySelector('[contenteditable="true"]')) return null;
      if (answersIn(box).length > 1) return askedBy(box) ? box : null;
    }
    return null;
  };
  const isPicked = (el) => el.getAttribute('aria-pressed') === 'true' ||
    /(?:^|[-_\\s])(?:active|selected|checked|pressed)(?:$|[-_\\s])/i.test(String(el.className || ''));
  const isHeading = (el) => el.tagName !== 'H1' && /^(?:H[2-6]|LEGEND)$/.test(el.tagName) || el.tagName !== 'H1' && el.getAttribute('role') === 'heading' ||
    el.tagName !== 'H1' && /(?:^|[-_\\s])(?:title|heading|header)(?:$|[-_\\s])/i.test(String(el.className || ''));
  const asks = (box) => fieldsIn(box).slice(0, 2)
    .map((item) => labelText(fieldLabel(item)).replace(/\\d+/g, '')).join('|');
  /** A repeated block of one question: counted only when no block of several says more. */
  const loneAt = (at) => {
    const parent = at && up(at);
    // One answer of a question is no block of its own.
    if (!parent || at.tagName === 'LABEL' || fieldsIn(at).length !== 1 || !at.querySelector('label') ||
      ['radio', 'checkbox'].includes(fieldsIn(at)[0].type)) return 0;
    const same = Array.from(parent.children || []).filter((item) => item.tagName === at.tagName &&
      String(item.className) === String(at.className) && fieldsIn(item).length === 1 && asks(item) === asks(at));
    return same.length > 1 ? same.indexOf(at) + 1 : 0;
  };
  /** Repeated blocks ask the same questions: the heading and the number of the block tell them apart. */
  const sectionOf = (el) => {
    let title = '';
    let index = 0;
    let lone = 0;
    let at = el;
    for (let depth = 0; at && at.tagName !== 'BODY' && depth < 14 && !title; at = up(at), depth += 1) {
      const parent = up(at);
      if (!index && parent && depth > 0 && fieldsIn(at).length > 1) {
        const twins = Array.from(parent.children || []).filter((item) => item.tagName === at.tagName &&
          String(item.className) === String(at.className) && fieldsIn(item).length > 1);
        const mine = twins.length > 1 ? asks(at) : '';
        const same = mine ? twins.filter((item) => asks(item) === mine) : [];
        if (same.length > 1) index = same.indexOf(at) + 1;
      }
      lone = lone || (depth > 0 ? loneAt(at) : 0);
      for (let near = at.previousElementSibling; near && !title; near = near.previousElementSibling) {
        const text = labelText(near.innerText);
        if (text && text.length <= 60 && isHeading(near) && !fieldsIn(near).length) title = text;
      }
    }
    // A heading inside the block ends the walk one step short of the block itself.
    index = index || (title ? lone || loneAt(at) : 0);
    return [title, index && !new RegExp('(?:^|\\\\D)' + index + '$').test(title) ? '#' + index : '']
      .filter(Boolean).join(' ').slice(0, 80);
  };
  /** The message the page shows because it does not accept the value. */
  const problemOf = (el) => {
    const byId = (id) => el.getRootNode().getElementById && el.getRootNode().getElementById(id);
    const seen = (node) => !!node && hasSize(node) && labelText(node.innerText);
    const box = isChoice(el) ? null : itemBox(el, isOther);
    const message = [...(el.getAttribute('aria-errormessage') || '').split(' '),
      ...(el.getAttribute('aria-invalid') === 'true' ? (el.getAttribute('aria-describedby') || '').split(' ') : [])]
      .filter(Boolean).map(byId).map(seen).filter(Boolean)[0] || (box ? Array.from(box.querySelectorAll(
        '[role="alert"],[class*="error"],[class*="Error"],[data-automation-id="inputAlert"]')).map(seen).filter(Boolean)[0] : '');
    if (message) return String(message).slice(0, 160);
    const typed = 'value' in el && String(el.value || '');
    return typed && el.validity && !el.validity.valid ? labelText(el.validationMessage).slice(0, 160) : '';
  };
  /**
   * Only a component keeps its answer beside an empty input. Beside an ordinary input the same
   * place holds the caption, a help text or a character counter.
   */
  const isChooser = (el) => {
    if (['readonly', 'aria-haspopup', 'aria-autocomplete', 'aria-expanded', 'aria-controls', 'aria-owns']
      .some((name) => el.hasAttribute(name)) || el.getAttribute('role') === 'combobox' || styleOf(el).cursor === 'pointer') return true;
    for (let box = up(el), depth = 0; box && depth < 3 && !otherFields(box, el, isOther); box = up(box), depth += 1) {
      if (/select|picker|choice|chosen|cascader|combo|dropdown|autocomplete/i.test(String(box.className || ''))) return true;
    }
    return false;
  };
  /** What the page says about a field; never its answer. */
  const isRemark = (item) => ['alert', 'status'].includes(item.getAttribute('role')) ||
    /(?:^|[-_\\s])(?:error(?:[-_]?(?:message|msg|text))?|feedback|form-text|help(?:[-_]?(?:text|block))?|explain|counter|word-count)(?:$|\\s)/i
      .test(String(item.className || ''));
  const isPrompt = (text) => /^(?:请选择.*|请输入.*|(?:please )?(?:select|choose)(?: one| an? option)?[.…]*|[-–—\\s]+)$/i.test(text);
  /** The answer a component shows: often text beside an input that itself stays empty. */
  const shownValue = (el) => {
    const text = readShown(el);
    return isPrompt(text) ? '' : text;
  };
  const readShown = (el) => {
    if (el.tagName === 'SELECT') return el.value && el.selectedOptions && el.selectedOptions[0]
      ? labelText(el.selectedOptions[0].textContent) : '';
    if (el.type === 'file') return Array.from(el.files || []).map((file) => file.name).join(', ');
    const typed = 'value' in el && el.tagName !== 'BUTTON' ? labelText(el.value) : '';
    if (typed) return typed;
    const label = labelNode(el) || (nameNode(el) || {}).node;
    const visibleText = (box) => {
      // Some libraries show the answer in the node that held the placeholder.
      const isHint = (item) => /placeholder/i.test(String(item.className || '')) &&
        (!/selected/i.test(String(item.className)) || isPrompt(labelText(item.innerText)));
      const drop = Array.from(box.querySelectorAll('*')).filter((item) =>
        isHint(item) || item === label || isStarOnly(item) || (isRemark(item) && !inside(el, item)) ||
        (isFloating(item) && floatingLayer(item) === item && !inside(el, item) && fitsMenu(item)));
      return labelText(drop.reduce((rest, item) => rest.replace(labelText(item.innerText), ''), labelText(box.innerText)));
    };
    if (el.tagName !== 'INPUT') return visibleText(el);
    if (!isChooser(el)) return '';
    for (let box = up(el), depth = 0; box && depth < 4; box = up(box), depth += 1) {
      if (otherFields(box, el, isOther) || (label && inside(label, box) && !inside(el, label))) return '';
      const text = visibleText(box);
      if (hasWords(text) || /\\d/.test(text)) return text.slice(0, 200);
    }
    return '';
  };
  const isStarOnly = (item) => /^[*\\uFF0A\\u2731]$/.test(labelText(item.innerText));
  const fitsMenu = (item) => !!item.querySelector('[role="option"],[role="menuitem"],li,table') ||
    ['listbox', 'menu', 'grid'].includes(item.getAttribute('role'));
`;
