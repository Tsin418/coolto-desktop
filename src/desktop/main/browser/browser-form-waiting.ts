import type { WebContents } from "electron";

import type { SavedJobOfPage } from "./browser-current-job.js";
import { isSameSite } from "./browser-form-other.js";

export interface FormWaitingPorts {
  page(): { tabId: string; contents: WebContents } | undefined;
  /** The addresses that led to the page of a tab, the latest first. */
  trail(tabId: string): string[];
  jobOfPage(trail: readonly string[]): Promise<SavedJobOfPage | undefined>;
  hasForm(): Promise<boolean>;
  fill(): void;
  /** The form stands on a site the user had not seen at the click: only a click there allows writing on it. */
  otherSite(): void;
  changed(): void;
}

const WAITS_MS = 15 * 60_000;

/**
 * "Fill in this form" was clicked on a page that shows no form yet. Once the user has gone on to it,
 * here or in a new tab, it is filled without a second click. Only a page that came from this job, on
 * the site of the click, counts, and only after the user did something: a page cannot move itself
 * into being filled.
 */
export class BrowserFormWaiting {
  /** `site`: an address on the site the click was about. */
  #wait: { jdId: string; until: number; site: string; tabId?: string | undefined } | undefined;
  #timer: ReturnType<typeof setInterval> | undefined;
  #acted = false;
  #looking = false;
  readonly #heard = new WeakSet<WebContents>();

  public constructor(private readonly ports: FormWaitingPorts) {}

  /** From now on it is wanted; `watch` starts looking. */
  public arm(jdId: string, site: string): void {
    this.stop();
    this.#wait = { jdId, until: Date.now() + WAITS_MS, site };
    this.#acted = false;
  }

  public watch(everyMs = 1_000): void {
    if (!this.#wait || this.#timer) return;
    this.#wait.tabId = this.ports.page()?.tabId;
    this.#timer = setInterval(() => { void this.check(); }, everyMs);
    this.#timer.unref?.();
    this.ports.changed();
  }

  /** Still wanted: the user has neither stopped it nor turned to something else. */
  public isFor(jdId: string): boolean { return this.#wait?.jdId === jdId; }

  /** The page of this tab is where the user goes on from. */
  public waitsIn(tabId: string): boolean { return this.#timer !== undefined && this.#wait?.tabId === tabId; }

  /** The user opened a form that a page embeds from another site, by a button that names that site. */
  public opened(url: string): void {
    this.#acted = true;
    if (this.#wait) this.#wait.site = url;
  }

  /** `jdId`: only when it waits for the form of this job. */
  public stop(jdId?: string): void {
    if (!this.#wait || (jdId && this.#wait.jdId !== jdId)) return;
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#wait = undefined;
    this.ports.changed();
  }

  public async check(): Promise<void> {
    const wait = this.#wait;
    if (!wait || this.#looking) return;
    if (Date.now() > wait.until) return this.stop();
    const page = this.ports.page();
    if (!page || page.contents.isLoading()) return;
    this.heed(page.contents);
    this.#looking = true;
    try {
      const url = page.contents.getURL();
      const job = await this.ports.jobOfPage(this.ports.trail(page.tabId));
      if (job?.jdId !== wait.jdId || this.#wait !== wait) return;
      if (wait.tabId !== page.tabId) {
        wait.tabId = page.tabId;
        this.ports.changed();
      }
      const form = await this.ports.hasForm();
      // What was looked at must still be what is there.
      if (this.#wait !== wait || !form || !this.#acted) return;
      if (this.ports.page()?.tabId !== page.tabId || page.contents.getURL() !== url) return;
      this.stop();
      if (isSameSite(wait.site, url)) this.ports.fill();
      else this.ports.otherSite();
    } catch { /* A page that is being replaced is looked at again. */ } finally {
      this.#looking = false;
    }
  }

  /** Notices what the user does on this page from now on. */
  public heed(contents: WebContents | undefined): void {
    if (!contents || this.#heard.has(contents) || !contents.on) return;
    this.#heard.add(contents);
    contents.on("before-mouse-event", (_event, mouse) => { if (mouse.type === "mouseDown") this.#acted = true; });
    contents.on("before-input-event", (_event, input) => { if (input.type === "keyDown") this.#acted = true; });
  }
}
