import type { WebContents } from "electron";

import type { OpenField } from "../../../browser/types.js";
import type { RawFieldSummary } from "./browser-element-summary.js";
import { readFileFieldLabel } from "./browser-file-label.js";
import { LeftAnswerError } from "./browser-left-notes.js";
import type { LeftButton } from "./browser-page-operator-ports.js";

interface Missed {
  tabId: string; fillId: string; label: string; reason: "missed" | "decide" | "kept";
  /** What a `kept` field held. */
  held?: string;
}

/** Fields that were not filled in: the write failed, the answer is the user's, or there was one already. */
export class BrowserMissedFields {
  #missed: Missed[] = [];
  /** Questions that the user has answered, by all their options. They stay so for as long as their page is there. */
  readonly #answered = new Set<string>();

  public async watch<T>(
    target: { tabId: string; webContents: WebContents }, fillId: string, write: () => Promise<T>,
  ): Promise<T> {
    try {
      const result = await write();
      this.#drop(target.tabId, fillId);
      return result;
    } catch (error) {
      // It is on the list already, as a question for the user.
      if (error instanceof LeftAnswerError && error.told) throw error;
      this.#note({ tabId: target.tabId, fillId, label: await readFileFieldLabel(target.webContents, fillId), reason: "missed" });
      throw error;
    }
  }

  /** The user is asked for this answer. Returns the same question, which leaves the list once it is dealt with. */
  public left(tabId: string, question: LeftButton): LeftButton {
    const { fillId, text } = question;
    this.#note({ tabId, fillId, label: text, reason: "decide" });
    return { ...question, answered: (options = []) => {
      for (const id of [fillId, ...options]) this.#answered.add(`${tabId} ${id}`);
      this.#missed = this.#missed.filter((item) => item.tabId !== tabId || item.reason !== "decide" || item.fillId !== fillId && item.label !== text);
    } };
  }

  public isAnswered(tabId: string, fillId: string): boolean { return this.#answered.has(`${tabId} ${fillId}`); }

  /** The field holds something that is not the assistant's, and stays as it is. */
  public kept(tabId: string, fillId: string, label: string, held: string): void {
    this.#note({ tabId, fillId, label, reason: "kept", held });
  }

  /** A field the page drew anew, or took away, is not missing any more when its question is answered or gone. */
  public compare(tabId: string, fields: readonly RawFieldSummary[]): void {
    this.#missed = this.#missed.flatMap((item) => {
      if (item.tabId !== tabId) return [item];
      const known = fields.find(({ fillId }) => fillId === item.fillId);
      // The user has changed it meanwhile, so it says what the user wants.
      if (item.held !== undefined && known && plain(known.currentValue) !== plain(item.held)) return [];
      if (known) return [item];
      const same = fields.filter((field) => field.label === item.label || field.text === item.label);
      const open = same.find((field) => !field.currentValue?.trim());
      return same.length === 0 || same.some(({ checked }) => checked) || !open ? [] : [{ ...item, fillId: open.fillId }];
    });
  }

  /** The unanswered questions, with the ones that could not be filled among them. */
  public addTo(open: readonly OpenField[], tabId: string | null): OpenField[] {
    const mine = this.#missed.filter((item) => item.tabId === tabId);
    const isSame = (field: OpenField, item: Missed): boolean => field.fillId === item.fillId ||
      item.reason === "decide" && item.label !== "" && plain(field.label.split(" / ").at(-1)) === plain(item.label);
    return [
      ...open.map((field) => {
        const known = field.reason && field.reason !== "empty" || field.personal ? undefined : mine.find((item) => isSame(field, item));
        return known ? { ...field, reason: known.reason } : field;
      }),
      ...mine.filter((item) => !open.some((field) => isSame(field, item)))
        .map(({ fillId, label, reason }) => ({ fillId, label, personal: false, reason })),
    ];
  }

  public clear(tabId: string | null = null): void {
    this.#missed = tabId === null ? [] : this.#missed.filter((item) => item.tabId !== tabId);
  }

  /** A question is on the list once, whichever of its answers was tried. */
  #note(item: Missed): void {
    this.#drop(item.tabId, item.fillId);
    if (item.reason === "decide" && this.#missed.some((other) => other.reason === "decide" && other.tabId === item.tabId && other.label === item.label && item.label)) return;
    this.#missed.push(item);
  }

  #drop(tabId: string, fillId: string): void {
    this.#missed = this.#missed.filter((item) => item.tabId !== tabId || item.fillId !== fillId);
  }
}

function plain(text = ""): string { return text.slice(0, 500).replace(/[\s*＊✱]+/gu, ""); }
