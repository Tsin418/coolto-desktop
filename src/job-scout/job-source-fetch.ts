import type { JobSourceListing } from "../agent-task/browser-lead-types.js";
import { decodeHtmlEntities } from "../net/html-entities.js";
import { htmlToVisibleText } from "../net/html-visible-text.js";

/** BrowserLeadStore keeps at most this much of a description. */
const MAX_DESCRIPTION_CHARS = 100_000;

export type JobSourceFetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface JobSourceResult {
  company: string;
  listings: JobSourceListing[];
}

/** The Agent passes these on to the user, so they say what happened and what to check. */
export async function readJson(
  request: Promise<Response>,
  source: string,
): Promise<unknown> {
  const response = await request.catch((cause: unknown) => {
    if (cause instanceof Error && cause.name === "AbortError") throw cause;
    throw new Error(`连接不上 ${source}，请检查网络后重试`, { cause });
  });
  if (response.status === 404) {
    throw new Error(`${source} 没有找到这家公司的公开招聘页，请核对招聘页网址（HTTP 404）`);
  }
  if (!response.ok) throw new Error(`${source} 暂时无法读取，请稍后再试（HTTP ${response.status}）`);
  return response.json();
}

export function assertSourceKey(value: string, label: string): string {
  const key = value.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{0,99}$/u.test(key)) {
    throw new Error(`${label} 必须是 ATS URL 中的公开 site/token`);
  }
  return key;
}

/**
 * Undo one level of HTML entity escaping (Greenhouse returns `content` escaped, e.g.
 * "&lt;p&gt;"). A double-escaped "&amp;lt;" stays a single entity for plainText().
 */
export function decodeHtmlEntitiesOnce(value: unknown): string {
  return decodeHtmlEntities(String(value ?? ""));
}

/** Uses the same linear tag scan and entity table as fetched pages (see src/net). */
export function plainText(value: unknown): string {
  return htmlToVisibleText(String(value ?? ""), MAX_DESCRIPTION_CHARS);
}
