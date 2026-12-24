import { htmlToLines } from "../net/html-page.js";

const MAX_TEXT = 40_000;
export const SITE_CHANGED = "网站改版了，暂时读不出岗位";
export const JOB_GONE = "这个岗位可能已经下线";
/** Why a source is not asked: it lists jobs of another region only. */
export const ELSEWHERE = "没有这个地区的岗位";

export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** The rows of a list; anything else means that the site changed its answer. */
export function rows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error(SITE_CHANGED);
  return value.map(object);
}

export function string(value: unknown): string {
  return typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
}

export function list(value: unknown): string[] {
  return Array.isArray(value) ? value.map(string).filter(Boolean) : [];
}

/** Lines as a person sees them; plain text keeps its own lines. */
export function lines(value: unknown): string {
  const text = string(value);
  const plain = /<\/?[a-z][^>]*>/iu.test(text) ? htmlToLines(text, MAX_TEXT) : text.replace(/\r\n?/gu, "\n");
  return plain.replace(/[ \t]+$/gmu, "").replace(/\n{3,}/gu, "\n\n").trim().slice(0, MAX_TEXT);
}

/** Joins the parts of a posting under the headings the requirement rules know. */
export function sections(parts: ReadonlyArray<readonly [heading: string, value: unknown]>): string {
  return parts.map(([heading, value]) => {
    const body = lines(value);
    return body && heading ? `${heading}\n${body}` : body;
  }).filter(Boolean).join("\n\n");
}

/** "2026年12月21日", "2026-12-24 14:29:34", seconds or milliseconds. */
export function isoDate(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return dated(new Date(value < 100_000_000_000 ? value * 1000 : value));
  }
  const text = string(value);
  if (!text) return null;
  const [, year, month, day] = /^(\d{4})\s*[年/.-]\s*(\d{1,2})\s*[月/.-]\s*(\d{1,2})日?$/u.exec(text) ?? [];
  if (year) return dated(new Date(Date.UTC(Number(year), Number(month) - 1, Number(day))));
  // Times without a zone come from sites of China and Hong Kong.
  const local = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/u.exec(text);
  return dated(new Date(local ? `${local[1]}T${local[2]}+08:00` : text));
}

function dated(date: Date): string | null {
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** An address to open or save: https only, without a user name. Undefined for everything else. */
export function httpsUrl(value: unknown, base?: string): string | undefined {
  try {
    const url = new URL(string(value), base);
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : undefined;
  } catch { return undefined; }
}

const PERIODS: Record<string, string> = {
  year: "/ year", yearly: "/ year", annual: "/ year", annually: "/ year", month: "/ month", monthly: "/ month",
  week: "/ week", weekly: "/ week", day: "/ day", daily: "/ day", hour: "/ hour", hourly: "/ hour",
};

/** "USD 90,000–120,000 / year"; null when the source names no amount. */
export function payRange(min: unknown, max: unknown, currency: unknown, period: unknown): string | null {
  const amounts = [min, max].map(Number).filter((amount) => Number.isFinite(amount) && amount > 0);
  if (!amounts.length) return null;
  const shown = [...new Set(amounts)].map((amount) => amount.toLocaleString("en-US")).join("–");
  return [string(currency), shown, PERIODS[string(period).toLowerCase()] ?? ""].filter(Boolean).join(" ");
}
