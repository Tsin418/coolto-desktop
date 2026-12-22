import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";

/**
 * B3: 写原语注入脚本（fill/select/setChecked/click/scroll）。
 * 每段脚本严格自包含，参数经 JSON.stringify 转义避免注入。返回 { ok, reason? }。
 * 处理 React/Vue 受控组件：用原生 prototype setter 绕过 value 劫持后派发 input/change。
 */

function q(value: string): string {
  return JSON.stringify(value);
}

export function buildFillScript(fillId: string, value: string): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  const el = findEl(${q(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found' };
  const readLabel = () => {
    if (el.id) {
      const l = document.querySelector('label[for="' + el.id + '"]');
      if (l && l.innerText) return l.innerText.trim();
    }
    const wrap = el.closest && el.closest('label');
    if (wrap && wrap.innerText) return wrap.innerText.trim();
    return el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
  };
  if (el.isContentEditable) {
    if (el.getAttribute('aria-disabled') === 'true')
      return { ok: false, reason: 'element_disabled' };
    try {
      const valueBefore = typeof el.innerText === 'string' ? el.innerText : '';
      const label = readLabel();
      el.focus();
      // 全选原内容后用 insertText 覆盖：保留纯文本、触发框架监听（beforeinput/input）。
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      let inserted = false;
      try {
        inserted = document.execCommand('insertText', false, ${q(value)});
      } catch (e) { inserted = false; }
      if (!inserted || el.innerText === valueBefore) {
        // 降级：直接写 textContent 并派发 input 事件。
        el.textContent = ${q(value)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
      el.blur();
      return {
        ok: true,
        valueBefore: valueBefore.slice(0, 500),
        valueAfter: ${q(value)}.slice(0, 500),
        label: (label || '').slice(0, 200),
        elementType: 'contenteditable',
      };
    } catch (e) {
      return { ok: false, reason: (e && e.message) || 'fill_failed' };
    }
  }
  const tag = el.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA')
    return { ok: false, reason: 'not_text_input' };
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (type === 'password')
    return { ok: false, reason: 'password_forbidden' };
  if (type === 'file')
    return { ok: false, reason: 'file_input_use_upload_tool' };
  if (el.disabled)
    return { ok: false, reason: 'element_disabled' };
  try {
    const valueBefore = typeof el.value === 'string' ? el.value : '';
    const label = readLabel();
    el.focus();
    setInputValue(el, ${q(value)});
    el.blur();
    return {
      ok: true,
      valueBefore: valueBefore.slice(0, 500),
      valueAfter: ${q(value)}.slice(0, 500),
      label: (label || '').slice(0, 200),
      elementType: tag === 'TEXTAREA' ? 'textarea' : 'input',
    };
  } catch (e) {
    return { ok: false, reason: (e && e.message) || 'fill_failed' };
  }
})();`;
}

export function buildSelectScript(fillId: string, value: string): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  const el = findEl(${q(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found' };
  if (el.tagName !== 'SELECT') return { ok: false, reason: 'not_select' };
  if (el.disabled) return { ok: false, reason: 'element_disabled' };
  const options = Array.from(el.options);
  const target = options.find((o) => o.value === ${q(value)})
    || options.find((o) => (o.textContent || '').trim() === ${q(value)});
  if (!target) return { ok: false, reason: 'option_not_found' };
  const valueBefore = typeof el.value === 'string' ? el.value : '';
  const labelBefore = (function () {
    const opt = options.find((o) => o.value === valueBefore);
    return opt ? (opt.textContent || valueBefore) : valueBefore;
  })();
  const set = nativeSetter(viewOf(el).HTMLSelectElement.prototype, 'value');
  if (set) set.call(el, target.value); else el.value = target.value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  const label = (function () {
    if (el.id) {
      const l = document.querySelector('label[for="' + el.id + '"]');
      if (l && l.innerText) return l.innerText.trim();
    }
    return el.getAttribute('aria-label') || '';
  })();
  return {
    ok: true,
    valueBefore: (labelBefore || '').slice(0, 500),
    valueAfter: (target.textContent || target.value || '').slice(0, 500),
    label: (label || '').slice(0, 200),
    elementType: 'select',
  };
})();`;
}

export function buildSetCheckedScript(fillId: string, checked: boolean): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  const el = findEl(${q(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found' };
  if (el.tagName !== 'INPUT') return { ok: false, reason: 'not_input' };
  const type = (el.getAttribute('type') || '').toLowerCase();
  if (type !== 'checkbox' && type !== 'radio')
    return { ok: false, reason: 'not_checkable' };
  if (el.disabled) return { ok: false, reason: 'element_disabled' };
  const wasChecked = !!el.checked;
  const set = nativeSetter(viewOf(el).HTMLInputElement.prototype, 'checked');
  if (set) set.call(el, ${checked ? "true" : "false"});
  else el.checked = ${checked ? "true" : "false"};
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  const label = (function () {
    if (el.id) {
      const l = document.querySelector('label[for="' + el.id + '"]');
      if (l && l.innerText) return l.innerText.trim();
    }
    const wrap = el.closest && el.closest('label');
    if (wrap && wrap.innerText) return wrap.innerText.trim();
    return el.getAttribute('aria-label') || '';
  })();
  return {
    ok: true,
    valueBefore: wasChecked ? '选中' : '未选中',
    valueAfter: ${checked ? "'选中'" : "'未选中'"},
    label: (label || '').slice(0, 200),
    elementType: type,
  };
})();`;
}

export function buildScrollScript(fillId: string): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  const el = findEl(${q(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found' };
  try {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e && e.message) || 'scroll_failed' };
  }
})();`;
}

/**
 * click 分两阶段：
 *  - mode === 'read'  返回目标元素属性给主进程判定
 *  - mode === 'click' 执行点击
 * 拆开保证「是否为提交按钮」的策略在主进程（可测），不埋在注入脚本里。
 */
export function buildClickScript(fillId: string, mode: "read" | "click"): string {
  if (mode === "read") {
    return `(() => {
    ${ELEMENT_HELPERS_SCRIPT}
    const el = findEl(${q(fillId)});
    if (!el) return null;
    const ownRole = String(el.getAttribute('role') || '').toLowerCase();
    const ownInteractive = ['button','link','option','row','listitem','treeitem','tab']
      .includes(ownRole) || ['BUTTON','A','INPUT','SELECT','TEXTAREA'].includes(el.tagName);
    const target = ownInteractive ? el : (el.closest && el.closest(
      '[role="option"],[role="row"],[role="listitem"],[role="treeitem"],[role="tab"]')) || el;
    const text = (target.innerText || target.textContent || '').trim().slice(0, 200);
    const value = ('value' in target ? String(target.value || '') : '').slice(0, 200);
    // type 取规范化后的 .type：<button> 缺省/非法 type 即 submit；form owner 含 form="id" 关联。
    const typed = (target.tagName === 'BUTTON' || target.tagName === 'INPUT') && typeof target.type === 'string';
    return {
      tagName: target.tagName,
      type: typed ? target.type : target.getAttribute('type'),
      typeAttribute: target.getAttribute('type'),
      role: target.getAttribute('role'),
      ariaLabel: target.getAttribute('aria-label') || '',
      text,
      value,
      name: target.getAttribute('name') || '',
      id: target.id || '',
      testId: target.getAttribute('data-testid') || '',
      title: target.getAttribute('title') || '',
      href: target.href || '',
      className: String(target.className || ''),
      download: target.hasAttribute('download'),
      inForm: !!((typed && target.form) || (target.closest && target.closest('form'))),
    };
  })();`;
  }
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  const el = findEl(${q(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found', clicked: false };
  const ownRole = String(el.getAttribute('role') || '').toLowerCase();
  const ownInteractive = ['button','link','option','row','listitem','treeitem','tab']
    .includes(ownRole) || ['BUTTON','A','INPUT','SELECT','TEXTAREA'].includes(el.tagName);
  const target = ownInteractive ? el : (el.closest && el.closest(
    '[role="option"],[role="row"],[role="listitem"],[role="treeitem"],[role="tab"]')) || el;
  if (target.disabled) return { ok: false, reason: 'element_disabled', clicked: false };
  try {
    target.click();
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e && e.message) || 'click_failed' };
  }
})();`;
}
