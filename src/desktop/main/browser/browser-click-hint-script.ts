import { ELEMENT_HELPERS_SCRIPT } from "./browser-element-scripts.js";
import { DRAWING_SCRIPT } from "./browser-arrow-icon.js";
import { EVIDENCE_SCRIPT } from "./browser-press-evidence-script.js";
import { SEEN_SCRIPT } from "./browser-seen-script.js";
import { STEP_SCRIPT } from "./browser-step-script.js";

/** One of several alike elements of a form, or anything inside a label or a group of choices. */
const ANSWER_SCRIPT = `
  const isAnswer = (el) => {
    if (el.closest && el.closest('label,[role="radiogroup"],[role="listbox"]')) return true;
    const parent = el.parentElement;
    if (!parent || ['BUTTON', 'A'].includes(el.tagName) || el.getAttribute('role') === 'button') return false;
    const alike = Array.from(parent.children || []).filter((item) => item.tagName === el.tagName &&
      String(item.className || '') === String(el.className || ''));
    // Beside "Back" it is a step of the page.
    if (alike.some((item) => /^(?:返回|上一步|取消|关闭|稍后(?:再说)?|back|previous|cancel|close|not now)$/i.test(String(item.innerText || '').trim()))) return false;
    return alike.length > 1 && !!el.closest('form');
  };`;

/** Everything that says what a button does: its words, its other names, its icon and its component. */
const NAMES_SCRIPT = `
  const fact = (read, otherwise) => { try { return read(); } catch (e) { return otherwise; } };
  const attr = (el, name) => String(el.getAttribute(name) || '');
  const all = (el) => fact(() => Array.from(el.querySelectorAll('*')).slice(0, 60), []);
  const rootOf = (el) => fact(() => el.getRootNode(), null);
  const up = (el) => el.assignedSlot || el.parentElement || (rootOf(el) || {}).host || null;
  /** Words inside a web component, or handed into one, are not part of innerText. */
  const deepWords = (node) => node.nodeType === 3 ? String(node.nodeValue || '')
    : ['STYLE', 'SCRIPT'].includes(node.tagName) ? ''
    : Array.from(node.tagName === 'SLOT' && node.assignedNodes({ flatten: true }).length
      ? node.assignedNodes({ flatten: true }) : (node.shadowRoot || node).childNodes).map(deepWords).join(' ');
  const wordsOf = (el) => {
    const component = fact(() => !!el.shadowRoot || all(el).some((item) => item.shadowRoot || item.tagName === 'SLOT'), false);
    return (el.innerText || el.textContent || '') + (component ? ' ' + fact(() => deepWords(el), '') : '');
  };
  const hasWords = (text) => /[\\p{L}\\p{N}]/u.test(text);
  const drawnBy = (el) => ['::before', '::after'].map((part) => fact(() => {
    const drawn = /^"([^"]*)"$/.exec(el.ownerDocument.defaultView.getComputedStyle(el, part).content);
    return drawn ? drawn[1] : '';
  }, ''));
  /** The component this is the only button of; its attributes name the button. */
  const hostOf = (el) => fact(() => {
    const root = rootOf(el);
    return root && root.host && root.querySelectorAll('button,a,input,[role="button"]').length === 1 ? root.host : null;
  }, null);
  const saysOf = (el, words) => fact(() => {
    const host = hostOf(el);
    const labelled = attr(el, 'aria-labelledby').split(/\\s+/).filter(Boolean).map((id) =>
      (rootOf(el).getElementById && rootOf(el).getElementById(id)) || el.ownerDocument.getElementById(id));
    const parts = hasWords(words) ? [] : all(el).flatMap((item) => [
      attr(item, 'aria-label'), attr(item, 'alt'), attr(item, 'title'),
      item.tagName.toLowerCase() === 'title' ? item.textContent : '', ...drawnBy(item),
    ]);
    return [
      ...labelled.map((item) => item ? wordsOf(item) : ''), turned(el, words), ...drawnBy(el), attr(el, 'alt'), attr(el, 'aria-description'),
      ...['data-tooltip', 'data-title', 'data-original-title', 'data-tip', 'tooltip'].map((name) => attr(el, name)),
      ...(host ? ['label', 'aria-label', 'title', 'text', 'value'].map((name) => attr(host, name)) : []), ...parts,
    ].map((item) => String(item || '').trim().slice(0, 200)).filter(hasWords);
  }, []);
  const fileOf = (address) => /^data:/i.test(address) ? '' : address.split(/[?#]/)[0].split('/').pop() || '';
  const pictureOf = (item) => fact(() => {
    const drawn = /url\\("?([^")]+)"?\\)/.exec(item.ownerDocument.defaultView.getComputedStyle(item).backgroundImage);
    return drawn ? drawn[1] : '';
  }, '');
  /** Text the page shows from right to left although it is not written that way. */
  const turned = (el, words) => fact(() => {
    const style = el.ownerDocument.defaultView.getComputedStyle(el);
    return style.direction === 'rtl' && /override/.test(style.unicodeBidi) ? Array.from(words.trim()).reverse().join('') : '';
  }, '');
  /** For a button that shows only an icon, the name of the icon. */
  const iconOf = (el, words) => hasWords(words) ? '' : fact(() => [el, ...all(el)].flatMap((item) => [
    attr(item, 'class'), attr(item, 'href') || attr(item, 'xlink:href'), attr(item, 'data-icon'), attr(item, 'data-test-icon'),
    item === el ? '' : attr(item, 'data-testid'), item.tagName === 'IMG' ? fileOf(attr(item, 'src')) : '', fileOf(pictureOf(item)),
  ].filter((name, at) => item !== el || at === 0 || at > 4)).filter(Boolean).join(' ').slice(0, 600), '');
  /** A small window that asks before something is done; its "OK" alone says nothing. */
  const DIALOG = '[role="dialog"],[role="alertdialog"],dialog,[aria-modal="true"],' +
    '[class*="dialog" i],[class*="modal" i],[class*="popup" i],[class*="popconfirm" i],[class*="confirm" i]';
  const questionOf = (el) => fact(() => {
    let text = '';
    for (let at = up(el); at; at = up(at)) {
      if (!at.matches || !at.matches(DIALOG)) continue;
      const words = wordsOf(at).trim();
      if (words.length <= 300) text = [attr(at, 'aria-label'), attr(at, 'title'), words].join(' ');
    }
    return text.slice(0, 500);
  }, '');`;

/** The question right above a pair of buttons, where the page asks without a window. */
const ASKS_SCRIPT = `
  const asksOf = (el) => fact(() => {
    const own = wordsOf(el).trim();
    for (let at = up(el), depth = 0; at && depth < 4 && at.tagName !== 'BODY'; at = up(at), depth += 1) {
      const words = wordsOf(at).replace(/\\s+/g, ' ').trim();
      if (words.length > 160) return '';
      if (own.length <= 12 && /[?？吗]/.test(words)) return words;
    }
    return '';
  }, '');`;

const DESCRIBED_SCRIPT = `
  const describedOf = (el) => fact(() => attr(el, 'aria-describedby').split(/\\s+/).filter(Boolean)
    .map((id) => el.ownerDocument.getElementById(id)).map((node) => node ? String(node.textContent) : '').join(' ').trim().slice(0, 200), '');`;

const DESCRIBE_SCRIPT = `
  /** Code written on the element for any part of a click, and on what stands around it: the same click reaches that too. */
  const ON = ['onclick', 'onmousedown', 'onmouseup', 'onpointerdown', 'onpointerup', 'ontouchstart', 'ontouchend'];
  const codeOf = (target, isAlone) => fact(() => {
    const found = [/^\\s*javascript:/i.test(attr(target, 'href')) ? attr(target, 'href') : ''];
    for (let at = target, depth = 0; at && at.tagName !== 'BODY' && depth < (isAlone ? 1 : 8); at = up(at), depth += 1) found.push(...ON.map((name) => attr(at, name)));
    return found.filter(Boolean).join(' ').trim().slice(0, 800);
  }, '');
  const describe = (target, keepWords) => {
    const words = keepWords ? wordsOf(target).trim() : '';
    const choice = target.tagName === 'INPUT' && ['checkbox', 'radio'].includes(target.type);
    const text = choice ? fact(() => Array.from(target.labels || []).map(wordsOf).join(' ').trim(), '') : words;
    const value = ('value' in target ? String(target.value || '') : '').slice(0, 200);
    // type 取规范化后的 .type：<button> 缺省/非法 type 即 submit；form owner 含 form="id" 关联。
    const typed = (target.tagName === 'BUTTON' || target.tagName === 'INPUT') && typeof target.type === 'string';
    const host = keepWords ? hostOf(target) : null;
    return {
      tagName: target.tagName,
      type: typed ? target.type : target.getAttribute('type'),
      typeAttribute: host && attr(host, 'type') === 'submit' ? 'submit' : target.getAttribute('type'),
      role: target.getAttribute('role'),
      ariaLabel: target.getAttribute('aria-label') || '',
      text: text.slice(0, 200),
      value,
      name: target.getAttribute('name') || '',
      id: target.id || '',
      testId: target.getAttribute('data-testid') || '',
      title: target.getAttribute('title') || '',
      href: target.href || '',
      leaves: target.tagName === 'A' && /^https?:/.test(target.href || '') &&
        String(target.href).split('#')[0] !== String(target.ownerDocument.URL).split('#')[0],
      className: String(target.className || ''),
      download: target.hasAttribute('download'),
      inForm: !!((typed && target.form) || (target.closest && target.closest('form'))),
      isAnswer: isAnswer(target),
      says: keepWords ? saysOf(target, words) : [],
      icon: keepWords && ['BUTTON', 'A'].includes(target.tagName) || attr(target, 'role') === 'button' ? iconOf(target, words + value) : '',
      painted: keepWords && !hasWords(words + value) && (target.tagName === 'CANVAS' || !!target.querySelector('canvas')),
      opensList: attr(target, 'role') === 'combobox' || attr(target, 'aria-haspopup') === 'listbox',
      code: codeOf(target, !keepWords || isAnswer(target)),
      drawing: keepWords && !hasWords(words + value) ? drawingOf(target) : [],
    };
  };
  const isPressed = (el) => ['BUTTON', 'A', 'SUMMARY'].includes(el.tagName) ||
    ['button', 'link', 'menuitem'].includes(attr(el, 'role').toLowerCase());
  const reactsToClicks = (el) => !el.querySelector('input,textarea,select') && (el.hasAttribute('onclick') ||
    el.ownerDocument.defaultView.getComputedStyle(el).cursor === 'pointer');
  /** What else a click here reaches: the button around it, or the one its label belongs to. */
  const reachedFrom = (target) => fact(() => {
    const found = [];
    const own = ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || isAnswer(target);
    let at = target;
    for (let depth = 0; at && depth < 12 && at.tagName !== 'BODY'; depth += 1, at = up(at)) {
      const control = at.tagName === 'LABEL' ? at.control : null;
      if (control && control !== target && (control.tagName === 'BUTTON' ||
        control.tagName === 'INPUT' && ['submit', 'image', 'button'].includes(control.type))) found.push(describe(control, true));
      if (at === target) continue;
      const length = wordsOf(at).trim().length;
      // A long text is a card or a page section, and says nothing about this one click.
      if (isPressed(at)) found.push(describe(at, at.tagName === 'BUTTON' || length <= 40));
      else if (!own && length <= 20 && reactsToClicks(at)) found.push(describe(at, true));
    }
    return found.slice(0, 6);
  }, []);`;

/**
 * What the host needs to judge a click before it happens. All of it is the page's own text.
 * `written`: fields filled in on this page. `open`: the field whose list or calendar was opened last.
 */
export function buildClickHintScript(fillId: string, written: readonly string[] = [], open: string | null = null): string {
  return `(() => {
  ${ELEMENT_HELPERS_SCRIPT}
  ${ANSWER_SCRIPT}
  ${NAMES_SCRIPT}
  ${ASKS_SCRIPT}
  ${DESCRIBED_SCRIPT}
  ${DESCRIBE_SCRIPT}
  ${STEP_SCRIPT}
  ${DRAWING_SCRIPT}
  ${SEEN_SCRIPT}
  ${EVIDENCE_SCRIPT}
  const el = findEl(${JSON.stringify(fillId)});
  if (!el) return null;
  const ownRole = String(el.getAttribute('role') || '').toLowerCase();
  const ownInteractive = ['button','link','option','row','listitem','treeitem','tab']
    .includes(ownRole) || ['BUTTON','A','INPUT','SELECT','TEXTAREA'].includes(el.tagName);
  const target = ownInteractive ? el : (el.closest && el.closest(
    '[role="option"],[role="row"],[role="listitem"],[role="treeitem"],[role="tab"]')) || el;
  return {
    ...describe(target, true),
    seen: seenOf(target),
    editedFields: Array.from(target.ownerDocument ? target.ownerDocument.querySelectorAll('input,textarea') : [])
      .filter((item) => !['hidden', 'checkbox', 'radio', 'button', 'submit', 'search'].includes(item.type) &&
        item.value && item.value !== item.defaultValue).length,
    question: questionOf(target),
    asks: [asksOf(target), describedOf(target)].filter(Boolean).join(' '),
    steps: around.steps(target, () => target.ownerDocument.body.innerText),
    beside: around.beside(target),
    place: around.place(target),
    around: around.questions(target, ${JSON.stringify(written)}.some((id) => { const field = findEl(id); return !field || !field.getClientRects().length; })),
    reaches: reachedFrom(target),
    evidence: fact(() => evidence(target, ${JSON.stringify(open)}), null),
  };
})();`;
}
