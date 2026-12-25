import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import type { BrowserFillStart, BrowserFormShown } from "../../shared/types/browser.js";
import type { JobOfPages } from "./browser-current-job.js";
import type { BrowserFormGuide } from "./browser-form-guide.js";
import { isSameSite } from "./browser-form-other.js";
import { readFormPage } from "./browser-form-page-reader.js";
import { findFormTab } from "./browser-form-tab.js";
import { BrowserFormWaiting } from "./browser-form-waiting.js";
import type { BrowserTabManager } from "./browser-tab-manager.js";

export interface FormSearchPorts {
  tabs(): BrowserTabManager | undefined;
  taken(): boolean;
  page(): { tabId: string; contents: WebContents } | undefined;
  guide: Pick<BrowserFormGuide, "look" | "view" | "ask">;
  jobOfPages: JobOfPages;
  /** `clicked`: the app saw the click that asked for it. */
  fill(clicked: boolean): void;
  focus(): void;
  changed(): void;
}

interface AskedForm { jdId: string; url: string; clicked: boolean; tabId?: string }

/** Gets from the job in the apply panel to its form: in a tab that is open already, or once the user is there. */
export class BrowserFormSearch {
  /** When each tab was last on screen, for choosing among several. */
  readonly #shown = new Map<string, number>();
  #showings = 0;
  readonly #waiting: BrowserFormWaiting;
  /** The job whose form the apply panel asked for last, and the open tab that was found to show it. */
  #asked: AskedForm | undefined;

  public constructor(private readonly ports: FormSearchPorts) {
    this.#waiting = new BrowserFormWaiting({
      page: () => ports.page(),
      trail: (tabId) => ports.tabs()?.trail(tabId) ?? [],
      jobOfPage: (trail) => ports.jobOfPages(trail),
      hasForm: async () => { await ports.guide.look(); return Boolean(ports.guide.view()?.form); },
      fill: () => ports.fill(true),
      otherSite: () => ports.guide.ask("other_site"),
      changed: () => ports.changed(),
    });
  }

  public onScreen(tabId: string | undefined): void { if (tabId) this.#shown.set(tabId, ++this.#showings); }

  public waitsIn(tabId: string): boolean { return this.#waiting.waitsIn(tabId); }

  /** The user opened a form that a page embeds from another site. */
  public opened(url: string): void { this.#waiting.opened(url); }

  /** `jdId`: only what is meant for this job. Else nothing starts by itself any more. */
  public stop(jdId?: string): void {
    if (jdId === undefined || this.#asked?.jdId === jdId) this.#asked = undefined;
    this.#waiting.stop(jdId);
  }

  /** A tab that already shows the form of this job comes forward, so that no second one is opened. */
  public async show(job: { jdId: string; url: string }, clicked: boolean): Promise<BrowserFormShown> {
    const asked: AskedForm = this.#asked = { ...job, clicked };
    const tabs = this.ports.tabs();
    if (!tabs || this.ports.taken()) return "none";
    const open = tabs.allTabs().filter((tab) => /^https?:/u.test(tab.view.webContents.getURL()))
      .sort((left, right) => (this.#shown.get(right.id) ?? 0) - (this.#shown.get(left.id) ?? 0))
      .map((tab) => ({ tabId: tab.id, contents: tab.view.webContents }));
    const found = await findFormTab({ tabs: open, read: readFormPage, trail: (tabId) => tabs.trail(tabId),
      jobOfPage: (trail) => this.ports.jobOfPages(trail), job });
    if (this.#asked !== asked || !found) return "none";
    if (found.sure) asked.tabId = found.tabId;
    tabs.select(found.tabId);
    this.ports.focus();
    return found.sure ? "shown" : "unsure";
  }

  /**
   * Right after the panel opened the page of the job or found its form. Waits for the page to be there and
   * fills it only when it shows a form; a job description or a sign-in page does not. Without a form it waits
   * for the user to get there, until the user turns to something else.
   */
  public async fill(jdId: string, waitMs: number, everyMs: number): Promise<BrowserFillStart> {
    const asked = this.#asked;
    this.#asked = undefined;
    if (asked?.jdId !== jdId) return "no_form";
    this.#waiting.arm(jdId, asked.url);
    const started = await this.#fillWhenShown(asked, waitMs, everyMs);
    if (started === "busy" || started === "other_site" || !asked.clicked) this.#waiting.stop(jdId);
    else if (started !== "filling") this.#waiting.watch();
    return started;
  }

  async #fillWhenShown(asked: AskedForm, waitMs: number, everyMs: number): Promise<BrowserFillStart> {
    const { guide } = this.ports;
    let tabId = asked.tabId;
    for (let waited = 0; ; waited += everyMs) {
      if (this.ports.taken()) return "busy";
      if (!this.#waiting.isFor(asked.jdId)) return "no_form";
      const page = this.ports.page();
      // The user may go on to the form, also in a new tab, while this still looks.
      this.#waiting.heed(page?.contents);
      // The user turned to another tab meanwhile: that one is not what was asked for.
      if (tabId && page && page.tabId !== tabId) return "no_form";
      if (page && !page.contents.isLoading()) {
        tabId = page.tabId;
        const url = page.contents.getURL();
        await guide.look();
        const mine = guide.view()?.form && (asked.tabId === tabId ||
          (await this.ports.jobOfPages(this.ports.tabs()?.trail(tabId) ?? []).catch(() => undefined))?.jdId === asked.jdId);
        // What was looked at must still be what is there, and still be wanted.
        if (mine && this.#waiting.isFor(asked.jdId) && this.ports.page()?.tabId === tabId && page.contents.getURL() === url) {
          if (asked.tabId !== tabId && !isSameSite(asked.url, url)) {
            guide.ask("other_site");
            return "other_site";
          }
          this.ports.fill(asked.clicked);
          return "filling";
        }
      }
      if (waited >= waitMs) return guide.view()?.embedded ? "embedded" : "no_form";
      await delay(everyMs);
    }
  }
}
