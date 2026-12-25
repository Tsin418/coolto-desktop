import { buildClickHintScript } from "./browser-click-hint-script.js";
import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { FIELD_WRITE_SCRIPTS } from "./browser-fill-script.js";
import { PRESS_SCRIPT } from "./browser-press-script.js";
import { SEEN_SCRIPT } from "./browser-seen-script.js";

/**
 * B3: 写原语注入脚本（select/click/scroll）；文本与勾选见 browser-fill-script、browser-check-script。
 * 每段脚本严格自包含，参数经 JSON.stringify 转义避免注入。返回 { ok, reason? }。
 */

function q(value: string): string {
  return JSON.stringify(value);
}

/** Native lists only; a list the page draws itself is picked by browser-list-picker. */
export function buildSelectScript(
  fillId: string, value: string, { label, judged }: { label?: string | undefined; judged?: string | undefined } = {},
): string {
  return `(async () => {
  ${FIELD_WRITE_SCRIPTS}
  ${SEEN_SCRIPT}
  const el = findEl(${q(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found' };
  if (el.tagName !== 'SELECT') return { ok: false, reason: 'not_select' };
  if (el.disabled) return { ok: false, reason: 'element_disabled' };
  const same = (text) => labelText(String(text || '').normalize('NFKC')).toLowerCase();
  const wanted = ${q(value)};
  const options = Array.from(el.options).filter((item) => !item.disabled);
  const target = options.find((item) => item.value === wanted) || options.find((item) => same(item.textContent) === same(wanted));
  if (!target) return { ok: false, reason: 'option_not_found',
    options: options.map((item) => labelText(item.textContent)).filter(Boolean).slice(0, 60) };
  const known = ${JSON.stringify(label ?? null)};
  if (known !== null && nameKey(fieldLabel(el).slice(0, 200)) !== nameKey(known)) return { ok: false, reason: 'changed' };
  const entry = labelText(target.textContent);
  if (entry && entry !== ${JSON.stringify(judged ?? null)}) return { ok: false, reason: 'judge_entry', entry };
  const before = el.selectedOptions[0];
  const valueBefore = before ? labelText(before.textContent) || before.value : '';
  const fields = fieldsIn(el.ownerDocument).length;
  enterField(el);
  const set = nativeSetter(viewOf(el).HTMLSelectElement.prototype, 'value');
  if (set) set.call(el, target.value); else el.value = target.value;
  if (el.selectedOptions[0] !== target) target.selected = true;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  leaveField(el);
  await pause(60);
  const now = findEl(${q(fillId)}) || el;
  return {
    ok: true, elementType: 'select', label: fieldLabel(now).slice(0, 200), valueBefore: valueBefore.slice(0, 500),
    valueAfter: shownValue(now).slice(0, 500), problem: problemOf(now),
    newFields: Math.max(0, fieldsIn(now.ownerDocument).length - fields),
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
export function buildClickScript(fillId: string, mode: "read" | "click", written: readonly string[] = [], seen?: string): string {
  if (mode === "read") return buildClickHintScript(fillId, written);
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${PRESS_SCRIPT}
  ${SEEN_SCRIPT}
  const el = findEl(${q(fillId)});
  if (!el) return { ok: false, reason: 'element_not_found', clicked: false };
  const ownRole = String(el.getAttribute('role') || '').toLowerCase();
  const ownInteractive = ['button','link','option','row','listitem','treeitem','tab']
    .includes(ownRole) || ['BUTTON','A','INPUT','SELECT','TEXTAREA'].includes(el.tagName);
  const target = ownInteractive ? el : (el.closest && el.closest(
    '[role="option"],[role="row"],[role="listitem"],[role="treeitem"],[role="tab"]')) || innermost(el);
  if (target.disabled) return { ok: false, reason: 'element_disabled', clicked: false };
  const seen = ${JSON.stringify(seen ?? null)};
  const judged = target.contains(el) ? target : el;
  const isChanged = () => seen !== null && seenOf(judged) !== seen;
  if (isChanged()) return { ok: false, reason: 'changed', clicked: false };
  try {
    pointAt(target);
    // Some buttons say something else once the mouse is on them.
    if (target.isConnected && isChanged()) return { ok: false, reason: 'changed', clicked: false };
    if (target.isConnected) asOwn(target, () => target.click());
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: (e && e.message) || 'click_failed' };
  }
})();`;
}
