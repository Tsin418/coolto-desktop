import type { WebContents } from "electron";

import type { ReviewOutcome } from "../../../browser/types.js";
import type { BrowserFormNotice, BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import { formStep, isAnotherPage, looksLikeApplicationForm, saysSent, type FormPageFacts } from "./browser-form-page.js";

export interface FormGuidePorts {
  /** The open web page; nothing for pages of the app itself, and while a task of the assistant fills pages. */
  page(): { tabId: string; contents: WebContents } | undefined;
  read(contents: WebContents): Promise<FormPageFacts>;
  /** Asks the chat to go on. `press_next`: the assistant presses it. `next_page`: the user did. */
  goOn(intent: "press_next" | "next_page", page: { title: string; url: string }): void;
  changed(): void;
}

interface FormOfTab {
  form: boolean;
  origin: string;
  /** Pages the user has gone through after the assistant filled them. */
  pages: number;
  notice?: BrowserFormNotice | undefined;
  last?: { url: string; sent: boolean } | undefined;
  sentAt?: string | undefined;
  /** Closed by the user, or answered, at this address. */
  quietAt?: string | undefined;
  /** The fields of the page that was gone through last, while its next page is awaited. */
  awaits?: { fields: string[]; anyForm: boolean } | undefined;
}

const LOOK_EVERY_MS = 2_000;
/** Longer than real forms are; a site that keeps showing pages must not use up the user's model. */
export const MAX_FORM_PAGES = 10;

/**
 * Leads through a form of several pages: after the user went through one page, the next one is filled.
 * The last button is always the user's. It stops there, says so, and offers to record the application.
 */
export class BrowserFormGuide {
  readonly #tabs = new Map<string, FormOfTab>();
  #timer: ReturnType<typeof setInterval> | undefined;
  #looking = false;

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
    return tab ? { form: tab.form, notice: tab.notice ?? null } : null;
  }

  /** The user asked for this form to be filled: the count starts again. */
  public begin(): void {
    const page = this.ports.page();
    const tab = page && this.#tabs.get(page.tabId);
    if (tab) Object.assign(tab, { pages: 0, notice: undefined, awaits: undefined });
  }

  public dismiss(): void {
    const page = this.ports.page();
    const tab = page && this.#tabs.get(page.tabId);
    if (!page || !tab) return;
    Object.assign(tab, { notice: undefined, awaits: undefined, quietAt: tab.last?.url ?? page.contents.getURL() });
    this.ports.changed();
  }

  public async look(): Promise<void> {
    const page = this.ports.page();
    if (!page || this.#looking || page.contents.isLoading()) return;
    this.#looking = true;
    try {
      const facts = await this.ports.read(page.contents);
      const before = JSON.stringify(this.view());
      this.#look(page.tabId, facts);
      if (JSON.stringify(this.view()) !== before) this.ports.changed();
    } catch { /* A page that is being replaced is looked at again in a moment. */ } finally {
      this.#looking = false;
    }
  }

  public async reviewFinished(outcome: ReviewOutcome): Promise<void> {
    const page = this.ports.page();
    if (!page || outcome.acceptedCount === 0) return;
    const facts = await this.ports.read(page.contents).catch(() => undefined);
    if (!facts) return;
    const tab = this.#tab(page.tabId, facts);
    // A mail that was filled in, or a page of settings, has no next page of an application.
    if (!looksLikeApplicationForm(facts) && tab.pages === 0) return;
    tab.pages += 1;
    const step = formStep(facts.buttons);
    const more = step === "next" || step === "next_by_hand";
    const fields = facts.fields.map(({ name }) => name);
    tab.awaits = undefined;
    if (more && tab.pages >= MAX_FORM_PAGES) tab.notice = "limit";
    else if (step === "next") {
      tab.notice = "continuing";
      this.ports.goOn("press_next", facts);
    } else {
      tab.notice = more ? "next_by_hand" : "ready";
      tab.awaits = { fields, anyForm: more };
    }
    this.ports.changed();
  }

  #look(tabId: string, facts: FormPageFacts): void {
    const tab = this.#tab(tabId, facts);
    const known = tab.form || tab.pages > 0;
    tab.form = looksLikeApplicationForm(facts);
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
    if (!awaits || !(awaits.anyForm ? facts.fields.length > 0 && !facts.hasPassword : tab.form) || !isAnotherPage(awaits.fields, facts)) return;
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
    const next: FormOfTab = known?.awaits && !known.awaits.anyForm ? { ...known, origin } : { form: false, origin, pages: 0 };
    this.#tabs.set(tabId, next);
    return next;
  }
}

function originOf(url: string): string {
  try { return new URL(url).origin; } catch { return ""; }
}
