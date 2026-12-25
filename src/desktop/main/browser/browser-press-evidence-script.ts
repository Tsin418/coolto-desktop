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

  const choice = (el) => {
    const label = el.closest('label');
    const ticks = (item) => !!item && (isChoice(item) || ['checkbox', 'switch'].includes(roleOf(item)));
    const box = ticks(el) ? el : label ? [label.control, label.querySelector('[role="radio"],[role="checkbox"],[role="switch"]')].find(ticks) : null;
    const own = roleOf(el);
    if (box && roleOf(box) !== 'radio') return { part: 'choice', asked: [read(() => choiceQuestion(box), ''), read(() => fieldLabel(box), ''), nameOf(box)].join(' ') };
    if (!box && !['option', 'menuitemradio', 'menuitemcheckbox', 'treeitem'].includes(own)) return null;
    const group = el.closest('[role="radiogroup"],[role="listbox"],[role="tree"],[role="menu"],[role="group"]') || up(el);
    if (!box && !group.matches('[role]') || group.querySelectorAll('[role="' + (box ? 'radio' : own) + '"]').length < 2 && own !== 'option') return null;
    return { part: 'choice', asked: [box ? read(() => choiceQuestion(box), '') : '', nameOf(group)].join(' ') };
  };
  /** Yes and No, cards and tags that answer the question above them. */
  const answer = (el) => {
    const group = chain(el, 2).map((at) => read(() => answerGroup(at), null)).find(Boolean);
    if (group) return { part: 'answer', asked: askedBy(group) };
    const row = rowOf(el);
    const texts = row.map(textOf);
    if (row.length < 2 || row.length > 40 || !asLong(texts, 40) || !row.every((item) => !item.querySelector('input,textarea,select,a[href]') && styleOf(item).cursor === 'pointer' || item.tagName === 'BUTTON')) return null;
    if (row.some(isButton) && !isAnswerKind(cardKind(row[0]))) return null;
    const asked = askedBy(up(row[0]));
    return asked && !asksToAct(asked) ? { part: 'answer', asked, mates: texts } : null;
  };
  /** An entry of what a field has opened. */
  const entry = (el, field) => {
    const layer = floatingLayer(el);
    if (!field || !layer || field === el || layer === floatingLayer(field) || isButton(el)) return null;
    const listed = rowOf(el).length > 1 || ['listbox', 'menu', 'tree', 'grid'].includes(roleOf(layer)) || standsIn(el, 'dropdown|options?|suggest(?:ions?)?|select|cascader|picker|menu', 6);
    return listed ? { part: 'entry', asked: nameOf(field), mates: rowOf(el).map(textOf).slice(0, 40) } : null;
  };
  const DAY = /^(?:\\d{1,2}[日月]?|(?:19|20)\\d{2}年?|[一二三四五六七八九十]{1,2}月|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?)$/i;
  const day = (el) => {
    if (!DAY.test(textOf(el))) return null;
    const isCalendar = (box) => new Set(Array.from(box.querySelectorAll('*')).filter((item) => !item.children.length && DAY.test(textOf(item))).map(textOf)).size >= 9;
    return chain(up(el), 5).some(isCalendar) ? { part: 'day' } : null;
  };
  const page = (el) => /^\\d{1,4}$/.test(textOf(el)) && (standsIn(el, 'pagination|pager|paging|page-?numbers?', 5) || !!el.closest('[aria-label*="pagination" i]')) ? { part: 'page' } : null;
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
    const says = isButton(el) ? '' : around.cardOf(el);
    return says ? { part: 'card', asked: says } : null;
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
    const title = popup && [popup.getAttribute('aria-label'), textOf(popup.querySelector('h1,h2,h3,h4,h5,[class*="title" i],[class*="header" i]'))].find(Boolean);
    return {
      part: found.part || '', asked: String(found.asked || '').slice(0, 300), mates: found.mates || [],
      picks: read(() => !!layer && layer.querySelectorAll(PICKS).length > 1, false),
      title: String(title || '').slice(0, 80),
      typed: read(() => popup ? fieldsIn(popup).filter((item) => isTyped(item) && isVisible(item)).length : 0, 0),
      closes: read(() => closes(el, popup), false), filters: read(() => around.amongFilters(el), false),
    };
  };
  })();`;
