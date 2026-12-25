import { FIELD_FACTS_SCRIPT } from "./browser-field-facts-script.js";
import { FIELD_LABEL_SCRIPT, PLAIN_CONTROL_SCRIPT } from "./browser-field-label-script.js";

/**
 * What the page itself shows an element to be: an answer among others, a field that opens, a day, a
 * tab, one of several jobs. `evidence(el, openFieldId)` runs in the page and needs ELEMENT_HELPERS_SCRIPT
 * and STEP_SCRIPT. It only collects facts; `safeClick` judges them.
 */
export const EVIDENCE_SCRIPT = `
  const evidence = (() => {
  ${FIELD_LABEL_SCRIPT}
  ${PLAIN_CONTROL_SCRIPT}
  ${FIELD_FACTS_SCRIPT}
  const read = (what, otherwise) => { try { return what(); } catch (e) { return otherwise; } };
  const textOf = (el) => labelText(el && el.innerText);
  const roleOf = (el) => String(el.getAttribute('role') || '').toLowerCase();
  const kindsOf = (el) => String(el.getAttribute('class') || '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  const wordly = (words) => new RegExp('(?:^|[-_\\\\s])(?:' + words + ')(?:$|[-_\\\\s])');
  const isButton = (el) => ['BUTTON', 'A'].includes(el.tagName) || roleOf(el) === 'button';
  const chain = (el, most) => { const all = []; for (let at = el; at && at.tagName !== 'BODY' && all.length <= most; at = up(at)) all.push(at); return all; };
  const standsIn = (el, words, most = 3) => chain(el, most).some((at) => wordly(words).test(kindsOf(at)));
  const alike = (el) => up(el) ? Array.from(up(el).children).filter((item) => item.tagName === el.tagName && cardKind(item) === cardKind(el) && isSeen(item)) : [];
  /** The row of alike elements this one, or the box around its words, belongs to. */
  const rowOf = (el) => chain(el, 2).map(alike).find((row) => row.length > 1) || [];
  const nameOf = (el) => read(() => labelText(el.getAttribute('aria-label')) || namedBy(el) || captionOf(el), '');
  const asLong = (texts, most) => texts.every((text) => text && text.length <= most);

  /** Text beside this one, and the heading of its part of the page: "工作经历", "王经理（HR）". */
  const nearOf = (el) => {
    const own = textOf(el);
    const beside = chain(up(el), 3).map(textOf).find((text) => text.length > own.length + 1) || textOf(el.previousElementSibling);
    const head = chain(up(el), 4).map((box) => box.querySelector('h1,h2,h3,h4,h5,legend,[role="heading"]')).find(Boolean);
    return [beside.length <= 160 ? beside.replace(own, ' ').trim() : '', head ? textOf(head).slice(0, 60) : ''].filter(Boolean).join('\\n');
  };
  const TALK = 'chat|im|conversations?|dialogue|messages|(?:msg|message)-?(?:list|panel|box|window|pane|area|thread)|chat-?(?:box|room|window|panel)|quick-?(?:repl(?:y|ies)|chat)|session-list';
  const writesTo = (box) => [box, ...box.querySelectorAll('textarea,input,[contenteditable="true"]')].some((item) => ['placeholder', 'aria-label', 'data-placeholder'].some((name) => WRITES_TO.test(item.getAttribute(name) || '')));
  /** Among what two people write each other: what is chosen there is said there. */
  const inChat = (el) => chain(el, 8).some((at) => wordly(TALK).test(kindsOf(at)) || roleOf(at) === 'log' || /聊天|对话|会话|\\b(?:chat|conversation)\\b/i.test(at.getAttribute('aria-label') || '')) ||
    chain(up(el), 4).some(writesTo) ||
    // What is suggested stands between the messages and the box to write in. A chat that floats over the page is another matter.
    chain(el, 3).flatMap((at) => [at.previousElementSibling, at.nextElementSibling]).some((at) => at && !isFloating(at) && (roleOf(at) === 'log' || writesTo(at)));
  const GOES_OUT = /投递|提交|发送|申请|下一步|继续|确[定认]|保存|预约|\\b(?:submit|send|apply|next|continue|confirm|save|book)\\b/i;
  const sendsElsewhere = (el, popup) => Array.from((popup || el.ownerDocument.body).querySelectorAll('button,input[type="submit"],input[type="button"],[role="button"],a[class*="btn" i],a[class*="button" i]'))
    .some((item) => item !== el && !item.contains(el) && isSeen(item) && GOES_OUT.test(textOf(item) || String(item.value || '')));
  const choice = (el) => {
    const label = el.closest('label');
    const ticks = (item) => !!item && (isChoice(item) || ['checkbox', 'switch'].includes(roleOf(item)));
    const box = ticks(el) ? el : label ? [label.control, label.querySelector('[role="radio"],[role="checkbox"],[role="switch"]')].find(ticks) : null;
    const own = roleOf(el);
    if (box && roleOf(box) !== 'radio') return { part: 'choice', alone: box.type === 'radio' ? '' : standsAlone(box), asked: [read(() => choiceQuestion(box), ''), read(() => fieldLabel(box), ''), nameOf(box)].join(' ') };
    if (!box && !['option', 'menuitemradio', 'menuitemcheckbox', 'treeitem'].includes(own)) return null;
    const group = el.closest('[role="radiogroup"],[role="listbox"],[role="tree"],[role="menu"],[role="group"]') || up(el);
    if (!box && !group.matches('[role]') || group.querySelectorAll('[role="' + (box ? 'radio' : own) + '"]').length < 2 && own !== 'option' && !(own === 'treeitem' && el.hasAttribute('aria-expanded'))) return null;
    return { part: 'choice', asked: [box ? read(() => choiceQuestion(box), '') : '', nameOf(group)].join(' ') };
  };
  /** One of several ticks answers a question they share. A switch never does. */
  const standsAlone = (box) => {
    if (roleOf(box) === 'switch') return 'switch';
    const near = box.closest('fieldset,[role="group"],ul,ol') || chain(up(box), 3).at(-1);
    return near && near.querySelectorAll('input[type="checkbox"],[role="checkbox"]').length > 1 ? '' : 'tick';
  };
  /** "3天", "8-10K", "1-3年" are answers, also where each is a plain button. */
  const AMOUNT = /^\\d[\\d.,-~–至到]*\\s*(?:天|日|周|个?月|年|小时|人|次|岁|分|元|万|k|days?|weeks?|months?|years?|hours?)(?:以[上下内]|及以上|\\/[天周月年])?$/i;
  /** Yes and No, cards and tags that answer the question above them. */
  const answer = (el) => {
    const group = chain(el, 2).map((at) => read(() => answerGroup(at), null)).find(Boolean);
    if (group) return { part: 'answer', asked: askedBy(group) };
    const row = rowOf(el);
    const texts = row.map(textOf);
    if (row.length < 2 || row.length > 40 || !asLong(texts, 40) || !row.every((item) => !item.querySelector('input,textarea,select,a[href]') && styleOf(item).cursor === 'pointer' || item.tagName === 'BUTTON')) return null;
    const isDrawn = isAnswerKind(cardKind(row[0])) || row.every((item) => item.hasAttribute('aria-pressed')) || texts.every((text) => AMOUNT.test(text));
    if (row.some(isButton) && !isDrawn) return null;
    // The question can stand in the same box, before the first answer.
    const asked = askedBy(up(row[0])) || (isDrawn ? captionOf(row[0]) : '');
    return asked && !asksToAct(asked) ? { part: 'answer', asked, mates: texts } : null;
  };
  const panelOf = (el) => chain(el, 5).find((at) => wordly('picker|cascader|action-?sheet|select-?panel').test(kindsOf(at))) || null;
  /** An entry of what a field, or a button such as "选择城市", has opened. */
  const entry = (el, field) => {
    const layer = floatingLayer(el) || around.popupOf(el) || panelOf(el);
    if (!field || !layer || field === el || layer === floatingLayer(field) || layer.contains(field) || isButton(el)) return null;
    const listed = rowOf(el).length > 1 || ['listbox', 'menu', 'tree', 'grid'].includes(roleOf(layer)) || standsIn(el, 'dropdown|options?|suggest(?:ions?)?|select|cascader|picker|menu', 6);
    return listed ? { part: 'entry', asked: nameOf(field) || textOf(field), mates: rowOf(el).map(textOf).slice(0, 40) } : null;
  };
  const DAY = /^(?:\\d{1,2}[日月]?|(?:19|20)\\d{2}年?|[一二三四五六七八九十]{1,2}月|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?)$/i;
  const day = (el) => {
    if (!DAY.test(textOf(el))) return null;
    const isCalendar = (box) => new Set(Array.from(box.querySelectorAll('*')).filter((item) => !item.children.length && DAY.test(textOf(item))).map(textOf)).size >= 9;
    return chain(up(el), 5).some(isCalendar) ? { part: 'day' } : null;
  };
  const isPager = (el) => chain(up(el), 5).some((at) => (/pagination|pager/.test(kindsOf(at)) || /pagination/i.test(at.getAttribute('aria-label') || '')) &&
    Array.from(at.querySelectorAll('*')).filter((item) => !item.children.length && /^\\d{1,4}$/.test(textOf(item))).length > 0);
  const page = (el) => /^[‹›«»<>＜＞]$/.test(textOf(el)) && isPager(el) || /^\\d{1,4}$/.test(textOf(el)) && (standsIn(el, 'pagination|pager|paging|page-?numbers?', 5) || !!el.closest('[aria-label*="pagination" i]')) ? { part: 'page' } : null;
  const isOpenOne = (el) => isPicked(el) || ['aria-selected', 'aria-current'].some((name) => /^(?:true|page|location)$/.test(el.getAttribute(name) || ''));
  const tab = (el) => {
    const list = el.closest('[role="tablist"]');
    if (list && el.closest('[role="tab"]')) {
      const tabs = Array.from(list.querySelectorAll('[role="tab"]'));
      return tabs.length > 1 && tabs.filter(isOpenOne).length === 1 ? { part: 'tab' } : null;
    }
    const row = rowOf(el);
    const inBar = standsIn(el, 'tabs?|nav|navbar|menu|anchors?|segmented|catalog(?:ue)?|toc|sidebar', 5) || !!el.closest('nav,[role="navigation"]');
    return inBar && row.length <= 20 && asLong(row.map(textOf), 24) && row.filter(isOpenOne).length === 1 ? { part: 'tab' } : null;
  };
  /** The part of the page it says to open is there, and hidden as long as it is closed. */
  const fold = (el) => {
    const head = el.closest('summary,[aria-expanded]');
    if (!head || head.hasAttribute('aria-haspopup') || roleOf(head) === 'combobox') return null;
    const root = el.getRootNode();
    // A heading or a question that opens says so itself.
    const says = textOf(head);
    if (head.tagName !== 'SUMMARY' && !head.hasAttribute('aria-controls') && says.length <= 60 &&
      (head.closest('h1,h2,h3,h4,h5,h6,dt,[role="heading"]') || /[?？]$/.test(says) || standsIn(head, 'accordion|collapse|faq', 4))) return { part: 'fold' };
    const inside = head.tagName === 'SUMMARY' ? head.parentElement : root.getElementById && root.getElementById(head.getAttribute('aria-controls') || '-');
    const isOpen = head.tagName === 'SUMMARY' ? inside.open : head.getAttribute('aria-expanded') === 'true';
    if (!inside || inside.contains(head) !== (head.tagName === 'SUMMARY') || String(inside.textContent || '').trim().length < 2) return null;
    return head.tagName === 'SUMMARY' || (inside.getClientRects().length > 0 && inside.offsetHeight > 0) === isOpen ? { part: 'fold' } : null;
  };
  const isTyped = (el) => ['TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable ||
    el.tagName === 'INPUT' && !['button', 'submit', 'image', 'reset', 'checkbox', 'radio', 'file'].includes(el.type);
  /** Something that opens a list or a calendar, or takes what is typed. */
  const field = (el) => {
    if (isTyped(el) || roleOf(el) === 'combobox') return { part: 'field', asked: nameOf(el) };
    const popup = el.getAttribute('aria-haspopup');
    const label = labelNode(el);
    const asked = label ? textOf(label) : nameOf(el);
    const opens = !!popup && popup !== 'menu' && popup !== 'false' || isPrompt(textOf(el)) && !!textOf(el);
    const looks = !isButton(el) && (standsIn(el, 'select(?:or|ion)?|picker|cascader|combo(?:box)?|dropdown|chosen|date(?:picker)?|trigger', 3) || chain(el, 2).some((at) => !!at.querySelector('input[readonly]')));
    return asked && (opens || looks) ? { part: 'field', asked } : null;
  };
  const filter = (el) => rowOf(el).length > 1 && standsIn(el, 'filters?|sort(?:er|ing)?|conditions?|facets?|screen(?:ing)?', 5) && around.amongFilters(el) ? { part: 'filter' } : null;
  const card = (el) => {
    const leads = roleOf(el) === 'link' || el.tagName === 'A' && /^#./.test(el.getAttribute('href') || '') ||
      !isButton(el) && standsIn(el, '(?:job|position|post|vacancy|career)s?-?(?:card|item|cell|box|row)', 1);
    const says = isButton(el) && !leads ? '' : around.cardOf(el) || (leads && textOf(el).length <= 120 ? textOf(el) : '');
    return says ? { part: 'card', asked: says } : null;
  };

  /** The same small button in every row: closing one of them may take the row away. */
  const inEveryRow = (el) => {
    const line = el.closest('li,tr,[role="row"],[role="listitem"]');
    return !!line && alike(line).filter((item) => Array.from(item.querySelectorAll(el.tagName)).some((other) => textOf(other) === textOf(el))).length > 1;
  };
  const PICKS = '[role="option"],[role="radio"],[role="checkbox"],[role="gridcell"],[role="treeitem"],input[type="radio"],input[type="checkbox"],select,td,li';
  const LEAVES_WITH = /^(?:(?:保存|暂存|确[定认]|提交|完成|投递|申请|发送|添加|选择|更新)(?:$|[\\s\\S]{0,8}$)|(?:save|ok|confirm|done|submit|apply|send|add|select|update|continue|next)\\b)/i;
  const SIGN = /^[×✕✖╳xX]$/;
  /** Whether "Cancel" or "×" here closes something, and does not take something back. */
  const closes = (el, popup) => {
    if (SIGN.test(textOf(el))) return !!popup && Array.from(popup.querySelectorAll('button,a,i,span,div')).filter((item) => !item.children.length && SIGN.test(textOf(item))).length === 1 && !el.closest('li,tr,[class*="tag" i],[class*="chip" i]');
    if (popup) return true;
    const mates = chain(up(el), 1).flatMap((box) => Array.from(box.querySelectorAll('button,a,[role="button"],input[type="button"],input[type="submit"]'))).filter((item) => item !== el);
    if (mates.length < 6 && mates.some((item) => LEAVES_WITH.test(textOf(item) || String(item.value || '')))) return true;
    // In a list it may withdraw what the row is about.
    return !el.closest('li,tr,[class*="item" i],[class*="card" i]') && fieldsIn(el.ownerDocument.body).some((item) => isTyped(item) && item.type !== 'search' && isVisible(item));
  };
  return (el, openId) => {
    const popup = read(() => around.popupOf(el), null);
    const layer = popup || read(() => floatingLayer(el), null);
    const open = openId ? findEl(openId) : null;
    const found = [() => choice(el), () => day(el), () => page(el), () => entry(el, open), () => answer(el), () => tab(el), () => filter(el), () => fold(el), () => field(el), () => card(el)]
      .reduce((known, look) => known || read(look, null), null) || {};
    const panel = popup || panelOf(el);
    const title = panel && [panel.getAttribute('aria-label'), textOf(panel.querySelector('h1,h2,h3,h4,h5,[class*="title" i],[class*="header" i]')),
      // Between "取消" and "确认" a picker says what is picked.
      ...(popup ? [] : Array.from(up(el).children).filter((item) => !isButton(item)).map(textOf))].find(Boolean);
    return {
      part: found.part || '', asked: String(found.asked || '').slice(0, 300), mates: found.mates || [],
      picks: read(() => !!layer && layer.querySelectorAll(PICKS).length > 1, false),
      title: String(title || '').slice(0, 80),
      typed: read(() => popup ? fieldsIn(popup).filter((item) => isTyped(item) && isVisible(item)).length : 0, 0),
      closes: read(() => closes(el, popup), false), filters: read(() => around.amongFilters(el), false),
      alone: found.alone || '', chat: read(() => inChat(el), false), sends: read(() => sendsElsewhere(el, popup), false), near: read(() => nearOf(el), ''), rows: read(() => inEveryRow(el), false),
    };
  };
  })();`;
