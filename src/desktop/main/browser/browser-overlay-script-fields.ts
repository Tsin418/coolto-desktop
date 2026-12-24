/** Field lookup and value restoration helpers executed in the page. */
export const OVERLAY_FIELD_RUNTIME_SCRIPT = `
  const make = (tag, attrs, text) => {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (name === 'class') element.className = value;
      else element.setAttribute(name, value);
    }
    if (text) element.textContent = text;
    return element;
  };
  /** The box around drawn answers often spans the page: point at the answers in it. */
  const answersRect = (group) => {
    const parts = Array.from(group.querySelectorAll('*')).filter((item) => !item.children.length)
      .map((item) => item.getBoundingClientRect()).filter((part) => part.width > 0 && part.height > 0);
    if (!parts.length) return group.getBoundingClientRect();
    const edge = (side, pick) => pick(...parts.map((part) => part[side]));
    const [left, top, right, bottom] = [edge('left', Math.min), edge('top', Math.min), edge('right', Math.max), edge('bottom', Math.max)];
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  };
  const absoluteRect = (element) => {
    // A file input is usually hidden behind a styled button: point at what the user sees.
    let shown = element;
    let rect = /^grp-/.test(element.getAttribute('data-fill-id') || '') ? answersRect(element) : shown.getBoundingClientRect();
    const least = element.type === 'file' ? 24 : 4;
    while (rect.width < least || rect.height < 4) {
      shown = shown.parentElement || (shown.getRootNode && shown.getRootNode().host);
      if (!shown) { rect = element.getBoundingClientRect(); break; }
      rect = shown.getBoundingClientRect();
    }
    let view = element.ownerDocument?.defaultView;
    while (view?.frameElement) {
      const frameRect = view.frameElement.getBoundingClientRect();
      rect = { left: rect.left + frameRect.left, top: rect.top + frameRect.top,
        right: rect.right + frameRect.left, bottom: rect.bottom + frameRect.top,
        width: rect.width, height: rect.height };
      view = view.parent;
    }
    return rect;
  };
  const wrapField = (element) => new Proxy(element, {
    get(target, property, receiver) {
      if (property === 'getBoundingClientRect') return () => absoluteRect(target);
      const value = Reflect.get(target, property, target);
      if (property === '__cooltoReviewTarget') return target;
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  const findIn = (root, fillId) => {
    const found = Array.from(root.querySelectorAll('[data-fill-id]'))
      .find((element) => element.getAttribute('data-fill-id') === fillId);
    if (found) return wrapField(found);
    for (const host of root.querySelectorAll('*')) {
      const nested = host.shadowRoot && findIn(host.shadowRoot, fillId);
      if (nested) return nested;
    }
    for (const frame of root.querySelectorAll('iframe,frame')) {
      try {
        if (frame.contentDocument) {
          const nested = findIn(frame.contentDocument, fillId);
          if (nested) return nested;
        }
      } catch {}
    }
    return null;
  };
  const findField = (fillId) => findIn(document, fillId);
  const isCheckable = (record) => record.elementType === 'checkbox' || record.elementType === 'radio';
  const dispatchValueChange = (element) => {
    const view = element.ownerDocument?.defaultView || window;
    element.dispatchEvent(new view.Event('input', { bubbles: true }));
    element.dispatchEvent(new view.Event('change', { bubbles: true }));
  };
  /** An edit of its own, so that an editor with its own document follows. */
  const editText = (target, value) => {
    const page = target.ownerDocument;
    if (!page.createRange || !page.execCommand || !page.getSelection) return false;
    target.focus({ preventScroll: true });
    const range = page.createRange();
    range.selectNodeContents(target);
    page.getSelection().removeAllRanges();
    page.getSelection().addRange(range);
    // An editor that keeps its own document listens for this, which execCommand does not send.
    const Input = page.defaultView?.InputEvent;
    const taken = !!Input && !target.dispatchEvent(new Input('beforeinput', { bubbles: true, cancelable: true, composed: true,
      inputType: value ? 'insertText' : 'deleteContentBackward', data: value || null }));
    const done = taken || (value ? page.execCommand('insertText', false, value) : page.execCommand('delete'));
    target.blur();
    return done && (target.innerText || '').trim() === value.trim();
  };
  const writeValue = (record, value) => {
    const element = record.elementType === 'choice' ? null : findField(record.fillId);
    if (!element) return;
    const target = element.__cooltoReviewTarget || element;
    try {
      const view = target.ownerDocument?.defaultView || window;
      if (isCheckable(record)) {
        const checked = value === '选中';
        const isChecked = () => 'checked' in target ? target.checked : target.getAttribute('aria-checked') === 'true';
        // React and most components only notice a click.
        if (isChecked() !== checked && record.elementType !== 'radio') target.click();
        if (isChecked() === checked) return;
        const descriptor = Object.getOwnPropertyDescriptor(view.HTMLInputElement.prototype, 'checked');
        if (!('checked' in target)) return;
        if (descriptor && descriptor.set) descriptor.set.call(target, checked);
        else target.checked = checked;
      } else if (record.elementType === 'contenteditable' || target.isContentEditable) {
        if (editText(target, value)) return;
        target.textContent = value;
      } else {
        const isSelect = target.tagName === 'SELECT' ||
          target instanceof view.HTMLSelectElement;
        const prototype = target.tagName === 'TEXTAREA' ? view.HTMLTextAreaElement.prototype
          : isSelect ? view.HTMLSelectElement.prototype
          : view.HTMLInputElement.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');
        let nextValue = value;
        if (isSelect && value) {
          const option = Array.from(target.options).find((item) =>
            item.value === value || (item.textContent || '').trim() === value);
          nextValue = option ? option.value : value;
        }
        if (descriptor && descriptor.set) descriptor.set.call(target, nextValue);
        else target.value = nextValue;
      }
      dispatchValueChange(target);
    } catch { /* the page may have replaced the controlled field */ }
  };
  // An empty editor reads as a line break; writing that back would leave a new line behind.
  const restoreValue = (record) => writeValue(record, String(record.valueBefore || '').trim() ? record.valueBefore : '');
  const rejectValue = (record) => restoreValue(record);
  const rejectedText = (record) => ['choice', 'radio'].includes(record.elementType) ? COPY.rejectedByHand : COPY.rejected;
`;
