import type { WebContents } from "electron";

/** As long as after a press of the assistant. */
const LEADS_MS = 10_000;
/** A page notices a press at once, unless it is busy. */
const NOTICES_MS = 5_000;
/** The clocks of two processes are not quite the same. */
const SLACK_MS = 100;

/**
 * Whether the page now follows the user's press on a button that was left to them. The window hears every
 * press before the page does, and no script can make one; which button it was only the page can tell. So a
 * press counts once both agree, and the next press, on whatever it is, ends it.
 */
export class BrowserUserLead {
  readonly #last = new Map<string, { at: number; onLeft: boolean }>();
  readonly #heard = new WeakSet<WebContents>();

  /** Hears the presses in the page of this tab from now on. */
  public heed(tabId: string, contents: WebContents): void {
    if (this.#heard.has(contents)) return;
    this.#heard.add(contents);
    const press = (): void => { this.#last.set(tabId, { at: Date.now(), onLeft: false }); };
    // The second half of a double click is the same press.
    contents.on?.("before-mouse-event", (_event, mouse) => { if (mouse.type === "mouseDown" && !((mouse.clickCount ?? 1) > 1)) press(); });
    contents.on?.("before-input-event", (_event, input) => { if (/keydown/iu.test(input.type) && !input.isAutoRepeat) press(); });
    contents.on?.("input-event", (_event, { type }) => { if (type === "touchStart") press(); });
  }

  /** The page says that a button left to the user was pressed at this time. Returns whether the user pressed anything then. */
  public pressed(tabId: string, at: number): boolean {
    const last = this.#last.get(tabId);
    if (!last || last.at > at + SLACK_MS || at - last.at > NOTICES_MS) return false;
    last.onLeft = true;
    return true;
  }

  public leads(tabId: string): boolean {
    const last = this.#last.get(tabId);
    return last?.onLeft === true && Date.now() - last.at < LEADS_MS;
  }

  /** The user went elsewhere by other means. Without a tab: in all of them. */
  public forget(tabId?: string): void {
    if (tabId === undefined) this.#last.clear();
    else this.#last.delete(tabId);
  }
}
