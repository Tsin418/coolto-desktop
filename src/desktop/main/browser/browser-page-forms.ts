import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import type { BrowserPageHandoffView } from "../../shared/types.js";
import type { BrowserFillStart } from "../../shared/types/browser.js";
import type { BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import type { JobOfPages, SavedJobOfPage } from "./browser-current-job.js";
import { BrowserFormGuide } from "./browser-form-guide.js";
import { readFormPage } from "./browser-form-page-reader.js";
import { revealPageButton } from "./browser-field-reveal.js";
import { BrowserLeftButtons } from "./browser-left-buttons.js";
import type { ActiveTabContext, LeftButton } from "./browser-page-operator-ports.js";
import type { FormIntent } from "../../../browser/form-instructions.js";
import type { ReviewOutcome } from "../../../browser/types.js";
import { browserPageHandoff } from "../../../browser/browser-page-handoff.js";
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
}

/** After a press the page needs a moment to show what it did. */
const SETTLES_MS = 800;
const LOADS_MS = 8_000;

/** The application form on the open page: what it is about, and its way to the chat. */
export class BrowserPageForms {
  public readonly guide: BrowserFormGuide;
  /** The jobs belong to the user who is signed in on this computer. */
  #jobOfPages: JobOfPages = async () => undefined;
  #unnamed: string | undefined;
  /** Buttons the assistant does not press, and the tab whose answers were checked while they waited. */
  readonly #left: BrowserLeftButtons;
  #reviewed: { tabId: string; outcome: ReviewOutcome } | undefined;
  /** The tab whose button was pressed before the answers were checked: the chat goes on once, not twice. */
  #pressedIn: string | undefined;
  #wentOn = 0;
  #stopped = 0;
  #shown = "";

  public constructor(private readonly ports: BrowserPageFormsPorts) {
    this.guide = new BrowserFormGuide({
      page: () => this.#webPage(),
      read: readFormPage,
      goOn: (intent) => { this.#wentOn += 1; void this.#handOver(intent); },
      changed: () => ports.changed(),
    });
    this.#left = new BrowserLeftButtons({ done: (tabId, last) => { void this.#pressed(tabId, last); }, looked: () => this.#showWhenChanged() });
  }

  /** Marks the button on the page. False where nobody would see it, or a task of the assistant asks in its own way. */
  public leaveToUser({ tabId, webContents }: ActiveTabContext, button: LeftButton): boolean {
    if (this.#webPage()?.tabId !== tabId) return false;
    this.#left.add(tabId, webContents, button);
    return true;
  }

  /** The user checked the answers. Buttons that still wait come before the next page. */
  public reviewFinished(outcome: ReviewOutcome): void {
    const tabId = this.#webPage()?.tabId;
    const goesOn = tabId !== undefined && this.#pressedIn === tabId;
    this.#pressedIn = undefined;
    const waits = tabId !== undefined && this.#left.first(tabId) !== undefined;
    if (waits) this.#reviewed = { tabId, outcome };
    if (waits || !goesOn) void this.guide.reviewFinished(outcome, waits);
  }

  /** The user stopped the filling, or began anew. */
  public forgetLeft(): void {
    this.#stopped += 1;
    this.#reviewed = undefined;
    this.#pressedIn = undefined;
    this.#left.stop();
  }

  public stop(): void {
    this.guide.stop();
    this.forgetLeft();
  }

  /** "Done, go on", for a press that could not be seen. */
  public goOnAfterPress(): void {
    const tabId = this.#webPage()?.tabId;
    if (tabId && this.#left.first(tabId)) void this.#pressed(tabId, this.#left.drop(tabId));
  }

  public setJobLookup(lookup: JobOfPages): void { this.#jobOfPages = lookup; }

  public view(): BrowserPageFormView | null {
    const view = this.guide.view();
    const tabId = this.#webPage()?.tabId;
    // The review lies over the page, so its buttons cannot be pressed yet.
    const isFree = view?.notice !== "sent" && this.ports.review?.() !== "running";
    const left = tabId && isFree ? this.#left.first(tabId) : undefined;
    if (left) {
      return { form: false, ...view, notice: "press_by_hand", next: { text: left.text, ...(left.place ? { place: left.place } : {}) }, more: left.count - 1 };
    }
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
    const tabId = this.#webPage()?.tabId;
    if (!tabId || !this.#left.first(tabId)) { this.guide.dismiss(); return; }
    // Without the button the page is as done as it gets.
    this.#left.drop(tabId);
    if (this.#reviewed?.tabId === tabId) void this.guide.reviewFinished(this.#reviewed.outcome);
    this.#reviewed = undefined;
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
    this.forgetLeft();
    void this.#handOver("fill_form");
  }

  /** Asked for by the user: the frame's own address in its own tab, under the usual address rules. */
  public openEmbedded(): void {
    const form = this.guide.embeddedForm();
    if (form) this.ports.tabs()?.openFrom(form.tabId, form.url);
  }

  /** Asked for by the user, who then presses the button. */
  public showNextButton(): void {
    const tabId = this.#webPage()?.tabId;
    if (tabId && this.#left.first(tabId)) { void this.#left.show(tabId); return; }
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

  /** The bar follows the buttons, and the end of a review that nobody finished. */
  #showWhenChanged(): void {
    const now = JSON.stringify(this.view());
    if (now === this.#shown) return;
    this.#shown = now;
    this.ports.changed();
  }

  /** The user pressed what was left: the chat looks at the page again and goes on. */
  async #pressed(tabId: string, button: string): Promise<void> {
    this.#reviewed = undefined;
    const review = this.ports.review?.() ?? "none";
    if (review !== "none") this.#pressedIn = tabId;
    const [wentOn, stopped] = [this.#wentOn, this.#stopped];
    await delay(SETTLES_MS);
    while (this.ports.review?.() === "running") await delay(SETTLES_MS);
    const page = this.#webPage();
    // The user stopped the filling meanwhile, or turned to another tab.
    if (page?.tabId !== tabId || this.#stopped !== stopped) return;
    for (let waited = 0; waited < LOADS_MS && !page.contents.isDestroyed() && page.contents.isLoading(); waited += 200) await delay(200);
    await this.guide.look();
    const notice = this.guide.view()?.notice;
    // It sent the application, led to another one, or to the next page, which has its own way on.
    if (notice === "sent" || notice === "other_form" || this.#wentOn !== wentOn) return;
    this.guide.begin(true);
    this.ports.changed();
    await this.#handOver("pressed", button);
  }

  async #handOver(intent: FormIntent, button?: string): Promise<void> {
    const found = await this.jobOfPage();
    if (!found) return;
    const { page, job } = found;
    this.ports.handOver({ ...page, intent, ...(button ? { button } : {}), ...(job ? { job: {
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
