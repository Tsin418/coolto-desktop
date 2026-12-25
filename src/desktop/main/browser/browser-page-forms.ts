import type { WebContents } from "electron";

import { browserPageHandoff } from "../../../browser/browser-page-handoff.js";
import type { FormIntent } from "../../../browser/form-instructions.js";
import type { ReviewOutcome } from "../../../browser/types.js";
import type { BrowserPageHandoffView } from "../../shared/types.js";
import type { BrowserFillStart, BrowserFormShown } from "../../shared/types/browser.js";
import type { BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import type { JobOfPages, SavedJobOfPage } from "./browser-current-job.js";
import { revealPageButton } from "./browser-field-reveal.js";
import type { BrowserFillConsent } from "./browser-fill-consent.js";
import { formBarView } from "./browser-form-bar.js";
import { BrowserFormGuide } from "./browser-form-guide.js";
import { readFormPage } from "./browser-form-page-reader.js";
import { BrowserFormSearch } from "./browser-form-search.js";
import { BrowserLeftFlow } from "./browser-left-flow.js";
import type { PageOperationForms } from "./browser-page-operation.js";
import type { ActiveTabContext, LeftButton } from "./browser-page-operator-ports.js";
import type { BrowserTabManager } from "./browser-tab-manager.js";

export interface BrowserPageFormsPorts {
  tabs(): BrowserTabManager | undefined;
  /** A task of the assistant works in this window and leads through its forms itself. */
  taken(): boolean;
  mayWrite(): boolean;
  /** `written`: answers were filled in, and their review is still to come. */
  review?(): "running" | "written" | "none";
  /** `show`: something in the main window waits for the user. */
  handOver(page: BrowserPageHandoffView, show: boolean): void;
  changed(): void;
  /** The permission that the user's click on "fill in this form" gives. */
  consent?(): Pick<BrowserFillConsent, "about" | "offer" | "offerNext" | "forget" | "left" | "underWay" | "writes" | "answering"> | undefined;
  /** Brings the browser window forward. */
  focus?(): void;
}

interface GoesOn { ticket?: string | undefined; button?: string; /** The user has to allow it on a card. */ asks?: boolean }

/** The application form on the open page: what it is about, and its way to the chat. */
export class BrowserPageForms {
  public readonly guide: BrowserFormGuide;
  /** The jobs belong to the user who is signed in on this computer. */
  #jobOfPages: JobOfPages = async () => undefined;
  #unnamed: string | undefined;
  readonly #search: BrowserFormSearch;
  readonly #left: BrowserLeftFlow;
  /** The user closed the notice about the filling that still goes on. */
  #isQuiet = false;
  /** Goes up when the user stops or begins anew: what was on its way to the chat then stays here. */
  #stops = 0;
  #lastView = "";

  public constructor(private readonly ports: BrowserPageFormsPorts) {
    const page = () => this.#webPage();
    this.guide = new BrowserFormGuide({
      page, read: readFormPage, changed: () => this.#changed(),
      goOn: (intent) => { this.#left.wentOn(); void this.#handOver(intent); },
    });
    this.#search = new BrowserFormSearch({
      tabs: () => ports.tabs(), taken: () => ports.taken(), page, guide: this.guide, jobOfPages: (trail) => this.#jobOfPages(trail),
      fill: (clicked) => this.fill(clicked), focus: () => ports.focus?.(), changed: () => this.#changed(),
    });
    this.#left = new BrowserLeftFlow({
      page, guide: this.guide, review: () => ports.review?.() ?? "none", answering: () => ports.consent?.()?.answering() ?? false,
      goOn: (button, seen) => { void this.#handOver("pressed", { button, asks: !seen }); }, changed: () => this.#showWhenChanged(),
    });
  }

  /** What the work on a page tells the forms, and asks them. */
  public link(): PageOperationForms {
    return {
      onReviewed: (outcome) => this.reviewFinished(outcome),
      onNextLeft: () => { void this.guide.nextLeftToUser(); },
      onLeftToUser: (context, button) => this.leaveToUser(context, button),
      onFill: (more) => this.guide.settled(more),
      onStopped: () => this.stopped(),
      ledByUser: (tabId) => this.#left.leads(tabId),
      waitsOnPage: (tabId) => this.#left.waitsIn(tabId),
    };
  }

  public leaveToUser(context: ActiveTabContext, button: LeftButton): boolean { return this.#left.leave(context, button); }

  public reviewFinished(outcome: ReviewOutcome): void {
    // Everything turned down: the user does not want this form filled.
    if (outcome.acceptedCount === 0) this.ports.consent?.()?.forget();
    this.#left.reviewFinished(outcome);
  }

  /** The user stopped the filling: nothing of it goes on by itself, whatever is pressed or opened next. */
  public stopped(): void { this.#clear(); }

  /** The browser window is gone, and with it what was waited for in it. */
  public closed(): void {
    this.#clear();
    this.guide.stop();
  }

  /** The user leads the tab elsewhere. `typed`: to an address that may be anything. */
  public wentElsewhere(typed = false): void {
    const tabId = this.ports.tabs()?.activeTab()?.id;
    if (!tabId) return;
    this.ports.consent?.()?.left(tabId);
    this.#left.elsewhere(tabId);
    if (typed) this.#clear(tabId);
  }

  /** "Done, go on", for a press that could not be seen. */
  public goOnAfterPress(clicked = true): void { this.#left.goOnAfterPress(clicked); }

  public setJobLookup(lookup: JobOfPages): void { this.#jobOfPages = lookup; }

  public view(): BrowserPageFormView | null {
    const active = this.ports.tabs()?.activeTab()?.id;
    const tabId = this.#webPage()?.tabId;
    this.#search.onScreen(active);
    // The review lies over the page: nothing is written, and its buttons cannot be pressed yet.
    const isFree = tabId !== undefined && this.ports.review?.() !== "running";
    const view = formBarView(this.guide.view(), {
      writes: isFree && !this.#isQuiet && this.ports.consent?.()?.writes() === true,
      left: isFree ? this.#left.first(tabId) : undefined, waits: active !== undefined && this.#search.waitsIn(active),
    });
    // Only beside the question it came from: a later notice is about another page, maybe another job.
    const asked = view?.notice === "ready" || view?.notice === "sent";
    return view && asked && this.#unnamed === tabId ? { ...view, askCompany: true } : view;
  }

  /** "I submitted it" about a job without a company: the bar asks for the name where it stands. */
  public askCompany(): void {
    this.#unnamed = this.#webPage()?.tabId;
    this.ports.changed();
  }

  public dismiss(): void {
    const notice = this.view()?.notice;
    this.#unnamed = undefined;
    this.#isQuiet = notice === "filling" || notice === "continuing";
    const checked = this.#clear(this.#webPage()?.tabId);
    if (notice !== "press_by_hand") this.guide.dismiss();
    // Without the button the page is as done as it gets.
    else if (checked) void this.guide.reviewFinished(checked);
  }

  /** Asked for in the apply panel, right after it opened the page of the job or found its form. */
  public fillForJob(jdId: string, waitMs = 10_000, everyMs = 500): Promise<BrowserFillStart> {
    return this.#search.fill(jdId, waitMs, everyMs);
  }

  /** The apply panel was closed or shows another job: nothing starts by itself for this one any more. */
  public stopWaiting(jdId: string): void { this.#search.stop(jdId); }

  /** A tab that already shows the form of this job comes forward, so that no second one is opened. */
  public showFormTab(job: { jdId: string; url: string }, clicked = true): Promise<BrowserFormShown> {
    return this.#search.show(job, clicked);
  }

  /** At a click of the user, here or in the apply panel. `clicked`: the app saw it; else the chat asks on a card. */
  public fill(clicked = true): void {
    const consent = this.ports.consent?.();
    this.#search.stop();
    // The second click of a double click: the form is being filled already.
    if (!this.#webPage() || consent?.underWay()) return;
    this.#unnamed = undefined;
    this.#clear();
    const ticket = clicked ? consent?.offer() : undefined;
    this.guide.begin();
    void this.#handOver("fill_form", { ticket });
    this.ports.changed();
  }

  /** Asked for by the user: the frame's own address in its own tab, under the usual address rules. */
  public openEmbedded(): void {
    const form = this.guide.embeddedForm();
    if (form) this.#search.opened(form.url);
    if (form) this.ports.tabs()?.openFrom(form.tabId, form.url);
  }

  /** Asked for by the user, who then presses the button. */
  public showNextButton(): void {
    const tabId = this.#webPage()?.tabId;
    if (tabId && this.#left.first(tabId)) { this.#left.show(tabId); return; }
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

  /** Nothing of before goes on by itself. `tabId`: only what belongs to this tab, except the wait for a form. */
  #clear(tabId?: string): ReviewOutcome | undefined {
    this.#stops += 1;
    this.#search.stop();
    this.ports.consent?.()?.forget(tabId);
    return this.#left.forget(tabId);
  }

  #changed(): void {
    const tabId = this.#webPage()?.tabId;
    // The application is there: what waited for the user on this page is over.
    if (tabId && this.guide.view()?.notice === "sent") {
      this.#left.forget(tabId);
      if (this.#search.waitsIn(tabId)) this.#search.stop();
    }
    this.ports.changed();
  }

  /** The bar follows the buttons, and the end of a review that nobody finished. */
  #showWhenChanged(): void {
    const now = JSON.stringify(this.view());
    if (now === this.#lastView) return;
    this.#lastView = now;
    this.ports.changed();
  }

  async #handOver(intent: FormIntent, { ticket: given, button, asks = false }: GoesOn = {}): Promise<void> {
    const [tabId, stops] = [this.#webPage()?.tabId, this.#stops];
    const found = await this.jobOfPage();
    if (!found || stops !== this.#stops) return;
    const { page, job } = found;
    const consent = this.ports.consent?.();
    if (given) consent?.about(job?.jdId);
    // A next page, and what follows a press on this one, is covered by the click only while it is the same job's.
    const ticket = given ?? (intent === "fill_form" || asks ? undefined : consent?.offerNext(job?.jdId));
    this.#isQuiet = false;
    // With a ticket nothing waits in the main window: the user stays on the form.
    this.ports.handOver({ ...page, intent, ...(tabId ? { tabId } : {}), ...(button ? { button } : {}), ...(ticket ? { ticket } : {}), ...(job ? { job: {
      jdId: job.jdId, title: job.title, company: job.company, ...(job.resume ? { resumeTitle: job.resume.title } : {}),
      ...(job.referral ? { referral: job.referral } : {}),
    } } : {}) }, !ticket && (intent === "fill_form" || !this.ports.mayWrite()));
    this.ports.changed();
  }

  #webPage(): { tabId: string; contents: WebContents } | undefined {
    const tab = this.ports.tabs()?.activeTab();
    const contents = tab?.view.webContents;
    if (!tab || !contents || contents.isDestroyed() || this.ports.taken() || !/^https?:/u.test(contents.getURL())) return undefined;
    return { tabId: tab.id, contents };
  }
}
