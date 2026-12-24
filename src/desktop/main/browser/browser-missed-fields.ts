import type { WebContents } from "electron";

import type { OpenField } from "../../../browser/types.js";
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
