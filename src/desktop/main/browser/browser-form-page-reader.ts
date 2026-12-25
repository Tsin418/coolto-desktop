import type { WebContents } from "electron";

import { executeInSameOriginFrames } from "./browser-frame-execution.js";
import { DRAWING_SCRIPT } from "./browser-arrow-icon.js";
import { DRAWN_BUTTONS_SCRIPT, PAGE_BUTTONS } from "./browser-drawn-buttons-script.js";
import { applicationFrame } from "./browser-embedded-form.js";
import type { ButtonPlace, QuestionsAround } from "./browser-click-target.js";
import type { FormPageFacts } from "./browser-form-page.js";
import { STEP_SCRIPT } from "./browser-step-script.js";

const TIMEOUT_MS = 2_000;

/**
 * A quick look at fields, buttons and messages. Reads no answers and changes nothing. `closely` also
 * tells where the buttons lead, which is too much work for a page that is only looked at now and then.
 */
export async function readFormPage(contents: WebContents, closely = false): Promise<FormPageFacts> {
  const frames = await executeInSameOriginFrames<unknown>(contents, formPageScript(closely), { timeoutMs: TIMEOUT_MS });
  const [main, ...others] = frames.map(({ value }) => pageOf(value));
  if (!main) throw new Error("The page is not there yet");
  const pages = [main, ...others.filter((page) => page !== undefined)];
  const embedded = applicationFrame(contents, main.frames ?? []);
  return {
    ...(embedded ? { embedded } : {}),
    url: main.url, title: main.title, fields: pages.flatMap(({ fields }) => fields).slice(0, 200),
    buttons: pages.flatMap(({ buttons }) => buttons).slice(0, 140), lines: pages.flatMap(({ lines }) => lines).slice(0, 80),
    hasPassword: pages.some(({ hasPassword }) => hasPassword), listsJobs: pages.some(({ listsJobs }) => listsJobs === true),
  };
}

/** The script runs in the world of the page, which may answer with anything. */
function pageOf(value: unknown): FormPageFacts | undefined {
  const page = recordOf(value);
  if (typeof page.url !== "string" || !Array.isArray(page.fields) || !Array.isArray(page.buttons) || !Array.isArray(page.lines)) return undefined;
  return {
    frames: Array.isArray(page.frames) ? page.frames.slice(0, 20).map((src) => textOf(src, 4_096)) : [],
    url: page.url.slice(0, 16_384), title: textOf(page.title, 500), hasPassword: page.hasPassword === true, listsJobs: page.listsJobs === true,
    fields: page.fields.slice(0, 400).map(recordOf).map(({ name, type }) => ({ name: textOf(name), type: textOf(type) })),
    buttons: page.buttons.slice(0, 140).map(recordOf).map((button) => ({
      tagName: textOf(button.tagName), type: optional(button.type), typeAttribute: optional(button.typeAttribute), role: optional(button.role),
      ariaLabel: textOf(button.ariaLabel), text: textOf(button.text), value: textOf(button.value), name: textOf(button.name),
      id: textOf(button.id), testId: textOf(button.testId), title: textOf(button.title), href: "", className: "", download: false,
      icon: textOf(button.icon, 600), drawing: pointsOf(button.drawing),
      inForm: button.inForm === true, disabled: button.disabled === true, beside: textOf(button.beside, 1_500),
      steps: Array.isArray(button.steps) ? button.steps.slice(0, 60).map((step) => textOf(step)) : [],
      around: questionsOf(button.around), ...(PLACES.includes(button.place as ButtonPlace) ? { place: button.place as ButtonPlace } : {}),
    })),
    lines: page.lines.slice(0, 80).map((line) => textOf(line)),
  };
}

const PLACES: readonly ButtonPlace[] = ["top", "middle", "bottom", "window"];
const TURNS: ReadonlyArray<QuestionsAround["turns"]> = ["list", "rows", "options", "calendar", "pictures", "guide", ""];

function questionsOf(value: unknown): QuestionsAround | null {
  const { typed, chosen, gone, turns } = recordOf(value);
  const known = TURNS.find((name) => name === turns);
  return typeof typed === "number" && typeof chosen === "number" && known !== undefined ? { typed, chosen, gone: gone === true, turns: known } : null;
}

function pointsOf(value: unknown): Array<[number, number]> {
  return Array.isArray(value) ? value.slice(0, 400).flatMap((point): Array<[number, number]> =>
    Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]) ? [[point[0] as number, point[1] as number]] : []) : [];
}

function recordOf(value: unknown): Record<string, unknown> { return value && typeof value === "object" ? value as Record<string, unknown> : {}; }
function textOf(value: unknown, limit = 200): string { return typeof value === "string" ? value.slice(0, limit) : ""; }
function optional(value: unknown): string | null { return typeof value === "string" ? value.slice(0, 200) : null; }

const formPageScript = (closely: boolean): string => `(() => {
  if (document.readyState === 'loading') return null;
  ${closely ? STEP_SCRIPT : ""}
  ${DRAWING_SCRIPT}
  ${DRAWN_BUTTONS_SCRIPT}
  const seen = (el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
  const clean = (value, limit) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, limit);
  // Many component libraries write the name beside the field, in no label element.
  const captionOf = (el) => {
    for (let box = el.parentElement, depth = 0; box && box.tagName !== 'BODY' && depth < 3; box = box.parentElement, depth += 1) {
      if (box.querySelectorAll('input:not([type=hidden]),textarea,select').length > 1) break;
      const text = clean(box.innerText, 80);
      if (/\\p{L}/u.test(text)) return text.length <= 30 ? text : '';
    }
    return '';
  };
  const nameOf = (el) => {
    const by = (el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean).map((id) => (document.getElementById(id) || {}).textContent).join(' ');
    const label = el.labels && el.labels[0] ? el.labels[0].textContent : '';
    const group = el.type === 'radio' || el.type === 'checkbox' ? ((el.closest('fieldset') || document.createElement('i')).querySelector('legend') || {}).textContent : '';
    return clean(group || label || el.getAttribute('aria-label') || by || captionOf(el) || el.placeholder || el.name || el.id, 80).toLowerCase();
  };
  const fields = [];
  const groups = new Set();
  let hasPassword = false;
  for (const el of Array.from(document.querySelectorAll('input,textarea,select')).slice(0, 400)) {
    const type = el.tagName === 'INPUT' ? String(el.type).toLowerCase() : el.tagName.toLowerCase();
    if (['hidden', 'search', 'submit', 'button', 'reset', 'image'].includes(type) || (type !== 'file' && !seen(el))) continue;
    if (type === 'password') { hasPassword = true; continue; }
    if (type === 'radio' || type === 'checkbox') { const key = type + ':' + (el.name || el.id); if (groups.has(key)) continue; groups.add(key); }
    fields.push({ name: nameOf(el), type });
  }
  const drawn = drawnButtons(document, (text) => /下一|下页|继续|繼續|提交|\\b(?:next|continue|proceed|submit)\\b/i.test(text));
  const buttons = [...Array.from(document.querySelectorAll('${PAGE_BUTTONS}')).filter(seen).slice(0, 120), ...drawn.filter(seen).slice(0, 20)].map((el) => {
      const typed = (el.tagName === 'BUTTON' || el.tagName === 'INPUT') && typeof el.type === 'string';
      const words = [el.innerText, el.value, el.getAttribute('aria-label'), el.title].join(' ');
      // A button that may carry nothing but an arrow: its icon is looked at too.
      const bare = !/[\\p{L}\\p{N}]/u.test(words);
      const icon = bare ? [el, ...el.querySelectorAll('*')].slice(0, 12).map((item) => String(item.getAttribute('class') || '')).join(' ').slice(0, 600) : '';
      const drawing = bare ? drawingOf(el) : [];
      const goesOn = ${closely} && ((bare && (icon.trim() !== '' || drawing.length > 0)) ||
        /下一|下页|继续|繼續|next|continue|proceed|weiter|suivant|siguiente|avanti|volgende|próximo|次|続|다음|계속/i.test(words));
      return { ...(goesOn ? { beside: around.beside(el), steps: around.steps(el, () => document.body.innerText),
        around: around.questions(el, false), place: around.place(el) } : {}), icon, drawing, tagName: el.tagName, type: typed ? el.type : null, typeAttribute: el.getAttribute('type'), role: el.getAttribute('role'),
        ariaLabel: clean(el.getAttribute('aria-label'), 100), text: clean(el.innerText, 100), value: clean(el.tagName === 'INPUT' ? el.value : '', 100),
        name: clean(el.getAttribute('name'), 100), id: clean(el.id, 100), testId: clean(el.getAttribute('data-testid'), 100), title: clean(el.title, 100),
        disabled: !!el.disabled || el.getAttribute('aria-disabled') === 'true', inForm: !!((typed && el.form) || el.closest('form')) };
    });
  const lines = [];
  const say = (value) => { for (const line of String(value || '').split('\\n')) { const text = clean(line, 200); if (text && lines.length < 60 && !lines.includes(text)) lines.push(text); } };
  document.querySelectorAll('h1,h2,h3,[role=dialog],[role=alert],[role=status],[class*="success" i],[class*="toast" i],[class*="result" i]').forEach((el) => { if (seen(el) && (el.textContent || '').length < 600) say(el.innerText); });
  // Laying out the text of a long page every time would slow the page down.
  const body = document.body && document.getElementsByTagName('*').length < 3000 ? document.body.innerText : '';
  if (body.length < 1200) say(body);
  // Only the frames a person can see and read; advertisements and trackers are small or hidden.
  const frames = Array.from(document.querySelectorAll('iframe')).filter((el) => {
    const box = el.getBoundingClientRect();
    let shown = 1;
    for (let at = el; at; at = at.parentElement) shown *= Number(getComputedStyle(at).opacity);
    return box.width >= 300 && box.height >= 200 && getComputedStyle(el).visibility !== 'hidden' && shown > 0.1;
  }).slice(0, 20).map((el) => el.src);
  return { url: location.href, title: document.title || '', fields, buttons, lines, hasPassword, frames, listsJobs: ${closely ? "around.listsJobs()" : "false"} };
})();`;
