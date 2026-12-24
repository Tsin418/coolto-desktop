import type { WebContents } from "electron";

import type { ReviewOutcome } from "../../../browser/types.js";
import type { BrowserFormNotice, BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import {
  formStep, isAnotherPage, isLastLook, leadsOn, looksLikeApplicationForm, mayFollow, nextButton, saysSent, wordsOn,
  type FormPageButton, type FormPageFacts,
} from "./browser-form-page.js";
import { namesAnotherJob, startsOver } from "./browser-form-other.js";

export interface FormGuidePorts {
  /** The open web page; nothing for pages of the app itself, and while a task of the assistant fills pages. */
  page(): { tabId: string; contents: WebContents } | undefined;
  read(contents: WebContents, closely?: boolean): Promise<FormPageFacts>;
  /** Asks the chat to go on. `press_next`: the assistant presses it. `next_page`: the user did. */
  goOn(intent: "press_next" | "next_page", page: { title: string; url: string }): void;
  changed(): void;
}

interface FormOfTab {
  form: boolean;
  /** The application form of another site inside this page. */
  embedded?: string | undefined;
  origin: string;
  /** Pages the user has gone through after the assistant filled them. */
  pages: number;
  notice?: BrowserFormNotice | undefined;
  /** The button to go on with that is left to the user; on the last page it sends the form. */
  next?: BrowserPageFormView["next"] | undefined;
  last?: { url: string; sent: boolean } | undefined;
  sentAt?: string | undefined;
  /** Closed by the user, or answered, at this address. */
  quietAt?: string | undefined;
  /** The fields of the page that was gone through last, while its next page is awaited. `typed`: the user
   * gave an address meanwhile, which does not say that the next page is meant. */
  awaits?: { fields: string[]; anyForm: boolean; left: number; typed?: boolean } | undefined;
  /** What the first page of this form asked. */
  first?: string[] | undefined;
  /** Where the form that waits to be sent was filled in. The user may look at other jobs before recording it. */
  filledAt?: string | undefined;
}

const LOOK_EVERY_MS = 2_000;
/** Seen this often at another address without a form, the user has gone elsewhere. */
const LOOKS_UNTIL_LEFT = 3;
/** Longer than real forms are: a site that keeps showing pages must not use up the user's model. */
export const MAX_FORM_PAGES = 10;

/**
 * Leads through a form of several pages: after the user went through one page, the next one is filled.
 * The last button is always the user's. It stops there, says so, and offers to record the application.
 */
export class BrowserFormGuide {
  readonly #tabs = new Map<string, FormOfTab>();
  #timer: ReturnType<typeof setInterval> | undefined; #looking = false;

  public constructor(private readonly ports: FormGuidePorts) {}

  public start(): void {
    this.#timer ??= setInterval(() => { void this.look(); }, LOOK_EVERY_MS);
    this.#timer.unref?.();
  }

  public stop(): void {
    clearInterval(this.#timer);
    this.#timer = undefined;
    this.#tabs.clear();
  }

  public view(): BrowserPageFormView | null {
    const page = this.ports.page();
    const tab = page && this.#tabs.get(page.tabId);
    if (!tab) return null;
    const asksForNext = tab.notice === "next_by_hand" || tab.notice === "maybe_last";
    // The user went elsewhere on the site. Back at the form the button is there to press again.
    const notice = asksForNext && (tab.awaits?.left ?? 0) >= LOOKS_UNTIL_LEFT ? null : tab.notice ?? null;
    return { form: tab.form, notice, ...((notice && asksForNext) || notice === "ready" ? tab.next && { next: tab.next } : {}),
      ...(tab.embedded ? { embedded: new URL(tab.embedded).hostname } : {}) };
  }

  /** The tab and address of the form that is inside the open page. */
  public embeddedForm(): { tabId: string; url: string } | undefined {
    const page = this.ports.page();
    const tab = page && this.#tabs.get(page.tabId);
    // Seen a moment ago; the tab may show another page by now.
    return page && tab?.embedded && tab.last?.url === page.contents.getURL() ? { tabId: page.tabId, url: tab.embedded } : undefined;
  }

  /** The button that the notice asks the user to press. */
  public nextButton(): { contents: WebContents; text: string } | undefined {
    const page = this.ports.page();
    const text = this.view()?.next?.text;
    return page && text ? { contents: page.contents, text } : undefined;
  }

  /** The user typed an address: what opens now may be anything, also the form of another job. */
  public userWentElsewhere(): void {
    const page = this.ports.page();
    const awaits = page && this.#tabs.get(page.tabId)?.awaits;
    if (awaits) awaits.typed = true;
  }

  /** The user asked for this form to be filled: the count starts again. */
  public begin(writing = false): void {
    const page = this.ports.page();
    const tab = page && this.#tabs.get(page.tabId);
    if (tab) Object.assign(tab, { pages: 0, notice: writing ? "filling" : undefined, awaits: undefined, filledAt: undefined });
  }

  /** Nothing is being written any more; `check`: it waits to be checked on the page. */
  public settled(check: boolean): void {
    for (const tab of this.#tabs.values()) if (tab.notice === "filling" || (check && tab.notice === "continuing")) tab.notice = undefined;
    this.ports.changed();
  }

  /** The page an application is recorded for, when it is not the open one. */
  public filledAt(): string | undefined {
    const page = this.ports.page();
    const tab = page && this.#tabs.get(page.tabId);
    return tab?.notice === "ready" ? tab.filledAt : undefined;
  }

  public dismiss(): void {
    const page = this.ports.page();
    const tab = page && this.#tabs.get(page.tabId);
    if (!page || !tab) return;
    // This application is dealt with; a list of the ones sent before must not bring the question back.
    if (tab.notice === "sent" || tab.notice === "ready") Object.assign(tab, { pages: 0, form: false });
    Object.assign(tab, { notice: undefined, awaits: undefined, filledAt: undefined, quietAt: tab.last?.url ?? page.contents.getURL() });
    this.ports.changed();
  }

  public async look(): Promise<void> {
    const page = this.ports.page();
    if (!page || this.#looking) return;
    this.#looking = true;
    try {
      const facts = await this.ports.read(page.contents, this.#tabs.get(page.tabId)?.awaits !== undefined);
      const before = JSON.stringify(this.view());
      this.#look(page.tabId, facts);
      if (JSON.stringify(this.view()) !== before) this.ports.changed();
    } catch { /* A page that is being replaced is looked at again in a moment. */ } finally {
      this.#looking = false;
    }
  }

  public async reviewFinished(outcome: ReviewOutcome): Promise<void> {
    if (outcome.acceptedCount > 0) await this.#pageDone(true);
  }

  /** The assistant found nothing to fill in here and may not press the button to the next page. */
  public async nextLeftToUser(): Promise<void> { await this.#pageDone(false); }

  async #pageDone(mayPress: boolean): Promise<void> {
    const page = this.ports.page();
    const read = page && await this.ports.read(page.contents, true).catch(() => undefined);
    if (!page || !read) return;
    // The assistant filled this page in, whatever is left of its fields.
    const facts = { ...read, buttons: read.buttons.map(asOfForm) };
    const tab = this.#tab(page.tabId, facts);
    // A mail that was filled in, or a page of settings, has no next page of an application.
    if (!looksLikeApplicationForm(facts) && tab.pages === 0) return;
    const step = formStep(facts.buttons);
    // The same page once more: it was asked for already, and is counted once.
    const again = tab.awaits !== undefined && tab.filledAt === facts.url;
    if (!mayPress && (step === "next" || again)) return;
    if (!again) tab.pages += 1;
    const goesOn = step === "next" || step === "next_by_hand" || step === "maybe_last";
    const button = nextButton(facts.buttons);
    Object.assign(tab, { awaits: undefined, next: undefined });
    if (goesOn && tab.pages >= MAX_FORM_PAGES) tab.notice = "limit";
    else if (step === "next") {
      tab.notice = "continuing";
      if (tab.pages === 1) tab.first = facts.fields.map(({ name }) => name);
      tab.filledAt = facts.url;
      this.ports.goOn("press_next", facts);
    } else {
      // The last button sends the form: do not promise a page that follows.
      tab.notice = step === "next_by_hand" || step === "maybe_last" ? step : "ready";
      tab.next = button && { text: wordsOn(button), ...(button.place ? { place: button.place } : {}) };
      tab.awaits = { fields: facts.fields.map(({ name }) => name), anyForm: goesOn, left: 0 };
      if (tab.pages === 1) tab.first = tab.awaits.fields;
      tab.filledAt = facts.url;
    }
    this.ports.changed();
  }

  #look(tabId: string, facts: FormPageFacts): void {
    const tab = this.#tab(tabId, facts);
    const known = tab.form || tab.pages > 0;
    tab.form = looksLikeApplicationForm(facts);
    tab.embedded = facts.embedded;
    const sent = saysSent(facts.lines);
    // On a site without a form, one click of the user sends the resume and only a message says so.
    const appeared = sent && tab.last?.url === facts.url && !tab.last.sent;
    tab.last = { url: facts.url, sent };
    if (sent && (known || appeared) && tab.quietAt !== facts.url) {
      Object.assign(tab, { notice: "sent", sentAt: facts.url, awaits: undefined });
      return;
    }
    if (tab.notice === "sent" && tab.sentAt !== facts.url) tab.notice = undefined;
    const { awaits } = tab;
    if (!awaits) return;
    if (facts.url === tab.filledAt) awaits.left = 0;
    // A page to read or to sign in on can stand between two pages of the form.
    else if (!tab.form && !facts.hasPassword && !leadsOn(facts)) awaits.left += 1;
    if (awaits.anyForm && isLastLook(facts)) {
      // Nothing to fill in, only the last button: this form is done.
      Object.assign(tab, { notice: "ready", next: undefined, awaits: { ...awaits, anyForm: false, left: 0 }, filledAt: facts.url });
      return;
    }
    // The form of another job is not the next page of this one.
    if (awaits.left >= LOOKS_UNTIL_LEFT) return;
    // When in doubt, ask: nothing is filled into what may be another application.
    const fillable = tab.form || (awaits.anyForm && mayFollow(facts));
    const other = fillable && facts.url !== tab.filledAt && (awaits.typed === true ||
      namesAnotherJob(tab.filledAt ?? "", facts.url) || (isAnotherPage(awaits.fields, facts) &&
        startsOver(tab.first ?? [], facts.fields.map(({ name }) => name))));
    if (other) {
      Object.assign(tab, { notice: "other_form", next: undefined, awaits: undefined, filledAt: undefined, pages: 0 });
      return;
    }
    if (!fillable || !isAnotherPage(awaits.fields, facts)) return;
    tab.awaits = undefined;
    tab.form = true;
    if (tab.pages >= MAX_FORM_PAGES) { tab.notice = "limit"; return; }
    tab.notice = "continuing";
    this.ports.goOn("next_page", facts);
  }

  #tab(tabId: string, { url }: FormPageFacts): FormOfTab {
    const origin = originOf(url);
    const known = this.#tabs.get(tabId);
    if (known?.origin === origin) return known;
    // Many sites hand over to another one to thank for the application.
    const mayBeSent = known?.notice === "maybe_last" || !known?.awaits?.anyForm;
    const next: FormOfTab = known?.awaits && mayBeSent
      ? { ...known, origin, awaits: { ...known.awaits, anyForm: false } } : { form: false, origin, pages: 0 };
    this.#tabs.set(tabId, next);
    return next;
  }
}

function originOf(url: string): string {
  try { return new URL(url).origin; } catch { return ""; }
}

function asOfForm(button: FormPageButton): FormPageButton {
  return button.around ? { ...button, around: { ...button.around, gone: true } } : button;
}
