import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import type { ReviewOutcome } from "../../../browser/types.js";
import type { BrowserPageHandoffView } from "../../shared/types.js";
import type { BrowserFillStart, BrowserFormShown } from "../../shared/types/browser.js";
import type { BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import type { JobOfPages, SavedJobOfPage } from "./browser-current-job.js";
import type { BrowserFillConsent } from "./browser-fill-consent.js";
import { BrowserFormGuide } from "./browser-form-guide.js";
import { isSameSite } from "./browser-form-other.js";
import { readFormPage } from "./browser-form-page-reader.js";
import { findFormTab } from "./browser-form-tab.js";
import { BrowserFormWaiting } from "./browser-form-waiting.js";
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
  /** The permission that the user's click on "fill in this form" gives. */
  consent?(): Pick<BrowserFillConsent, "about" | "offer" | "offerNext" | "forget" | "left" | "underWay"> | undefined;
  /** Brings the browser window forward. */
  focus?(): void;
}

interface AskedForm { jdId: string; url: string; clicked: boolean; tabId?: string }

/** The application form on the open page: what it is about, and its way to the chat. */
export class BrowserPageForms {
  public readonly guide: BrowserFormGuide;
  /** The jobs belong to the user who is signed in on this computer. */
  #jobOfPages: JobOfPages = async () => undefined;
  #unnamed: string | undefined;
  /** When each tab was last on screen, for choosing among several. */
  readonly #shown = new Map<string, number>();
  #showings = 0;
  readonly #waiting: BrowserFormWaiting;
  /** The job whose form the apply panel asked for last, and the open tab that was found to show it. */
  #asked: AskedForm | undefined;

  public constructor(private readonly ports: BrowserPageFormsPorts) {
    this.guide = new BrowserFormGuide({
      page: () => this.#webPage(),
      read: readFormPage,
      goOn: (intent) => { void this.#handOver(intent); },
      changed: () => ports.changed(),
    });
    this.#waiting = new BrowserFormWaiting({
      page: () => this.#webPage(),
      trail: (tabId) => ports.tabs()?.trail(tabId) ?? [],
      jobOfPage: (trail) => this.#jobOfPages(trail),
      hasForm: async () => { await this.guide.look(); return Boolean(this.guide.view()?.form); },
      fill: () => this.fill(),
      otherSite: () => this.guide.ask("other_site"),
      changed: () => ports.changed(),
    });
  }

  public setJobLookup(lookup: JobOfPages): void { this.#jobOfPages = lookup; }

  public view(): BrowserPageFormView | null {
    const active = this.ports.tabs()?.activeTab()?.id;
    if (active) this.#shown.set(active, ++this.#showings);
    let view = this.guide.view();
    if (active && !view?.form && !view?.notice && this.#waiting.waitsIn(active)) view = { form: false, ...view, notice: "waiting" };
    // Only beside the question it came from: a later notice is about another page, maybe another job.
    const asked = view?.notice === "ready" || view?.notice === "sent";
    return view && asked && this.#unnamed === this.#webPage()?.tabId ? { ...view, askCompany: true } : view;
  }

  /** "I submitted it" about a job without a company: the bar asks for the name where it stands. */
  public askCompany(): void {
    this.#unnamed = this.#webPage()?.tabId;
    this.ports.changed();
  }

  public dismiss(): void {
    this.#unnamed = undefined;
    this.#waiting.stop();
    this.ports.consent?.()?.forget();
    this.guide.dismiss();
  }

  /**
   * Asked for in the apply panel, right after it opened the page of the job or found its form. Waits for the
   * page to be there and fills it only when it shows a form; a job description or a sign-in page does not.
   * Without a form it waits for the user to get there, until the user turns to something else.
   */
  public async fillForJob(jdId: string, waitMs = 10_000, everyMs = 500): Promise<BrowserFillStart> {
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
    let tabId = asked.tabId;
    for (let waited = 0; ; waited += everyMs) {
      if (this.ports.taken()) return "busy";
      if (!this.#waiting.isFor(asked.jdId)) return "no_form";
      const page = this.#webPage();
      // The user may go on to the form, also in a new tab, while this still looks.
      this.#waiting.heed(page?.contents);
      // The user turned to another tab meanwhile: that one is not what was asked for.
      if (tabId && page && page.tabId !== tabId) return "no_form";
      if (page && !page.contents.isLoading()) {
        tabId = page.tabId;
        const url = page.contents.getURL();
        await this.guide.look();
        const mine = this.guide.view()?.form && (asked.tabId === tabId ||
          (await this.#jobOfPages(this.ports.tabs()?.trail(tabId) ?? []).catch(() => undefined))?.jdId === asked.jdId);
        // What was looked at must still be what is there, and still be wanted.
        if (mine && this.#waiting.isFor(asked.jdId) && this.#webPage()?.tabId === tabId && page.contents.getURL() === url) {
          if (asked.tabId !== tabId && !isSameSite(asked.url, url)) {
            this.guide.ask("other_site");
            return "other_site";
          }
          this.fill(asked.clicked);
          return "filling";
        }
      }
      if (waited >= waitMs) return this.guide.view()?.embedded ? "embedded" : "no_form";
      await delay(everyMs);
    }
  }

  /** The apply panel was closed or shows another job: nothing starts by itself for this one any more. */
  public stopWaiting(jdId: string): void {
    if (this.#asked?.jdId === jdId) this.#asked = undefined;
    this.#waiting.stop(jdId);
  }

  /** A tab that already shows the form of this job comes forward, so that no second one is opened. */
  public async showFormTab(job: { jdId: string; url: string }, clicked = true): Promise<BrowserFormShown> {
    const asked: AskedForm = this.#asked = { ...job, clicked };
    const tabs = this.ports.tabs();
    if (!tabs || this.ports.taken()) return "none";
    const open = tabs.allTabs().filter((tab) => /^https?:/u.test(tab.view.webContents.getURL()))
      .sort((left, right) => (this.#shown.get(right.id) ?? 0) - (this.#shown.get(left.id) ?? 0))
      .map((tab) => ({ tabId: tab.id, contents: tab.view.webContents }));
    const found = await findFormTab({ tabs: open, read: readFormPage, trail: (tabId) => tabs.trail(tabId),
      jobOfPage: (trail) => this.#jobOfPages(trail), job });
    if (this.#asked !== asked || !found) return "none";
    if (found.sure) asked.tabId = found.tabId;
    tabs.select(found.tabId);
    this.ports.focus?.();
    return found.sure ? "shown" : "unsure";
  }

  /** At a click of the user, here or in the apply panel. `clicked`: the app saw it; else the chat asks on a card. */
  public fill(clicked = true): void {
    const consent = this.ports.consent?.();
    this.#waiting.stop();
    // The second click of a double click: the form is being filled already.
    if (!this.#webPage() || consent?.underWay()) return;
    this.#unnamed = undefined;
    const ticket = clicked ? consent?.offer() : undefined;
    this.guide.begin(Boolean(ticket));
    void this.#handOver("fill_form", ticket);
    this.ports.changed();
  }

  /** The user leads the tab elsewhere. `typed`: to an address that may be anything. */
  public wentElsewhere(typed = false): void {
    this.ports.consent?.()?.left();
    if (typed) this.#waiting.stop();
  }

  /** The browser window is gone, and with it what was waited for in it. */
  public closed(): void {
    this.#asked = undefined;
    this.#waiting.stop();
    this.guide.stop();
  }

  public reviewed(outcome: ReviewOutcome): void {
    // Everything turned down: the user does not want this form filled.
    if (outcome.acceptedCount === 0) this.ports.consent?.()?.forget();
    void this.guide.reviewFinished(outcome);
  }

  /** Asked for by the user: the frame's own address in its own tab, under the usual address rules. */
  public openEmbedded(): void {
    const form = this.guide.embeddedForm();
    if (form) this.#waiting.opened(form.url);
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

  async #handOver(intent: "fill_form" | "press_next" | "next_page", given?: string): Promise<void> {
    const tabId = this.#webPage()?.tabId;
    const found = await this.jobOfPage();
    if (!found) return;
    const { page, job } = found;
    const consent = this.ports.consent?.();
    if (given) consent?.about(job?.jdId);
    // A next page is covered by the click only while it is the same job's.
    const ticket = given ?? (intent === "fill_form" ? undefined : consent?.offerNext(job?.jdId));
    // With a ticket nothing waits in the main window: the user stays on the form.
    this.ports.handOver({ ...page, intent, ...(tabId ? { tabId } : {}), ...(ticket ? { ticket } : {}), ...(job ? { job: {
      jdId: job.jdId, title: job.title, company: job.company, ...(job.resume ? { resumeTitle: job.resume.title } : {}),
      ...(job.referral ? { referral: job.referral } : {}),
    } } : {}) }, !ticket && (intent === "fill_form" || !this.ports.mayWrite()));
  }

  #webPage(): { tabId: string; contents: WebContents } | undefined {
    const tab = this.ports.tabs()?.activeTab();
    const contents = tab?.view.webContents;
    if (!tab || !contents || contents.isDestroyed() || this.ports.taken() || !/^https?:/u.test(contents.getURL())) return undefined;
    return { tabId: tab.id, contents };
  }
}
