import { BESIDE_NAME_SCRIPT } from "./browser-beside-name-script.js";
import { CHOICE_QUESTION_SCRIPT } from "./browser-choice-question-script.js";

/**
 * How the page names a field, executed in the page. Many application forms (Moka, Beisen and
 * other component libraries) have no label element: the name is only text beside the field.
 */
export const FIELD_LABEL_SCRIPT = `
  const labelText = (value) => String(value || '').replace(/\\s+/g, ' ').trim();
  /** Parent element, stepping out of a web component into the page that uses it. */
  const up = (el) => el.parentElement || (el.getRootNode && el.getRootNode() || {}).host || null;
  /** What a person reads in an element, words handed into a web component included. */
  const seenText = (el) => {
    const slots = !el || !el.querySelectorAll ? [] : Array.from(el.querySelectorAll('slot'));
    const handed = slots.flatMap((slot) => slot.assignedNodes({ flatten: true }))
      .map((node) => node.nodeType === 3 ? node.nodeValue : node.innerText);
    return labelText([el && el.innerText, ...handed].filter(Boolean).join(' '));
  };
  const inside = (el, box) => {
    for (let at = el; at; at = up(at)) if (at === box) return true;
    return false;
  };
  const FIELDS = 'input:not([type="hidden"]),textarea,select,[role="combobox"],[contenteditable="true"]';
  const isUndrawn = (el) => !!el.ownerDocument.defaultView &&
    el.ownerDocument.defaultView.getComputedStyle(el).display === 'none';
  /** Inputs that only support a component: nobody can see or reach them. */
  const isDecoy = (el) => el.getAttribute('aria-hidden') === 'true' && el.getAttribute('tabindex') === '-1' &&
    !['checkbox', 'radio', 'file'].includes(el.type) ||
    // A plug-in hides the page's own list and draws another one beside it.
    el.tagName === 'SELECT' && isUndrawn(el);
  /** Web components of this page, listed once under every node that holds them: asking each of them each time takes minutes. */
  let hosts = null;
  const hostsIn = (box) => {
    if (!hosts) {
      hosts = new Map();
      const find = (root) => {
        for (const el of Array.from(root.querySelectorAll('*'))) {
          if (!el.shadowRoot) continue;
          for (let at = el; at; at = at.parentNode) { if (!hosts.has(at)) hosts.set(at, []); hosts.get(at).push(el); }
          find(el.shadowRoot);
        }
      };
      find(document);
    }
    return hosts.get(box) || [];
  };
  const fieldsIn = (box) => {
    const found = Array.from(box.querySelectorAll(FIELDS)).filter((item) => !isDecoy(item));
    for (const host of hostsIn(box)) if (host !== box) found.push(...fieldsIn(host.shadowRoot));
    return box.shadowRoot ? [...found, ...fieldsIn(box.shadowRoot)] : found;
  };
  const otherFields = (box, el, isOwn) =>
    fieldsIn(box).some((item) => !inside(el, item) && !inside(item, el) && !isOwn(item));
  const isOther = () => false;
  const isFloating = (el) => ['absolute', 'fixed'].includes(
    el.ownerDocument.defaultView.getComputedStyle(el).position);
  /** The text beside an element, from near to far, until another field begins. */
  const textsAround = (el, isOwn, own) => {
    const texts = [];
    // The element's own text and any menu or calendar open beside it do not name it.
    const ignored = [own];
    let box = up(el);
    for (let depth = 0; box && depth < 5; depth += 1, box = up(box)) {
      if (otherFields(box, el, isOwn)) break;
      for (const child of Array.from(box.children || [])) {
        if (!inside(el, child) && isFloating(child)) ignored.push(labelText(child.innerText));
      }
      const text = labelText(ignored.reduce((rest, part) => rest.replace(part, ''),
        labelText(box.innerText))).slice(0, 120);
      if (text && !texts.includes(text)) texts.push(text);
    }
    return texts;
  };
  const textAround = (el) => textsAround(el, isOther, labelText(el.innerText))[0] || '';
  const hasWords = (text) => /\\p{L}/u.test(text) && !/^[\\s,，、/|–-]*(?:or|and|to|或|或者|和|至|到)?[\\s,，、]*$/i.test(text);
  /** "Attach, Dropbox or paste" beside a file field: what it offers, not what it is called. */
  const isAction = (node) => {
    if (['BUTTON', 'A'].includes(node.tagName) || node.getAttribute('role') === 'button') return true;
    const buttons = Array.from(node.querySelectorAll('button,[role="button"]'));
    return buttons.length > 0 && !hasWords(buttons.reduce((rest, item) =>
      rest.replace(labelText(item.innerText), ''), labelText(node.innerText)));
  };
  /** What a component shows as chosen stands beside its input, but does not name it. */
  const isAnswer = (node) => ['listbox', 'list'].includes(node.getAttribute('role')) ||
    /(?:^|[-_\\s])(?:single|multi)[-_]?value|placeholder|chip|pill|selection-item|selected-item/i.test(String(node.className || '')) ||
    !!node.querySelector('[class*="selection-item"],[class*="selected-item"],[class*="multi-value"],.el-tag');
  const CHOICES = '[role="radio"],[role="checkbox"],[role="switch"]';
  /** The node that captions a field: the nearest text before it, also of a group such as "from - to". */
  const captionNode = (el, isOwn, skip = () => false) => {
    let child = el;
    for (let depth = 0; depth < 7; depth += 1) {
      const box = up(child);
      if (!box || box.tagName === 'BODY') return null;
      const isField = (node) => node.nodeType !== 3 && node.querySelectorAll &&
        ((node.matches && (node.matches(FIELDS) && !isDecoy(node) || node.matches(CHOICES))) ||
          fieldsIn(node).length > 0 || !!node.querySelector(CHOICES));
      // The top of a web component has its neighbours inside the component.
      const nodes = Array.from((child.parentNode || box).childNodes || box.children || []);
      for (let at = nodes.indexOf(child) - 1; at >= 0; at -= 1) {
        const node = nodes[at];
        if (typeof node === 'string' || node.nodeType === 3) {
          const text = labelText(typeof node === 'string' ? node : node.nodeValue);
          if (hasWords(text) && !skip(text)) return { text, node: box, bare: true };
        } else if (node.nodeType !== 8 && node.tagName !== 'STYLE' && node.tagName !== 'SCRIPT' && !isUndrawn(node) &&
            !isAction(node) && !isAnswer(node) && !isField(node) && !isFloating(node)) {
          const text = seenText(node);
          if (/^H[1-6]$/.test(node.tagName) && !(el.type === 'file' && hasWords(text))) return null;
          if (hasWords(text) && text.length <= 200 && !skip(text)) return { text, node };
        }
      }
      if (fieldsIn(box).filter((item) => !isOwn(item)).length > 3) return null;
      child = box;
    }
    return null;
  };
  /** "Drop a file here" tells how to answer and not what is asked. */
  const isFileHint = (text) => /^(?:or\\s|drop|drag|choose|select|click|browse|attach|max|accept|support|allowed|\\.?pdf|no file|拖|将|把|点击|单击|选择文件|支持|仅支持|格式|大小)/i.test(text);
  const nameNode = (el, isOwn = isOther) => captionNode(el, isOwn, el.type === 'file' ? isFileHint : isUnit);
  const captionOf = (el, isOwn = isOther) => {
    const found = nameNode(el, isOwn);
    return found ? found.text : '';
  };
  ${BESIDE_NAME_SCRIPT}
  const fieldCaption = (el) => {
    const type = el.tagName === 'INPUT' ? String(el.type || 'text').toLowerCase() : '';
    const field = type ? !['button', 'submit', 'reset', 'image', 'checkbox', 'radio'].includes(type)
      : ['TEXTAREA', 'SELECT'].includes(el.tagName) || el.getAttribute('role') === 'combobox' ||
        !!el.isContentEditable;
    if (!field) return '';
    // An editor that is a page of its own is named by what stands before its frame.
    const frame = el.tagName === 'BODY' && el.ownerDocument.defaultView.frameElement;
    if (frame) return captionOf(frame) || textAround(frame);
    const [head, after] = [headOf(el), wordsAfter(el)];
    return head || (after && !isUnit(after) ? after : labelText([captionOf(el), after].join(' ')) || textAround(el));
  };
  /** The words of the nodes an attribute points to, as aria-labelledby does. */
  const pointedAt = (el, attribute) => {
    const root = el.getRootNode ? el.getRootNode() : el.ownerDocument;
    const byId = (id) => (root.getElementById && root.getElementById(id)) ||
      (el.ownerDocument.getElementById && el.ownerDocument.getElementById(id));
    return (el.getAttribute(attribute) || '').split(/\\s+/).filter(Boolean)
      .map(byId).filter((node) => node && !inside(node, el)).map((node) => labelText(node.innerText)).filter(Boolean).join(' ');
  };
  const namedBy = (el) => pointedAt(el, 'aria-labelledby');
  ${CHOICE_QUESTION_SCRIPT}
  /** What a label says without the answers of a list or menu that stands inside it. */
  const labelWithout = (label, el) => {
    const text = seenText(label);
    if (!inside(el, label)) return text;
    const parts = [labelText(el.innerText), ...Array.from(label.querySelectorAll('*'))
      .filter((item) => !inside(el, item) && isFloating(item)).map((item) => labelText(item.innerText))];
    return labelText(parts.filter(Boolean).reduce((rest, part) => rest.replace(part, ''), text));
  };
  const labelNode = (el) => {
    const root = el.getRootNode ? el.getRootNode() : el.ownerDocument;
    const found = el.id && (root.querySelector ? root : el.ownerDocument)
      .querySelector('label[for="' + CSS.escape(el.id) + '"]');
    if (found && seenText(found)) return found;
    const wrap = el.closest && el.closest('label');
    return wrap && seenText(wrap) ? wrap : null;
  };
  const fieldLabel = (el) => {
    const label = labelNode(el);
    const text = label && labelWithout(label, el);
    const hint = el.type === 'file' && text && isFileHint(text) ? text : '';
    if (text && !hint) return text;
    const host = (el.getRootNode && el.getRootNode() || {}).host;
    const ownName = (item, names) => names.map((name) => labelText(item.getAttribute(name))).find(Boolean) || '';
    // Some components repeat the value as the tooltip.
    const title = el.tagName === 'BODY' || ownName(el, ['title']) === labelText(el.value) ? '' : ownName(el, ['title']);
    const aria = ownName(el, ['aria-label']);
    return namedBy(el) || (el.type === 'file' && isFileHint(aria) ? '' : aria) || drawnName(el) || title ||
      (host && !isChoice(el) && ownName(host, ['label', 'aria-label', 'title'])) ||
      fieldCaption(el) || choiceParts(el).option || hint || aria || '';
  };
`;

/** Selects, menus and calendars that a page builds from plain elements without any role. */
export const PLAIN_CONTROL_SCRIPT = `
  const floatingLayer = (from) => {
    const doc = from.ownerDocument;
    for (let at = from; at && at !== doc.body; at = up(at)) {
      if (['listbox', 'menu', 'grid', 'tree'].includes(at.getAttribute('role'))) return at;
      if (isFloating(at)) return at;
    }
    return null;
  };
  const isAddAction = (text) => text.length <= 30 && (/^[+＋\\s]*(?:继续)?(?:添加|新增|增加|再加|展开|编辑|add\\b|new\\b|edit\\b|show more)/i.test(text) ||
    // The usual buttons of a page, also where they are drawn from plain elements.
    /^(?:[上下]一[步页]|继续填写|保存(?:草稿)?|暂存|收起|查看(?:全部|更多|详情|完整).{0,10}|加载更多|搜索|筛选|至今|(?:回到|返回)顶部|换一[批换]|next(?: step)?|previous|back|view (?:all|more).{0,20}|load more|search|present|back to top|中文|简体中文|english(?: \\([a-z]{2}\\))?)[^\\p{L}\\p{N}]*$/iu.test(text));
  /** A plain element that reacts to clicks: an entry of an open layer, a captioned field, or "+ Add". */
  const isPlainControl = (el) => {
    if (!['DIV', 'SPAN', 'LI', 'TD', 'P', 'A'].includes(el.tagName) || el.getAttribute('href') || el.getAttribute('role') ||
        el.isContentEditable ||
        el.querySelector('input,textarea,select,button,a[href],[role]')) return false;
    const pointer = (item) => !!item &&
      el.ownerDocument.defaultView.getComputedStyle(item).cursor === 'pointer';
    if (!pointer(el) || (pointer(el.parentElement) && !el.hasAttribute('tabindex'))) return false;
    // What a web component draws inside a label or a button belongs to that, not to the reader.
    for (let at = up(el); at && !el.hasAttribute('tabindex'); at = at.assignedSlot || up(at)) {
      if (at.tagName === 'LABEL' || at.tagName === 'BUTTON') return false;
    }
    // A box around a web component's field: the field is listed by itself.
    if (fieldsIn(el).length) return false;
    const own = labelText(el.innerText);
    // An arrow alone is named by its tooltip.
    const text = hasWords(own) ? own : labelText(el.getAttribute('title') || el.getAttribute('aria-label')) || own;
    return text.length <= 60 && (floatingLayer(el) ? !!text : isAddAction(text) || !!textAround(el));
  };
`;
