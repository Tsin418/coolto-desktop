import type { WebContents } from "electron";

import type { PageSnapshot } from "../../../browser/types.js";
import { executeInSameOriginFrames, type FrameExecutionOptions } from "./browser-frame-execution.js";
import { PAGE_TEXT_FUNCTION } from "./browser-page-text-script.js";

const MAX_TEXT_LENGTH = 20_000;
const MAX_FORM_FIELDS = 80;
const MAX_JOB_DATA_LENGTH = 60_000;
const MAX_NAME_LENGTH = 1_000;
const MAX_URL_LENGTH = 8_192;

/**
 * B2: 只读读取浏览器页面内容。
 * 通过 webContents.executeJavaScript 注入一段**只读**脚本，一次性提取
 * 标题、URL、meta、og 标签、清洗后的可见正文、表单字段概览。
 * 不修改 DOM、不点击、不导航。
 */
export async function readPageSnapshot(
  contents: WebContents,
  how: Pick<FrameExecutionOptions, "isolated"> = {},
): Promise<PageSnapshot> {
  const executions = await executeInSameOriginFrames<PageSnapshot>(
    contents, buildReaderScript(MAX_TEXT_LENGTH, MAX_FORM_FIELDS), { ...how, userGesture: false },
  );
  const snapshots = executions.map((execution) => normalizeSnapshot(execution.value));
  const main = snapshots[0] ?? normalizeSnapshot({} as PageSnapshot);
  const composed = composeSnapshotText(
    snapshots.map((snapshot) => snapshot.text), MAX_TEXT_LENGTH,
  );
  return {
    ...main,
    text: composed.text,
    textTruncated: composed.truncated ||
      snapshots.some((snapshot) => snapshot.textTruncated),
    formFields: snapshots.flatMap((snapshot) => snapshot.formFields)
      .slice(0, MAX_FORM_FIELDS),
    headings: snapshots.flatMap((snapshot) => snapshot.headings ?? []).slice(0, 10),
    jobData: snapshots.flatMap((snapshot) => snapshot.jobData ?? []).slice(0, 5),
  };
}

export function composeSnapshotText(
  values: string[],
  maxLength: number,
): { text: string; truncated: boolean } {
  const texts = values.filter(Boolean);
  const fullText = texts.join("\n");
  if (fullText.length <= maxLength) {
    return { text: fullText, truncated: false };
  }
  const separators = Math.max(0, texts.length - 1);
  const perFrame = Math.max(1, Math.floor((maxLength - separators) / texts.length));
  return {
    text: texts.map((text) => text.slice(0, perFrame)).join("\n").slice(0, maxLength),
    truncated: true,
  };
}

/** Cut here as well: the script runs beside those of the page, which can answer in its place. */
function normalizeSnapshot(raw: PageSnapshot): PageSnapshot {
  const text = (value: unknown, limit = MAX_NAME_LENGTH) => String(value ?? "").slice(0, limit);
  return {
    url: text(raw.url, MAX_URL_LENGTH),
    title: text(raw.title),
    metaDescription: text(raw.metaDescription, MAX_TEXT_LENGTH),
    ogTitle: text(raw.ogTitle),
    ogDescription: text(raw.ogDescription, MAX_TEXT_LENGTH),
    text: String(raw.text ?? ""),
    textTruncated: Boolean(raw.textTruncated),
    formFields: Array.isArray(raw.formFields) ? raw.formFields : [],
    headings: Array.isArray(raw.headings) ? raw.headings.slice(0, 10).map((heading) => text(heading, 200)) : [],
    jobData: Array.isArray(raw.jobData) ? raw.jobData.slice(0, 5).map(String).filter((data) => data.length <= MAX_JOB_DATA_LENGTH) : [],
  };
}

function buildReaderScript(maxText: number, maxFields: number): string {
  return `(() => {
  const meta = (name) => {
    const el = document.querySelector('meta[name="' + name + '"]')
      || document.querySelector('meta[property="' + name + '"]');
    return el ? (el.getAttribute('content') || '').slice(0, ${maxText}) : '';
  };
  const text = ${PAGE_TEXT_FUNCTION};
  const truncated = text.length > ${maxText};
  const labelFor = (el) => {
    if (el.id) {
      const l = document.querySelector('label[for="' + el.id + '"]');
      if (l && l.innerText) return l.innerText.trim();
    }
    const wrap = el.closest('label');
    if (wrap && wrap.innerText) return wrap.innerText.trim();
    return el.getAttribute('aria-label') || '';
  };
  const fields = [];
  const nodes = document.querySelectorAll('input, textarea, select');
  for (const el of nodes) {
    if (fields.length >= ${maxFields}) break;
    const type = el.tagName === 'SELECT'
      ? 'select'
      : (el.getAttribute('type') || (el.tagName === 'TEXTAREA' ? 'textarea' : 'text'));
    if (type === 'hidden') continue;
    fields.push({
      label: (labelFor(el) || '').slice(0, 200),
      name: (el.getAttribute('name') || '').slice(0, 200),
      inputType: type,
      placeholder: (el.getAttribute('placeholder') || '').slice(0, 200),
      required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true',
    });
  }
  return {
    url: location.href,
    title: (document.title || '').slice(0, ${MAX_NAME_LENGTH}),
    metaDescription: meta('description'),
    ogTitle: meta('og:title'),
    ogDescription: meta('og:description'),
    text: text.slice(0, ${maxText}),
    textTruncated: truncated,
    formFields: fields,
    headings: Array.from(document.querySelectorAll('h1')).slice(0, 10).map((n) => (n.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 200)),
    jobData: Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map((n) => n.textContent || '')
      .filter((data) => data.includes('JobPosting') && data.length <= ${MAX_JOB_DATA_LENGTH}).slice(0, 5),
  };
})();`;
}
