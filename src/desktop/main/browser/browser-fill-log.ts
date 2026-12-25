import type { BrowserFieldWriteRecord } from "../../../browser/types.js";

export type BrowserFieldWriteMeta = Pick<
  BrowserFieldWriteRecord,
  "elementType" | "label" | "valueAfter" | "valueBefore" | "problem"
>;

interface LogEntry { tabId: string | null; record: BrowserFieldWriteRecord }

/** A filter of a list is no question of a form. */
const LOOKS_FOR = /搜索|搜职位|查找|关键[词字]|筛选|\b(?:search|keywords?|filter)\b/iu;

/** Unreviewed writes. Each belongs to the tab it was made on: a review runs inside one page. */
export class BrowserFillLog {
  #entries: LogEntry[] = [];
  /** The fields filled in on the last page of a tab that was written to. Kept after their review. */
  readonly #pages = new Map<string | null, { address: string; fillIds: Set<string> }>();

  /** What was filled in on the page that is open in the tab now. */
  public writtenHere(tabId: string | null, url: string): string[] {
    const page = this.#pages.get(tabId);
    return page && page.address === pageAddress(url) ? [...page.fillIds] : [];
  }

  /** Whether the last page that was filled in here belongs to the site that is open now. */
  public writtenOnSite(tabId: string | null, url: string): boolean {
    const page = this.#pages.get(tabId);
    return !!page?.address && originOf(page.address) === originOf(url);
  }

  public get hasEntries(): boolean { return this.#entries.length > 0; }

  public has(fillId: string, tabId: string | null): boolean {
    return this.#entries.some((entry) => entry.tabId === tabId && entry.record.fillId === fillId);
  }

  /** Without a tab: everything. */
  public clear(tabId: string | null = null): void {
    this.#entries = tabId === null ? [] : this.#entries.filter((entry) => entry.tabId !== tabId);
  }

  public list(tabId: string | null = null): BrowserFieldWriteRecord[] {
    return this.#entries.filter((entry) => tabId === null || entry.tabId === tabId)
      .map((entry) => structuredClone(entry.record));
  }

  /** The review shows what the page holds. */
  public nowShows(fillId: string, shown: string, tabId: string | null): void {
    const entry = this.#entries.find((item) => item.tabId === tabId && item.record.fillId === fillId);
    if (entry) entry.record.valueAfter = shown;
  }

  /** What was written is gone from the page again. */
  public forget(fillId: string, tabId: string | null): void {
    this.#entries = this.#entries.filter((entry) => entry.tabId !== tabId || entry.record.fillId !== fillId);
  }

  public record(fillId: string, meta: BrowserFieldWriteMeta, tabId: string | null = null, url = ""): void {
    if (!LOOKS_FOR.test(meta.label)) this.#remember(fillId, tabId, pageAddress(url));
    const existing = this.#entries.find((entry) =>
      entry.tabId === tabId && entry.record.fillId === fillId)?.record;
    if (existing) {
      existing.valueAfter = meta.valueAfter;
      if (meta.problem) existing.problem = meta.problem;
      else delete existing.problem;
      existing.label = meta.label || existing.label;
      existing.elementType = meta.elementType;
      existing.writtenAt = new Date().toISOString();
      return;
    }
    this.#entries.push({
      tabId,
      record: { fillId, ...structuredClone(meta), writtenAt: new Date().toISOString() },
    });
  }

  #remember(fillId: string, tabId: string | null, address: string): void {
    const page = this.#pages.get(tabId);
    if (page?.address === address) page.fillIds.add(fillId);
    else this.#pages.set(tabId, { address, fillIds: new Set([fillId]) });
  }
}

/** The steps of a form can differ in the query only. */
function pageAddress(url: string): string {
  try {
    const { origin, pathname, hash } = new URL(url);
    return origin + pathname + (/^#!?\//u.test(hash) ? hash.split("?")[0]! : "");
  } catch { return ""; }
}

function originOf(url: string): string {
  try { return new URL(url).origin; } catch { return ""; }
}
