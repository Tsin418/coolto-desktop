import type { WebContents } from "electron";

import { executeInSameOriginFrames } from "./browser-frame-execution.js";
import type { FormPageFacts } from "./browser-form-page.js";

const TIMEOUT_MS = 2_000;

/** A quick look at fields, buttons and messages. Reads no answers and changes nothing. */
export async function readFormPage(contents: WebContents): Promise<FormPageFacts> {
  const frames = await executeInSameOriginFrames<FormPageFacts>(contents, FORM_PAGE_SCRIPT, { timeoutMs: TIMEOUT_MS });
  const pages = frames.map(({ value }) => value).filter((value) => Array.isArray(value?.fields) && Array.isArray(value.buttons) && Array.isArray(value.lines));
  return {
    url: String(pages[0]?.url ?? ""), title: String(pages[0]?.title ?? ""),
    fields: pages.flatMap(({ fields }) => fields).slice(0, 200), buttons: pages.flatMap(({ buttons }) => buttons).slice(0, 120),
    lines: pages.flatMap(({ lines }) => lines).slice(0, 80), hasPassword: pages.some(({ hasPassword }) => hasPassword),
  };
}

const FORM_PAGE_SCRIPT = `(() => {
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
    .filter((el) => seen(el) && !el.disabled).slice(0, 120).map((el) => {
      const typed = (el.tagName === 'BUTTON' || el.tagName === 'INPUT') && typeof el.type === 'string';
      return { tagName: el.tagName, type: typed ? el.type : null, typeAttribute: el.getAttribute('type'), role: el.getAttribute('role'),
        ariaLabel: clean(el.getAttribute('aria-label'), 100), text: clean(el.innerText, 100), value: clean(el.tagName === 'INPUT' ? el.value : '', 100),
        name: clean(el.getAttribute('name'), 100), id: clean(el.id, 100), testId: clean(el.getAttribute('data-testid'), 100), title: clean(el.title, 100),
        href: '', className: '', download: false, inForm: !!((typed && el.form) || el.closest('form')) };
    });
  const lines = [];
  const say = (value) => { for (const line of String(value || '').split('\\n')) { const text = clean(line, 200); if (text && lines.length < 60 && !lines.includes(text)) lines.push(text); } };
  document.querySelectorAll('h1,h2,h3,[role=dialog],[role=alert],[role=status],[class*="success" i],[class*="toast" i],[class*="result" i]').forEach((el) => { if (seen(el) && (el.textContent || '').length < 600) say(el.innerText); });
  const body = document.body ? document.body.innerText : '';
  if (body.length < 1200) say(body);
  return { url: location.href, title: document.title || '', fields, buttons, lines, hasPassword };
})();`;
