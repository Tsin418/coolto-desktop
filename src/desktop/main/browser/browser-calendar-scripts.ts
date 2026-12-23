import { FIELD_WRITE_SCRIPTS, TYPE_SCRIPT } from "./browser-fill-script.js";
import { LAYER_SCRIPT } from "./browser-list-scripts.js";

export interface CalendarCell { id: string; text: string; named: string; outside: boolean }
export interface CalendarView {
  ok: boolean;
  reason?: string;
  /** "date" or "month" when the browser draws the field itself. */
  native: string;
  open: boolean;
  /** Short texts of the panel outside its cells: they name the year and month on show. */
  heads: string[];
  cells: CalendarCell[];
  /** Buttons that turn the pages, in the order of the page. */
  turns: { id: string; name: string }[];
  label: string;
  before: string;
  shown: string;
  problem: string;
  /** One calendar for a start and an end: it keeps the value only after the second click. */
  isRange?: boolean;
}

const STATE = "__coolto_agent_calendar";

const CALENDAR_SCRIPT = `
  const STATE = ${JSON.stringify(STATE)};
  let count = 0;
  const idOf = (el) => {
    if (!el.getAttribute('data-fill-id')) el.setAttribute('data-fill-id', 'cal-' + Date.now().toString(36) + '-' + (count += 1));
    return el.getAttribute('data-fill-id');
  };
  const CELL = /^(?:\\d{1,2}|(?:19|20)\\d{2}|\\d{1,2}\\s*月|[一二三四五六七八九十]{1,2}月|[A-Za-z]{3,9}\\.?)$/;
  const cellsOf = (layer) => {
    const all = deepAll(layer, 'td,[role="gridcell"],[role="option"],[class*="day"],[class*="cell"],[class*="month"],[class*="year"],[class*="date"]')
      .filter((el) => !el.closest('button[class*="header"],[class*="header"],[class*="Header"],thead') && isSeen(el) && CELL.test(labelText(el.innerText)));
    return all.filter((el) => !all.some((other) => other !== el && el.contains(other) && !['TD'].includes(el.tagName) && el.getAttribute('role') !== 'gridcell') &&
      !all.some((other) => other !== el && other.contains(el) && (other.tagName === 'TD' || other.getAttribute('role') === 'gridcell')));
  };
  const nameOf = (el) => [el, ...Array.from(el.querySelectorAll('*')).slice(0, 4)].map((item) =>
    ['title', 'aria-label', 'data-date', 'data-day', 'data-value', 'datetime'].map((name) => item.getAttribute(name)).filter(Boolean).join(' '))
    .filter(Boolean).join(' ').slice(0, 120);
  const rangeOf = (field) => {
    let box = up(field);
    for (let depth = 0; box && depth < 3 && fieldsIn(box).length < 2; depth += 1) box = up(box);
    return !!box && fieldsIn(box).length === 2 && fieldsIn(box).every((item) => item.tagName === 'INPUT' && item.type === 'text');
  };
  const viewCalendar = (state) => {
    const layer = layerOf(state);
    const cells = layer ? cellsOf(layer) : [];
    const rest = layer ? deepAll(layer, '*').filter((el) => isSeen(el) && !cells.some((cell) => cell === el || cell.contains(el) || el.contains(cell))) : [];
    const turns = rest.filter((el) => (el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button' ||
      (styleOf(el).cursor === 'pointer' && /prev|next|arrow|left|right/i.test(String(el.className || '')))) && !el.parentElement.closest('button,a,[role="button"]'));
    return {
      ok: true, native: '', open: cells.length >= 9, label: state.label, before: state.before,
      shown: String(state.field.value || shownValue(state.field)), problem: '',
      isRange: rangeOf(state.field),
      heads: [...new Set(rest.map((el) => el.tagName === 'SELECT' ? el.selectedOptions[0] && labelText(el.selectedOptions[0].textContent)
        : el.tagName === 'INPUT' ? labelText(el.value) : labelText(el.innerText)).filter((text) => text && text.length <= 24))].slice(0, 20),
      cells: cells.map((el) => ({ id: idOf(el), text: labelText(el.innerText), named: nameOf(el),
        outside: /(?:prev|next|other|outside|disabled|muted)/i.test(String(el.className || '') + ' ' + String((el.firstElementChild || {}).className || '')) ||
          el.getAttribute('aria-disabled') === 'true' })),
      turns: turns.map((el) => ({ id: idOf(el), name: [el.getAttribute('aria-label'), el.getAttribute('title'),
        String(el.className || ''), labelText(el.innerText)].filter(Boolean).join(' ').slice(0, 160) })),
    };
  };
`;

function calendarScript(body: string): string {
  return `(async () => {
  ${FIELD_WRITE_SCRIPTS}
  ${TYPE_SCRIPT}
  ${LAYER_SCRIPT}
  ${CALENDAR_SCRIPT}
  const empty = (reason, native = '') => ({ ok: !reason, reason, native, open: false, heads: [], cells: [], turns: [],
    label: '', before: '', shown: '', problem: '' });
  try { ${body} } catch (e) { return empty((e && e.message) || 'calendar_failed'); }
})();`;
}

/** Opens the calendar of a field. Typing the date first turns most calendars to the right page. */
export const buildOpenCalendarScript = (fillId: string, value: string): string => calendarScript(`
  const field = findEl(${JSON.stringify(fillId)});
  if (!field) return empty('element_not_found');
  if (field.disabled) return empty('element_disabled');
  if (field.tagName !== 'INPUT') return empty('');
  const type = String(field.getAttribute('type') || 'text').toLowerCase();
  if (['date', 'month', 'datetime-local', 'week', 'time'].includes(type)) return empty('', type);
  if (!['text', 'search', 'tel'].includes(type)) return empty('');
  const state = { field, baseline: new Set(layersNow(field)), before: String(field.value || ''),
    label: (fieldLabel(field) || field.getAttribute('placeholder') || '').slice(0, 200) };
  window[STATE] = state;
  press(field);
  if (!field.readOnly) await typeText(field, ${JSON.stringify(value)});
  await until(() => layerOf(state) && cellsOf(layerOf(state)).length >= 9, 8);
  await pause(80);
  // The first half of a range opens the calendar of the second half by itself.
  if (!layerOf(state)) state.baseline = new Set([...state.baseline].filter((el) => !isSeen(el) || cellsOf(el).length < 9));
  return viewCalendar(state);`);

export const buildPressCalendarScript = (id: string, text: string | null): string => calendarScript(`
  const state = window[STATE];
  const el = findEl(${JSON.stringify(id)});
  if (!state || !el) return empty('calendar_changed');
  const text = ${JSON.stringify(text)};
  if (text !== null && labelText(el.innerText) !== text) return empty('calendar_changed');
  const mark = (layer) => layer ? labelText(layer.innerText) : '';
  const before = mark(layerOf(state));
  press(el);
  await until(() => mark(layerOf(state)) !== before, 8, 25);
  return viewCalendar(state);`);

/** Reads the result. A range picker has moved on to its second field, so nothing is closed for it. */
export const buildCloseCalendarScript = (failed: boolean, keepOpen = false): string => calendarScript(`
  const state = window[STATE];
  delete window[STATE];
  if (${keepOpen}) return { ...viewCalendar(state), problem: '' };
  if (!state || !state.field.isConnected) return empty('element_not_found');
  const next = state.field.ownerDocument.activeElement;
  const movedOn = !${failed} && next && next !== state.field && next.tagName === 'INPUT';
  if (!movedOn) { finishField(state.field); await pause(150); }
  return { ...viewCalendar(state), problem: movedOn ? '' : problemOf(state.field) };`);
