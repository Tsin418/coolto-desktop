import { SENSITIVE_NAME } from "./browser-accessibility-reader.js";
import { FIELD_FACTS_SCRIPT } from "./browser-field-facts-script.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";
import { FIELD_SEEN_SCRIPT } from "./browser-field-seen-script.js";

/**
 * Tags what a person can operate on the page with a stable data-fill-id and describes it: name,
 * answer, options, whether it is required, and the page's own complaint. Existing ids are kept.
 * 口令、一次性验证码、支付卡字段不返回当前值（也不回退为正文），避免交给模型或随会话持久化。
 */
export function buildTagElementsScript(maxElements: number): string {
  return `(() => {
  const sensitiveName = new RegExp(${JSON.stringify(SENSITIVE_NAME.source)}, ${JSON.stringify(SENSITIVE_NAME.flags)});
  const sensitiveAutocomplete = (token) => token === 'one-time-code' ||
    token === 'current-password' || token === 'new-password' || token.startsWith('cc-');
${FIELD_LABEL_SCRIPT}
${PLAIN_CONTROL_SCRIPT}
${FIELD_FACTS_SCRIPT}
${FIELD_SEEN_SCRIPT}
  if (!areFramesSeen(document.defaultView)) return [];
  // One field the page builds in an unexpected way must not lose the whole list.
  const fact = (read, otherwise) => { try { return read(); } catch (e) { return otherwise; } };
  const kindOf = (el) => {
    const tag = el.tagName;
    if (tag === 'INPUT') return 'input';
    if (tag === 'TEXTAREA') return 'textarea';
    if (tag === 'SELECT') return 'select';
    if (tag === 'BUTTON') return 'button';
    if (tag === 'A' && el.getAttribute('href')) return 'a';
    if (el.isContentEditable) return 'contenteditable';
    return 'other';
  };
  const inputTypeOf = (el) => {
    if (el.tagName === 'INPUT') return (el.getAttribute('type') || 'text').toLowerCase();
    if (el.tagName === 'TEXTAREA') return 'textarea';
    if (el.tagName === 'SELECT') return 'select';
    return undefined;
  };
  const isCheck = (el, type) => type === 'checkbox' || type === 'radio' ||
    ['checkbox', 'radio', 'switch'].includes(el.getAttribute('role'));
  const readValue = (el, type, isPlain) => {
    if (el.isContentEditable) return el.innerText;
    const list = el.getAttribute('role') === 'combobox' || el.hasAttribute('aria-haspopup');
    if (isPlain || list || ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) {
      return fact(() => shownValue(el), 'value' in el ? el.value : '');
    }
    return '';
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
  const taken = new Set();
  const ensureId = (el) => {
    const existing = el.getAttribute('data-fill-id');
    // A block the page copied for one more entry carries the ids of the block it was made from.
    if (existing && !taken.has(existing)) { taken.add(existing); return existing; }
    counter += 1;
    const id = 'fid-' + seed + '-' + counter;
    el.setAttribute('data-fill-id', id);
    return id;
  };

  const selector =
    'input, textarea, select, button, summary, a[href], [contenteditable=""], [contenteditable="true"], ' +
    '[draggable="true"], [data-drop-target], [role="option"], [role="row"], ' +
    '[role="listitem"], [role="treeitem"], [role="tab"], [role="button"], [role="link"], ' +
    '[role="combobox"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="gridcell"]';
  const describe = (el, isPlain) => {
    const type = inputTypeOf(el);
    const name = fact(() => fieldLabel(el), null);
    const label = name || (isPlain && !floatingLayer(el) ? plainName(el) : '');
    // A field whose name cannot be read may be a password: its value stays on the page.
    const masked = typedValueField(el, type) && (name === null || isSensitiveField(el, label));
    const text = masked ? '' : (el.tagName === 'SELECT' ? '' : el.innerText || el.textContent || '').replace(/\\s+/g, ' ').trim();
    const group = fact(() => answerGroup(el), null);
    const field = isPlain ? !floatingLayer(el) : typedValueField(el, type) || isCheck(el, type) ||
      type === 'file' || el.getAttribute('role') === 'combobox' || el.hasAttribute('aria-haspopup');
    const summary = {
      fillId: ensureId(el), elementType: kindOf(el),
      label: (label || text || '').slice(0, 200),
      role: (el.getAttribute('role') || '').slice(0, 80),
      text: (group ? askedBy(group) : isCheck(el, type) && fact(() => choiceQuestion(el), '') || text).slice(0, 300),
      placeholder: (el.getAttribute('placeholder') || '').slice(0, 200),
      fieldName: ((el.getAttribute('name') || '') + ' ' + el.id).trim().slice(0, 200),
      required: field ? fact(() => isRequired(el), el.hasAttribute('required')) : false,
    };
    if (type) summary.inputType = type;
    if (group) return { ...summary, ...(isPlain ? { label: text.slice(0, 200) } : {}),
      checked: isPicked(el), required: fact(() => isRequired(group), false) };
    if (!field) {
      if (el.tagName === 'INPUT' && el.value) summary.currentValue = String(el.value).slice(0, 500);
      return summary;
    }
    if (isCheck(el, type)) summary.checked = 'checked' in el ? !!el.checked : el.getAttribute('aria-checked') === 'true';
    const value = masked || isCheck(el, type) ? '' : String(readValue(el, type, isPlain) || '').slice(0, 500);
    if (value) summary.currentValue = value;
    if (el.readOnly) summary.readOnly = true;
    if (el.tagName === 'SELECT') {
      const options = Array.from(el.options || []).filter((item) => !item.disabled).map((item) => labelText(item.textContent)).filter(Boolean);
      summary.options = options.slice(0, 40).map((item) => item.slice(0, 80));
      if (options.length > 40) summary.optionCount = options.length;
    }
    const section = fact(() => sectionOf(el), '');
    if (section) summary.section = section;
    const hint = fact(() => pointedAt(el, 'aria-describedby'), '');
    if (hint && !isPrompt(hint) && hint !== summary.placeholder) summary.hint = hint.slice(0, 160);
    const problem = masked ? '' : fact(() => problemOf(el), '');
    if (problem) summary.problem = problem;
    return summary;
  };
  const found = [];
  const visit = (root) => {
    const plain = Array.from(root.querySelectorAll('div,span,li,td,p,a')).filter(isPlainControl);
    for (const el of [...root.querySelectorAll(selector), ...plain]) {
      const type = inputTypeOf(el);
      // The real file input is almost always hidden behind a styled "Attach" button.
      if (type === 'hidden' || (type !== 'file' && !fact(() => isVisible(el) && !isUnseen(el), true))) continue;
      if (el.isContentEditable && !isTopEditable(el)) continue;
      const isPlain = plain.includes(el);
      // Fields before links and plain elements, so the limit never cuts a field off.
      const rank = isPlain ? 2 : ['A', 'SUMMARY'].includes(el.tagName) || ['row', 'listitem', 'gridcell', 'link'].includes(el.getAttribute('role')) ? 1 : 0;
      found.push({ el, isPlain, rank });
    }
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) visit(el.shadowRoot);
  };
  visit(document);
  // The visible half of a field that is already listed by its keyboard half.
  const triggers = new Set(found.filter(({ el }) => fact(() => isKeyboardField(el) && isClipped(el), false)).map(({ el }) => visibleTrigger(el)));
  // Likewise the drawn box around a native radio or checkbox: one answer is listed once, under its own name.
  const listed = new Set(found.map(({ el }) => el));
  for (const { el } of found) {
    if (el.tagName === 'INPUT' || !['checkbox', 'radio', 'switch'].includes(el.getAttribute('role'))) continue;
    const inner = el.querySelectorAll('input[type="checkbox"],input[type="radio"]');
    if (inner.length === 1 && listed.has(inner[0])) triggers.add(el);
  }
  for (let at = found.length - 1; at >= 0; at -= 1) if (triggers.has(found[at].el)) found.splice(at, 1);
  const kept = new Set([0, 1, 2].flatMap((rank) => found.filter((item) => item.rank === rank)).slice(0, ${maxElements}));
  return found.filter((item) => kept.has(item)).map((item) => describe(item.el, item.isPlain));
})();`;
}
