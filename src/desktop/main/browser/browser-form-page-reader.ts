import type { WebContents } from "electron";

import { executeInSameOriginFrames } from "./browser-frame-execution.js";
import { applicationFrame } from "./browser-embedded-form.js";
import type { FormPageFacts } from "./browser-form-page.js";
import { STEP_SCRIPT } from "./browser-next-step.js";

const TIMEOUT_MS = 2_000;

/** A quick look at fields, buttons and messages. Reads no answers and changes nothing. */
export async function readFormPage(contents: WebContents): Promise<FormPageFacts> {
  const frames = await executeInSameOriginFrames<unknown>(contents, FORM_PAGE_SCRIPT, { timeoutMs: TIMEOUT_MS });
  const [main, ...others] = frames.map(({ value }) => pageOf(value));
  if (!main) throw new Error("The page is not there yet");
  const pages = [main, ...others.filter((page) => page !== undefined)];
  const embedded = applicationFrame(contents, main.frames ?? []);
  return {
    ...(embedded ? { embedded } : {}),
    url: main.url, title: main.title, fields: pages.flatMap(({ fields }) => fields).slice(0, 200),
    buttons: pages.flatMap(({ buttons }) => buttons).slice(0, 120), lines: pages.flatMap(({ lines }) => lines).slice(0, 80),
    hasPassword: pages.some(({ hasPassword }) => hasPassword),
  };
}

/** The script runs in the world of the page, which may answer with anything. */
function pageOf(value: unknown): FormPageFacts | undefined {
  const page = recordOf(value);
  if (typeof page.url !== "string" || !Array.isArray(page.fields) || !Array.isArray(page.buttons) || !Array.isArray(page.lines)) return undefined;
  return {
    frames: Array.isArray(page.frames) ? page.frames.slice(0, 20).map((src) => textOf(src, 4_096)) : [],
    url: page.url.slice(0, 16_384), title: textOf(page.title, 500), hasPassword: page.hasPassword === true,
    fields: page.fields.slice(0, 400).map(recordOf).map(({ name, type }) => ({ name: textOf(name), type: textOf(type) })),
    buttons: page.buttons.slice(0, 120).map(recordOf).map((button) => ({
      tagName: textOf(button.tagName), type: optional(button.type), typeAttribute: optional(button.typeAttribute), role: optional(button.role),
      ariaLabel: textOf(button.ariaLabel), text: textOf(button.text), value: textOf(button.value), name: textOf(button.name),
      id: textOf(button.id), testId: textOf(button.testId), title: textOf(button.title), href: "", className: "", download: false,
      inForm: button.inForm === true, disabled: button.disabled === true, beside: textOf(button.beside, 1_500),
      steps: Array.isArray(page.steps) ? page.steps.slice(0, 40).map((step) => textOf(step, 80)) : [],
    })),
    lines: page.lines.slice(0, 80).map((line) => textOf(line)),
  };
}

function recordOf(value: unknown): Record<string, unknown> { return value && typeof value === "object" ? value as Record<string, unknown> : {}; }
function textOf(value: unknown, limit = 200): string { return typeof value === "string" ? value.slice(0, limit) : ""; }
function optional(value: unknown): string | null { return typeof value === "string" ? value.slice(0, 200) : null; }

const FORM_PAGE_SCRIPT = `(() => {
  if (document.readyState === 'loading') return null;
  ${STEP_SCRIPT}
  const seen = (el) => { const box = el.getBoundingClientRect(); return box.width > 0 && box.height > 0; };
  const clean = (value, limit) => String(value || '').replace(/\\s+/g, ' ').trim().slice(0, limit);
  const nameOf = (el) => {
    const by = (el.getAttribute('aria-labelledby') || '').split(/\\s+/).filter(Boolean).map((id) => (document.getElementById(id) || {}).textContent).join(' ');
    const label = el.labels && el.labels[0] ? el.labels[0].textContent : '';
    const group = el.type === 'radio' || el.type === 'checkbox' ? ((el.closest('fieldset') || document.createElement('i')).querySelector('legend') || {}).textContent : '';
    return clean(group || label || el.getAttribute('aria-label') || by || el.placeholder || el.name || el.id, 80).toLowerCase();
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
  const buttons = Array.from(document.querySelectorAll('button,input[type=submit],input[type=button],[role=button],a[class*="btn" i],a[class*="button" i]'))
    .filter(seen).slice(0, 120).map((el) => {
      const typed = (el.tagName === 'BUTTON' || el.tagName === 'INPUT') && typeof el.type === 'string';
      const goesOn = /下一|继续|繼續|next|continue|proceed/i.test(el.innerText || el.value || '');
      return { tagName: el.tagName, beside: goesOn ? wordsBeside(el) : '', type: typed ? el.type : null, typeAttribute: el.getAttribute('type'), role: el.getAttribute('role'),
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
  return { url: location.href, title: document.title || '', fields, buttons, lines, hasPassword, frames, steps: stepsOfPage(document, () => body) };
})();`;
