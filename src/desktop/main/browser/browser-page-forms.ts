import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import type { BrowserPageHandoffView } from "../../shared/types.js";
import type { BrowserFillStart } from "../../shared/types/browser.js";
import type { BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import type { JobOfPages, SavedJobOfPage } from "./browser-current-job.js";
import { BrowserFormGuide } from "./browser-form-guide.js";
import { readFormPage } from "./browser-form-page-reader.js";
import { revealPageButton } from "./browser-field-reveal.js";
import { browserPageHandoff } from "../../../browser/browser-page-handoff.js";
import type { BrowserTabManager } from "./browser-tab-manager.js";

export interface BrowserPageFormsPorts {
  tabs(): BrowserTabManager | undefined;
  /** A task of the assistant works in this window and leads through its forms itself. */
  taken(): boolean;
  mayWrite(): boolean;
  /** `show`: something in the main window waits for the user. */
  handOver(page: BrowserPageHandoffView, show: boolean): void;
  changed(): void;
}

/** The application form on the open page: what it is about, and its way to the chat. */
export class BrowserPageForms {
  public readonly guide: BrowserFormGuide;
  /** The jobs belong to the user who is signed in on this computer. */
  #jobOfPages: JobOfPages = async () => undefined;
  #unnamed: string | undefined;

  public constructor(private readonly ports: BrowserPageFormsPorts) {
    this.guide = new BrowserFormGuide({
      page: () => this.#webPage(),
      read: readFormPage,
      goOn: (intent) => { void this.#handOver(intent); },
      changed: () => ports.changed(),
    });
  }

  public setJobLookup(lookup: JobOfPages): void { this.#jobOfPages = lookup; }

  public view(): BrowserPageFormView | null {
    const view = this.guide.view();
    // Only beside the question it came from: a later notice is about another page, maybe another job.
    const asked = view?.notice === "ready" || view?.notice === "sent";
    return asked && this.#unnamed === this.#webPage()?.tabId ? { ...view, askCompany: true } : view;
  }

  /** "I submitted it" about a job without a company: the bar asks for the name where it stands. */
  public askCompany(): void {
    this.#unnamed = this.#webPage()?.tabId;
    this.ports.changed();
  }

  public dismiss(): void {
    this.#unnamed = undefined;
    this.guide.dismiss();
  }

  /**
   * Asked for in the apply panel of the main window, right after it opened the job page. Waits for the page
   * to be there and fills it only when it shows a form; a job description or a sign-in page does not.
   */
  public async fillWhenShown(waitMs = 10_000, everyMs = 500): Promise<BrowserFillStart> {
    let tabId: string | undefined;
    for (let waited = 0; ; waited += everyMs) {
      if (this.ports.taken()) return "busy";
      const page = this.#webPage();
      // The user turned to another tab meanwhile: that one is not what was asked for.
      if (tabId && page && page.tabId !== tabId) return "no_form";
      if (page && !page.contents.isLoading()) {
        tabId = page.tabId;
        await this.guide.look();
        if (this.guide.view()?.form) {
          this.fill();
          return "filling";
        }
      }
      if (waited >= waitMs) return this.guide.view()?.embedded ? "embedded" : "no_form";
      await delay(everyMs);
    }
  }

  public fill(): void {
    this.#unnamed = undefined;
    this.guide.begin();
    void this.#handOver("fill_form");
  }

  /** Asked for by the user: the frame's own address in its own tab, under the usual address rules. */
  public openEmbedded(): void {
    const form = this.guide.embeddedForm();
    if (form) this.ports.tabs()?.openFrom(form.tabId, form.url);
  }

  /** Asked for by the user, who then presses the button. */
  public showNextButton(): void {
    const button = this.guide.nextButton();
    if (button) void revealPageButton(button.contents, button.text);
  }

  /** The saved job of the open page, or of the form filled in before, found by the pages that led to it. */
  public async jobOfPage(filledAt?: string): Promise<{ page: BrowserPageHandoffView; job: SavedJobOfPage | undefined } | undefined> {
    const tabs = this.ports.tabs();
    const tab = tabs?.activeTab();
    const page = tab && browserPageHandoff(tab.getState());
    if (!tabs || !page) return undefined;
    const trail = tabs.trail(tab.id);
    const from = filledAt ? Math.max(0, trail.indexOf(filledAt)) : 0;
    const form = from > 0 ? browserPageHandoff({ title: page.title, url: filledAt! }) : null;
    return { page: form ?? page, job: await this.#jobOfPages(trail.slice(from)).catch(() => undefined) };
  }

  async #handOver(intent: "fill_form" | "press_next" | "next_page"): Promise<void> {
    const found = await this.jobOfPage();
    if (!found) return;
    const { page, job } = found;
    this.ports.handOver({ ...page, intent, ...(job ? { job: {
      title: job.title, company: job.company, ...(job.resume ? { resumeTitle: job.resume.title } : {}),
      ...(job.referral ? { referral: job.referral } : {}),
    } } : {}) }, intent === "fill_form" || !this.ports.mayWrite());
  }

  #webPage(): { tabId: string; contents: WebContents } | undefined {
    const tab = this.ports.tabs()?.activeTab();
    const contents = tab?.view.webContents;
    if (!tab || !contents || contents.isDestroyed() || this.ports.taken() || !/^https?:/u.test(contents.getURL())) return undefined;
    return { tabId: tab.id, contents };
  }
}
