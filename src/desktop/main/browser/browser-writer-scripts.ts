import { SENSITIVE_NAME } from "./browser-accessibility-reader.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";

/**
 * B3: tagElements 注入脚本构造。
 * 给可操作元素（input/textarea/select/button/a）注入 data-fill-id，
 * 返回带稳定 id 的元素摘要。跳过隐藏字段与不可见元素。
 * 已有 data-fill-id 的元素保留原 id，保证跨调用稳定。
 * 口令、一次性验证码、支付卡字段不返回当前值（也不回退为正文），避免交给模型或随会话持久化。
 */
export function buildTagElementsScript(maxElements: number): string {
  return `(() => {
  const sensitiveName = new RegExp(${JSON.stringify(SENSITIVE_NAME.source)}, ${JSON.stringify(SENSITIVE_NAME.flags)});
  const sensitiveAutocomplete = (token) => token === 'one-time-code' ||
    token === 'current-password' || token === 'new-password' || token.startsWith('cc-');
${FIELD_LABEL_SCRIPT}
${PLAIN_CONTROL_SCRIPT}
  const isVisible = (el) => {
    const view = el.ownerDocument.defaultView;
    if (!view || !(el instanceof view.HTMLElement)) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    return true;
  };
  const kindOf = (el) => {
    const tag = el.tagName;
    if (tag === 'INPUT') return 'input';
    if (tag === 'TEXTAREA') return 'textarea';
    if (tag === 'SELECT') return 'select';
    if (tag === 'BUTTON') return 'button';
    if (tag === 'A') return 'a';
    if (el.isContentEditable) return 'contenteditable';
    return 'other';
  };
  const inputTypeOf = (el) => {
    if (el.tagName === 'INPUT') return (el.getAttribute('type') || 'text').toLowerCase();
    if (el.tagName === 'TEXTAREA') return 'textarea';
    if (el.tagName === 'SELECT') return 'select';
    return undefined;
  };
  const readValue = (el) => {
    if ('value' in el) {
      const v = el.value;
      if (typeof v === 'string') return v.slice(0, 500);
    }
    if (el.isContentEditable) {
      const t = el.innerText;
      if (typeof t === 'string') return t.slice(0, 500);
    }
    if (el.getAttribute && el.getAttribute('aria-checked'))
      return el.getAttribute('aria-checked');
    return undefined;
  };
  // 按钮类 input 的 value 是可见文案、勾选框的 value 是固定值，二者都不是用户输入。
  const typedValueField = (el, type) => el.isContentEditable ||
    el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' &&
    !['button', 'submit', 'reset', 'image', 'checkbox', 'radio'].includes(type));
  const isSensitiveField = (el, label) => {
    if (el.tagName === 'INPUT' && String(el.type || '').toLowerCase() === 'password') return true;
    const tokens = (el.getAttribute('autocomplete') || '').toLowerCase().split(/\\s+/);
    if (tokens.some(sensitiveAutocomplete)) return true;
    return [label, el.getAttribute('name'), el.id, el.getAttribute('placeholder'),
      el.getAttribute('aria-label')].some((name) => !!name && sensitiveName.test(name));
  };
  // 只收顶层 contenteditable：自身可编辑但最近的可编辑祖先就是自己，
  // 避免 Gmail 等嵌套 contenteditable 产生一堆重复 fillId。
  const isTopEditable = (el) => {
    if (!el.isContentEditable) return false;
    const parent = el.parentElement && el.parentElement.closest
      ? el.parentElement.closest('[contenteditable=""],[contenteditable="true"]')
      : null;
    return !parent;
  };

  let counter = 0;
  const seed = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const ensureId = (el) => {
    const existing = el.getAttribute('data-fill-id');
    if (existing) return existing;
    counter += 1;
    const id = 'fid-' + seed + '-' + counter;
    el.setAttribute('data-fill-id', id);
    return id;
  };

  const selector =
    'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], ' +
    '[draggable="true"], [data-drop-target], [role="option"], [role="row"], ' +
    '[role="listitem"], [role="treeitem"], [role="tab"], [role="button"], [role="link"], ' +
    '[role="combobox"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="gridcell"]';
  const out = [];
  const visit = (root) => {
    // Plain elements come last, so they never push a real field out of the limit.
    const plain = Array.from(root.querySelectorAll('div,span,li,td')).filter(isPlainControl);
    for (const el of [...root.querySelectorAll(selector), ...plain]) {
      if (out.length >= ${maxElements}) return;
      const type = inputTypeOf(el);
      // The real file input is almost always hidden behind a styled "Attach" button.
      if (type === 'hidden' || (!isVisible(el) && type !== 'file')) continue;
      if (el.isContentEditable && !isTopEditable(el)) continue;
      const label = fieldLabel(el) || (plain.includes(el) && !floatingLayer(el) ? textAround(el) : '');
      const masked = typedValueField(el, type) && isSensitiveField(el, label);
      const text = masked ? '' : (el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
      const summary = {
        fillId: ensureId(el), elementType: kindOf(el),
        label: (label || text || '').slice(0, 200),
        role: (el.getAttribute('role') || '').slice(0, 80),
        text: (text || choiceQuestion(el)).slice(0, 300),
        placeholder: (el.getAttribute('placeholder') || '').slice(0, 200),
        fieldName: ((el.getAttribute('name') || '') + ' ' + el.id).trim().slice(0, 200),
        required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true',
      };
      if (type) summary.inputType = type;
      const currentValue = masked ? undefined : readValue(el);
      if (currentValue !== undefined && currentValue !== '') summary.currentValue = currentValue;
      out.push(summary);
    }
    for (const el of root.querySelectorAll('*')) {
      if (out.length >= ${maxElements}) return;
      if (el.shadowRoot) visit(el.shadowRoot);
    }
  };
  visit(document);
  return out;
})();`;
}
