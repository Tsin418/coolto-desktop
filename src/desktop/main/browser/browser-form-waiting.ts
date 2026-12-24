import type { WebContents } from "electron";

import type { SavedJobOfPage } from "./browser-current-job.js";
import { namesAnotherJob } from "./browser-form-other.js";

export interface FormWaitingPorts {
  page(): { tabId: string; contents: WebContents } | undefined;
  /** The addresses that led to the page of a tab, the latest first. */
  trail(tabId: string): string[];
  jobOfPage(trail: readonly string[]): Promise<SavedJobOfPage | undefined>;
  hasForm(): Promise<boolean>;
  fill(): void;
}

const WAITS_MS = 15 * 60_000;

/**
 * "Fill in this form" was clicked on a page that shows no form yet. Once the user has gone on to it,
 * here or in a new tab, it is filled without a second click. Only a page that came from this job
 * counts, and only after the user did something: a page cannot move itself into being filled.
 */
export class BrowserFormWaiting {
  #wait: { jdId: string; until: number; from?: string } | undefined;
  #timer: ReturnType<typeof setInterval> | undefined;
  #acted = false;
  #looking = false;
  readonly #heard = new WeakSet<WebContents>();

  public constructor(private readonly ports: FormWaitingPorts) {}

  /** Listens from now on; `watch` starts looking. */
  public arm(jdId: string): void {
    this.stop();
    this.#wait = { jdId, until: Date.now() + WAITS_MS };
    this.#acted = false;
    this.#listen(this.ports.page()?.contents);
  }

  public watch(everyMs = 1_000): void {
    if (!this.#wait || this.#timer) return;
    this.#timer = setInterval(() => { void this.check(); }, everyMs);
    this.#timer.unref?.();
  }

  /** The user did something that leads on: a click on the page, or on a button of the browser. */
  public acted(): void { this.#acted = true; }

  public stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#wait = undefined;
  }

  public async check(): Promise<void> {
    const wait = this.#wait;
    if (!wait || this.#looking) return;
    if (Date.now() > wait.until) return this.stop();
    const page = this.ports.page();
    if (!page || page.contents.isLoading()) return;
    this.#listen(page.contents);
    this.#looking = true;
    try {
      const trail = this.ports.trail(page.tabId);
      const url = page.contents.getURL();
      const job = await this.ports.jobOfPage(trail);
      // A saved link may redirect; then the page one step after it still counts.
      const mine = job ? job.jdId === wait.jdId
        : wait.from !== undefined && trail[1] === wait.from && !namesAnotherJob(wait.from, url);
      if (!mine || this.#wait !== wait) return;
      const form = await this.ports.hasForm();
      if (this.#wait !== wait) return;
      if (!form) wait.from = url;
      else if (this.#acted) {
        this.stop();
        this.ports.fill();
      }
    } catch { /* A page that is being replaced is looked at again. */ } finally {
      this.#looking = false;
    }
  }

  #listen(contents: WebContents | undefined): void {
    if (!contents || this.#heard.has(contents) || !contents.on) return;
    this.#heard.add(contents);
    contents.on("before-mouse-event", (_event, mouse) => { if (mouse.type === "mouseDown") this.#acted = true; });
    contents.on("before-input-event", (_event, input) => { if (input.type === "keyDown") this.#acted = true; });
  }
}
