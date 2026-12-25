import { FIELD_WRITE_SCRIPTS, TYPE_SCRIPT } from "./browser-fill-script.js";

/** One entry of an open list; `column` counts the lists of a cascading select. */
export interface PageListEntry { id: string; text: string; column: number; disabled: boolean; chosen?: boolean }
export interface PageListView {
  ok: boolean;
  reason?: string;
  open: boolean;
  entries: PageListEntry[];
  /** The list answers to typing, in the field or in a search box of its own. */
  searchable: boolean;
  /** More entries appear when the list is scrolled. */
  scrollable: boolean;
  /** After a press: whether the component answered to it at all. */
  reacted?: boolean;
  shown: string;
  before: string;
  label: string;
}

const STATE = "__coolto_agent_list";

/** Finds the list, menu or panel that belongs to a field, wherever the page has put it. */
export const LAYER_SCRIPT = `
  const deepAll = (root, selector) => {
    const found = Array.from(root.querySelectorAll(selector));
    for (const nested of roots(root)) found.push(...deepAll(nested, selector));
    return found;
  };
  const isLayer = (el) => isFloating(el) || ['listbox', 'menu', 'grid', 'tree'].includes(el.getAttribute('role')) ||
    // Suggestions that push the page down instead of floating over it say so in their class.
    /(?:^|[-_\\s])(?:dropdown|suggest(?:ions?)?|autocomplete|typeahead|results)(?:$|[-_\\s])/i.test(String(el.getAttribute('class') || ''));
  const layersNow = (field) => deepAll(document, '*').filter((el) => el.tagName !== 'INPUT' && isLayer(el) &&
    isSeen(el) && !inside(field, el) && !el.hasAttribute('data-coolto-agent-target'));
  const outermost = (layer, field) => {
    let best = layer;
    for (let at = layer; at && at.tagName !== 'BODY' && !inside(field, at); at = up(at)) if (isFloating(at)) best = at;
    return best;
  };
  const layerOf = (state) => {
    const { field, baseline } = state;
    const root = field.getRootNode();
    const owner = field.closest('[aria-controls],[aria-owns]') || field;
    for (const id of ((owner.getAttribute('aria-controls') || '') + ' ' + (owner.getAttribute('aria-owns') || '')).split(' ')) {
      const node = id && ((root.getElementById && root.getElementById(id)) || field.ownerDocument.getElementById(id));
      const layer = node && !inside(field, node) && outermost(node, field);
      if (layer && isSeen(layer)) return layer;
    }
    const place = field.getBoundingClientRect();
    const away = (el) => { const r = el.getBoundingClientRect(); return Math.abs(r.top - place.bottom) + Math.abs(r.left - place.left); };
    const fresh = layersNow(field).filter((el) => !baseline.has(el)).map((el) => outermost(el, field))
      .filter((el) => !baseline.has(el) && (labelText(el.innerText) || el.querySelector('input')));
    return [...new Set(fresh)].sort((a, b) => away(a) - away(b))[0] || null;
  };
  const until = async (test, tries = 12, ms = 50) => {
    for (let at = 0; at < tries; at += 1) { const value = test(); if (value) return value; await pause(ms); }
    return test();
  };
  const isEditable = (el) => el.tagName === 'INPUT' && !el.readOnly && !el.disabled &&
    !['button', 'checkbox', 'radio', 'submit'].includes(el.type) && el.getAttribute('role') !== 'button';
  const openLayer = async (state, trigger) => {
    if (layerOf(state)) return layerOf(state);
    const open = [...state.baseline];
    press(trigger || state.field);
    const layer = await until(() => layerOf(state));
    // The list was open already, so the press closed it.
    const closed = open.filter((el) => !el.isConnected || !isSeen(el));
    if (layer || !closed.length) return layer;
    // What the press closed counts as new when it comes back.
    closed.forEach((el) => state.baseline.delete(el));
    press(trigger || state.field);
    return until(() => layerOf(state));
  };
`;

const LIST_SCRIPT = `
  const STATE = ${JSON.stringify(STATE)};
  const textOf = (el) => seenText(el) || labelText(el.getAttribute('aria-label')) || labelText(el.getAttribute('title'));
  const topOf = (el) => Math.round(el.getBoundingClientRect().top);
  /** Entries by role; without roles, the rows the layer is made of. */
  // "Loading" and "nothing found" are not answers: waiting goes on past them.
  const NOTICE = /^(?:(?:loading|searching)(?: (?:more|for )?(?:results?|options?))?|please wait|(?:start typing|type to|type at least)\\b.*|no (?:results?|options?|locations?|match(?:es)?|data)(?: (?:found|available|for .*))?|(?:正在)?(?:加载|搜索)中?|暂无(?:数据|结果|内容|选项|记录|匹配.*)|(?:无|没有)(?:找到)?(?:匹配|结果|数据|选项|相关).*)(?:[.!。！]\\s*(?:please|try|请)\\b.*)?[\\s.…。!！]*$/i;
  const entriesOf = (layer) => {
    const usable = (items) => items.filter((el) => isSeen(el) && textOf(el) && !NOTICE.test(textOf(el)));
    const answers = '[role="option"],[role^="menuitem"],[role="treeitem"]';
    // What a web component shows in a slot of this box is not among its descendants.
    const handed = Array.from(layer.querySelectorAll('slot')).flatMap((slot) => slot.assignedElements({ flatten: true }))
      .flatMap((item) => [...(item.matches(answers) ? [item] : []), ...deepAll(item, answers),
        ...(item.shadowRoot ? deepAll(item.shadowRoot, answers) : [])]);
    const byRole = usable([...new Set([...deepAll(layer, answers), ...handed])]);
    if (byRole.length) return byRole;
    const items = usable(deepAll(layer, 'li')).filter((el) => !el.querySelector('li'));
    if (items.length) return items;
    const rows = (box) => {
      const parts = usable(Array.from(box.children)).filter((el) => !fieldsIn(el).length && el.tagName !== 'INPUT');
      if (!parts.length) return box === layer ? [] : [box];
      if (parts.length === 1) return rows(parts[0]);
      return new Set(parts.map(topOf)).size < 2 && box !== layer ? (parts.every(isAnswerCard) ? parts : [box]) : parts.flatMap((part) => {
        const inner = usable(Array.from(part.children));
        return inner.length > 1 && (new Set(inner.map(topOf)).size > 1 || inner.every(isAnswerCard)) ? rows(part) : [part];
      });
    };
    return rows(layer);
  };
  const scrollerOf = (layer) => [layer, ...deepAll(layer, '*')].find((el) =>
    el.scrollHeight > el.clientHeight + 8 && el.clientHeight > 40 && /auto|scroll/.test(styleOf(el).overflowY));
  const searchBox = (state, layer) => isEditable(state.field) ? state.field
    : layer && deepAll(layer, 'input').find((el) => isEditable(el) && isSeen(el)) || null;
  /** The texts the field shows, one by one: chips and a written list of choices. */
  const partsOf = (field) => {
    let box = field;
    for (let depth = 0; depth < 3 && up(box) && !otherFields(up(box), field, isOther); depth += 1) box = up(box);
    return [...[box, ...deepAll(box, '*')].filter((el) => !el.children.length && isSeen(el)).map(textOf),
      ...shownValue(field).split(/[,，、;；|]/)].map(labelText);
  };
  /** Clicking an entry that is marked and already shown would take it out again. */
  const isChosen = (state, el) => state.parts.includes(textOf(el)) && (el.getAttribute('aria-selected') === 'true' ||
    el.getAttribute('aria-checked') === 'true' || /(?:^|[-_\\s])(?:selected|checked)(?:$|\\s)/.test(String(el.className || '')));
  // A button may show a flag or an icon only; its title then says what it holds.
  const shownOf = (field) => shownValue(field) || (field.tagName === 'BUTTON' ? labelText(field.getAttribute('title')) : '');
  const viewList = (state) => {
    const layer = layerOf(state);
    const entries = layer ? entriesOf(layer) : [];
    const columns = [];
    window.__coolto_agent_count = window.__coolto_agent_count || 0;
    return {
      ok: true, open: !!layer, searchable: !!searchBox(state, layer), scrollable: !!layer && !!scrollerOf(layer),
      shown: shownOf(state.field), before: state.before, label: state.label,
      entries: entries.map((el) => {
        // Levels stand side by side, whatever they are made of.
        const left = Math.round(el.getBoundingClientRect().left / 8);
        if (!columns.includes(left)) columns.push(left);
        if (!el.getAttribute('data-fill-id')) {
          window.__coolto_agent_count += 1;
          el.setAttribute('data-fill-id', 'opt-' + Date.now().toString(36) + '-' + window.__coolto_agent_count);
        }
        return { id: el.getAttribute('data-fill-id'), text: textOf(el).slice(0, 200), column: columns.indexOf(left),
          chosen: isChosen(state, el),
          disabled: el.getAttribute('aria-disabled') === 'true' || /(?:^|[-_\\s])disabled(?:$|\\s)/.test(String(el.className || '')) };
      }),
    };
  };
  const signature = (state) => { const layer = layerOf(state); return layer ? entriesOf(layer).map(textOf).join('|') : ''; };
`;

function listScript(body: string): string {
  return `(async () => {
  ${FIELD_WRITE_SCRIPTS}
  ${TYPE_SCRIPT}
  ${LAYER_SCRIPT}
  ${LIST_SCRIPT}
  const fail = (reason) => ({ ok: false, reason, open: false, entries: [], searchable: false, scrollable: false, shown: '', before: '', label: '' });
  try { ${body} } catch (e) { return fail((e && e.message) || 'list_failed'); }
})();`;
}

const RESUME = "const state = window[STATE]; if (!state || !state.field.isConnected) return fail('element_not_found');";

export interface ListTrigger { ok: boolean; reason?: string; id: string; isTextInput: boolean }

/** What has to be clicked to open the list. The host judges it before anything is pressed. */
export const buildListTriggerScript = (fillId: string): string => listScript(`
  const field = findEl(${JSON.stringify(fillId)});
  if (!field) return fail('element_not_found');
  const trigger = isClipped(field) ? visibleTrigger(field) || field : field;
  if (!trigger.getAttribute('data-fill-id')) trigger.setAttribute('data-fill-id', 'opt-' + Date.now().toString(36) + '-open');
  return { ok: true, id: trigger.getAttribute('data-fill-id'), isTextInput: trigger === field && field.tagName === 'INPUT' &&
    !['button', 'submit', 'image', 'reset'].includes(field.type) };`);

export const buildOpenListScript = (fillId: string, triggerId: string): string => listScript(`
  const field = findEl(${JSON.stringify(fillId)});
  if (!field) return fail('element_not_found');
  if (field.disabled || field.getAttribute('aria-disabled') === 'true') return fail('element_disabled');
  const state = { field, baseline: new Set(layersNow(field)), before: shownOf(field), text: field.value,
    label: (fieldLabel(field) || field.getAttribute('placeholder') || plainName(field)).slice(0, 200) };
  state.parts = partsOf(field);
  window[STATE] = state;
  await openLayer(state, findEl(${JSON.stringify(triggerId)}));
  // A list that is still being loaded shows up empty first.
  await until(() => !layerOf(state) || entriesOf(layerOf(state)).length > 0, 10);
  return viewList(state);`);

/** Types into the search field and waits until the answer has settled. */
export const buildSearchListScript = (query: string): string => listScript(`${RESUME}
  const box = searchBox(state, layerOf(state));
  if (!box) return viewList(state);
  const before = signature(state);
  if (box === state.field) state.typed = true;
  await typeText(box, ${JSON.stringify(query)});
  let last = null; let steady = 0;
  for (let at = 0; at < 25; at += 1) {
    await pause(100);
    const now = signature(state);
    steady = now === last ? steady + 1 : 0;
    last = now;
    if (steady >= 2 && now && (now !== before || at > 6) && at > 3) break;
  }
  return viewList(state);`);

export const buildScrollListScript = (toStart: boolean): string => listScript(`${RESUME}
  const layer = layerOf(state);
  const scroller = layer && scrollerOf(layer);
  if (!scroller) return { ...viewList(state), scrollable: false };
  const from = scroller.scrollTop;
  scroller.scrollTop = ${toStart ? "0" : "from + scroller.clientHeight * 0.8"};
  const moved = scroller.scrollTop !== from;
  // A window behind another one draws no frames and so sends no scroll events.
  if (moved) scroller.dispatchEvent(new Event('scroll'));
  await pause(60);
  return { ...viewList(state), scrollable: moved };`);

/** Presses one entry, but only while it still says what the host has checked. */
export const buildPressEntryScript = (entryId: string, text: string): string => listScript(`${RESUME}
  const entry = findEl(${JSON.stringify(entryId)});
  if (!entry || textOf(entry).slice(0, 200) !== ${JSON.stringify(text)}) return fail('list_changed');
  const mark = () => [signature(state), shownOf(state.field), !!layerOf(state), entry.isConnected &&
    [entry, ...entry.querySelectorAll('*')].map((el) => (el.getAttribute('aria-selected') || '') + (el.getAttribute('aria-checked') || '') +
      /selected|checked/.test(String(el.className || '')) + !!el.checked).join()].join('|');
  const before = mark();
  state.pressed = true;
  press(innermost(entry));
  await until(() => mark() !== before, 10, 60);
  await pause(60);
  return { ...viewList(state), reacted: mark() !== before };`);

export const buildCloseListScript = (): string => listScript(`
  const state = window[STATE];
  delete window[STATE]; delete window.__coolto_agent_count;
  if (!state || !state.field.isConnected) return fail('element_not_found');
  const shut = async () => {
    const box = searchBox(state, layerOf(state));
    // Searching replaced what the field held; where nothing was clicked it gets its text back.
    if (state.typed && !state.pressed && state.field.value !== state.text) await typeText(state.field, state.text);
    if (box) finishField(box);
    leaveField(state.field);
    await pause(80);
    if (!layerOf(state)) return;
    const body = state.field.ownerDocument.body;
    for (const type of ['mousedown', 'mouseup', 'click']) {
      body.dispatchEvent(new (viewOf(body).MouseEvent)(type, { bubbles: true, composed: true, view: viewOf(body) }));
    }
    await pause(80);
  };
  await shut();
  return { ...viewList(state), entries: [], problem: problemOf(state.field) };`);
