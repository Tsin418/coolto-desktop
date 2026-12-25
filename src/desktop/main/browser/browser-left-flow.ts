import { setTimeout as delay } from "node:timers/promises";

import type { WebContents } from "electron";

import type { ReviewOutcome } from "../../../browser/types.js";
import type { BrowserFormGuide } from "./browser-form-guide.js";
import { BrowserLeftButtons, type LeftButtonView } from "./browser-left-buttons.js";
import type { ActiveTabContext, LeftButton } from "./browser-page-operator-ports.js";
import { BrowserUserLead } from "./browser-user-lead.js";

export interface LeftFlowPorts {
  page(): { tabId: string; contents: WebContents } | undefined;
  guide: Pick<BrowserFormGuide, "look" | "view" | "begin" | "reviewFinished">;
  /** `written`: answers were filled in, and their review is still to come. */
  review(): "running" | "written" | "none";
  /** The answer that a click on "fill in this form" started is still being written. */
  answering(): boolean;
  /** `seen`: the user was seen to press it. Without that nothing is written before the user allows it. */
  goOn(button: string, seen: boolean): void;
  changed(): void;
}

/** After a press the page needs a moment to show what it did. */
const SETTLES_MS = 800;
const LOADS_MS = 8_000;

/** The buttons of a page that the assistant leaves to the user, and how the chat goes on once they are pressed. */
export class BrowserLeftFlow {
  readonly #lead = new BrowserUserLead();
  readonly #buttons: BrowserLeftButtons;
  /** The tab whose answers were checked while buttons waited. */
  #reviewed: { tabId: string; outcome: ReviewOutcome } | undefined;
  /** The tab whose button was pressed before the answers were checked: the chat goes on once, not twice. */
  #pressedIn: string | undefined;
  /** The press that the chat is about to go on after. A later one, or the user's stop, takes its place. */
  #next: { tabId: string } | undefined;
  #wentOn = 0;

  public constructor(private readonly ports: LeftFlowPorts) {
    this.#buttons = new BrowserLeftButtons({
      done: (tabId, last, seen) => { void this.#pressed(tabId, last, seen); }, looked: () => ports.changed(),
    }, this.#lead);
  }

  /** Marks the button on the page. False where nobody would see it, or a task of the assistant asks in its own way. */
  public leave({ tabId, webContents }: ActiveTabContext, button: LeftButton): boolean {
    if (this.ports.page()?.tabId !== tabId) return false;
    this.#buttons.add(tabId, webContents, button);
    return true;
  }

  public first(tabId: string): LeftButtonView | undefined { return this.#buttons.first(tabId); }
  public show(tabId: string): void { void this.#buttons.show(tabId); }

  /** Something on this page is still the user's, or was just pressed and the chat is about to go on. */
  public waitsIn(tabId: string): boolean { return this.first(tabId) !== undefined || this.#next?.tabId === tabId; }

  /** The page of this tab follows the user's press on one of the buttons. */
  public leads(tabId: string): boolean { return this.#lead.leads(tabId); }

  /** The user led the tab elsewhere, by the toolbar or an address. */
  public elsewhere(tabId: string): void { this.#buttons.elsewhere(tabId); }

  /** The guide asked the chat for the next page, which must not be asked for twice. */
  public wentOn(): void { this.#wentOn += 1; }

  /** The user checked the answers. Buttons that still wait come before the next page. */
  public reviewFinished(outcome: ReviewOutcome): void {
    const tabId = this.ports.page()?.tabId;
    const goesOn = tabId !== undefined && this.#pressedIn === tabId;
    this.#pressedIn = undefined;
    const waits = tabId !== undefined && this.first(tabId) !== undefined;
    if (waits) this.#reviewed = { tabId, outcome };
    if (waits || !goesOn) void this.ports.guide.reviewFinished(outcome, waits);
  }

  /** Nothing goes on by itself any more. Returns the check that was done while buttons of this tab waited. */
  public forget(tabId?: string): ReviewOutcome | undefined {
    const isMeant = (known: string | undefined): boolean => known !== undefined && (tabId === undefined || known === tabId);
    const outcome = isMeant(this.#reviewed?.tabId) ? this.#reviewed?.outcome : undefined;
    if (outcome) this.#reviewed = undefined;
    if (isMeant(this.#pressedIn)) this.#pressedIn = undefined;
    if (isMeant(this.#next?.tabId)) this.#next = undefined;
    this.#lead.forget(tabId);
    if (tabId === undefined) this.#buttons.stop();
    else this.#buttons.drop(tabId);
    return outcome;
  }

  /** "Done, go on", for a press that could not be seen. `clicked`: the app saw that click. */
  public goOnAfterPress(clicked: boolean): void {
    const tabId = this.ports.page()?.tabId;
    if (tabId && this.first(tabId)) void this.#pressed(tabId, this.#buttons.dealtWith(tabId), clicked);
  }

  /** The user pressed what was left: the chat looks at the page again and goes on. */
  async #pressed(tabId: string, button: string, seen: boolean): Promise<void> {
    const next = this.#next = { tabId };
    this.#reviewed = undefined;
    const review = this.ports.review();
    if (review !== "none") this.#pressedIn = tabId;
    const [answered, wentOn] = [this.ports.answering(), this.#wentOn];
    // One answer at a time: what is being written, and its check, come to their end first.
    do await delay(SETTLES_MS); while (this.#next === next && (this.ports.review() === "running" || this.ports.answering()));
    // From here on a review is about what the chat does next, and leads on as ever.
    if (this.#next === next && (answered || review === "running")) this.#pressedIn = undefined;
    if (await this.#isReady(next) && this.#wentOn === wentOn) {
      this.ports.guide.begin(true);
      this.ports.goOn(button, seen);
    }
    if (this.#next === next) this.#next = undefined;
    this.ports.changed();
  }

  /** Whether the page has settled, and the chat still has to be asked. */
  async #isReady(next: { tabId: string }): Promise<boolean> {
    const page = this.ports.page();
    // The user stopped the filling meanwhile, or turned to another tab; or one more button was left there.
    if (page?.tabId !== next.tabId || this.#next !== next || this.first(next.tabId)) return false;
    for (let waited = 0; waited < LOADS_MS && !page.contents.isDestroyed() && page.contents.isLoading(); waited += 200) await delay(200);
    await this.ports.guide.look();
    // It sent the application, or led to another one, which the user has to ask for.
    const notice = this.ports.guide.view()?.notice;
    return this.#next === next && notice !== "sent" && notice !== "other_form";
  }
}
