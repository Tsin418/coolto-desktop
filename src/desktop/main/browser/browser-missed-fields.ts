import type { WebContents } from "electron";

import type { OpenField } from "../../../browser/types.js";
import type { RawFieldSummary } from "./browser-element-summary.js";
import { readFileFieldLabel } from "./browser-file-label.js";

interface Missed { tabId: string; fillId: string; label: string }

/** Fields a write was tried on and failed, so the user is told to look at them. */
export class BrowserMissedFields {
  #missed: Missed[] = [];

  public async watch<T>(
    target: { tabId: string; webContents: WebContents }, fillId: string, write: () => Promise<T>,
  ): Promise<T> {
    try {
      const result = await write();
      this.#drop(target.tabId, fillId);
      return result;
    } catch (error) {
      const label = await readFileFieldLabel(target.webContents, fillId);
      this.#drop(target.tabId, fillId);
      this.#missed.push({ tabId: target.tabId, fillId, label });
      throw error;
    }
  }

  /** A field the page drew anew, or took away, is not missing any more when its question is answered or gone. */
  public compare(tabId: string, fields: readonly RawFieldSummary[]): void {
    this.#missed = this.#missed.flatMap((item) => {
      if (item.tabId !== tabId || fields.some(({ fillId }) => fillId === item.fillId)) return [item];
      const same = fields.filter((field) => field.label === item.label || field.text === item.label);
      const open = same.find((field) => !field.currentValue?.trim());
      return same.length === 0 || same.some(({ checked }) => checked) || !open ? [] : [{ ...item, fillId: open.fillId }];
    });
  }

  /** The unanswered questions, with the ones that could not be filled among them. */
  public addTo(open: readonly OpenField[], tabId: string | null): OpenField[] {
    const mine = this.#missed.filter((item) => item.tabId === tabId);
    const failed = new Set(mine.map(({ fillId }) => fillId));
    const listed = new Set(open.map(({ fillId }) => fillId));
    return [
      ...open.map((field) => !field.reason && !field.personal && field.fillId && failed.has(field.fillId)
        ? { ...field, reason: "missed" as const } : field),
      ...mine.filter(({ fillId }) => !listed.has(fillId))
        .map(({ fillId, label }) => ({ fillId, label, personal: false, reason: "missed" as const })),
    ];
  }

  public clear(tabId: string | null = null): void {
    this.#missed = tabId === null ? [] : this.#missed.filter((item) => item.tabId !== tabId);
  }

  #drop(tabId: string, fillId: string): void {
    this.#missed = this.#missed.filter((item) => item.tabId !== tabId || item.fillId !== fillId);
  }
}
