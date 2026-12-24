import type { BrowserFieldWriteRecord } from "../../../browser/types.js";

export type BrowserFieldWriteMeta = Pick<
  BrowserFieldWriteRecord,
  "elementType" | "label" | "valueAfter" | "valueBefore" | "problem"
>;

interface LogEntry { tabId: string | null; record: BrowserFieldWriteRecord }

/** Unreviewed writes. Each belongs to the tab it was made on: a review runs inside one page. */
export class BrowserFillLog {
  #entries: LogEntry[] = [];

  public get hasEntries(): boolean { return this.#entries.length > 0; }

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

  public record(fillId: string, meta: BrowserFieldWriteMeta, tabId: string | null = null): void {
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
}
