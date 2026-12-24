import { randomUUID } from "node:crypto";

import { isBrowserSitePolicyAllowed } from "../../../browser/site-policy-registry.js";
import { isStepOfForm, namesOtherPosting, stillAtForm } from "./browser-form-other.js";
import type { BrowserWriteAccessGate } from "./browser-write-access-gate.js";

export interface FillTarget { tabId: string; origin: string | null; url: string }

export interface FillConsentPorts {
  gate: BrowserWriteAccessGate;
  target(): FillTarget | null;
  /** Writes of an earlier permission the user has not checked yet. */
  unchecked(): boolean;
  /** Turns the gate on for this one fill. `fresh`: what is still listed stood on a form that is gone from this tab. */
  open(target: FillTarget, fresh?: boolean): void;
  /** Something in the main window waits for the user. */
  attention(): void;
  /** `more`: the user has just gone on to the next page, which is written next. */
  ended(more: boolean): void;
  stallMs?: number;
}

interface Ticket extends FillTarget { id: string; until: number; stalled?: boolean }
/** What one click covers. `url` follows the form through its own steps. */
interface Covered extends FillTarget { jdId?: string | undefined }

const TICKET_MS = 5 * 60_000;
/** A page may take this long to go on after the assistant pressed its button. */
const MOVES_MS = 10_000;
const STOPPED = "用户停止了这次填写。不要再写入，也不要再申请写权限；告诉用户已经停下，等用户开口。";
const LEAVES = "点「帮我填这张表」只允许填写这张表，不包括打开、切换或关闭网页，也不包括下载。确实需要时请调用 request_write_access，由用户确认。";

/**
 * "Fill in this form" is the permission for that fill. The host issues a ticket at the user's click,
 * bound to the tab, the site and the page; the chat that sends the request turns it into write access
 * once. Neither a page nor the model can make one, and leaving the form ends it.
 */
export class BrowserFillConsent {
  #ticket: Ticket | undefined;
  /** What the user's click covers, for the next pages of the same form. */
  #standing: Covered | undefined;
  /** The form that is being filled now. */
  #filling: (FillTarget & { conversationId: string; movesUntil: number; gone?: boolean }) | undefined;
  /** A fill whose answer ended before anything was checked: a card of it may still be accepted. */
  #paused: (FillTarget & { conversationId: string; until: number }) | undefined;
  /** The form that the tab moved away from while it was being filled in. */
  #left: FillTarget | undefined;
  #reviewed = false;
  #stopped = false;
  #stall: ReturnType<typeof setTimeout> | undefined;

  public constructor(private readonly ports: FillConsentPorts) {}

  /** At a click of the user. */
  public offer(): string | undefined {
    const target = this.ports.target();
    this.forget();
    if (!target?.origin || !isBrowserSitePolicyAllowed(target.origin, "browser_fill_field")) return undefined;
    this.#standing = { ...target };
    return this.#issue(target);
  }

  /** The saved job that the form of the last click belongs to, once it is known. */
  public about(jdId: string | undefined): void { if (this.#standing) this.#standing.jdId = jdId; }

  /** A click on this form is being carried out; a second one adds nothing. */
  public underWay(): boolean {
    const target = this.ports.target();
    const held = this.#filling ?? (this.#ticket?.stalled ? undefined : this.#ticket);
    return !!target && !!held && !this.#stopped && held.tabId === target.tabId && stillAtForm(held.url, target.url);
  }

  /** The next page of the form the user asked for: same tab, same site, same job, or nothing. */
  public offerNext(jdId?: string): string | undefined {
    const target = this.ports.target();
    const held = this.#standing;
    if (!target || !held || held.tabId !== target.tabId || held.origin !== target.origin ||
        held.jdId !== jdId || namesOtherPosting(held.url, target.url)) return undefined;
    return this.#issue(target);
  }

  public redeem(ticket: string, conversationId: string): boolean {
    const held = this.#ticket;
    if (!held || held.id !== ticket) return false;
    this.#drop();
    const target = this.ports.target();
    const { granted, tabId } = this.ports.gate.snapshot();
    // What this chat wrote here before, and the user has not checked, is checked together with the rest.
    const own = this.#paused?.conversationId === conversationId && tabId === held.tabId;
    const fresh = !!target && this.hasLeft(target);
    if (Date.now() > held.until || !target || target.tabId !== held.tabId || target.origin !== held.origin ||
        !stillAtForm(held.url, target.url) || this.ports.gate.isReviewing() || (granted && !own && !fresh && this.ports.unchecked())) {
      // The chat will ask on a card instead, which has to be seen.
      this.ports.attention();
      this.ports.ended(this.#ticket !== undefined && !this.#ticket.stalled);
      return false;
    }
    this.#begin(target, conversationId);
    this.ports.open(target, fresh);
    return true;
  }

  public reviewStarted(): void { this.#reviewed = true; }

  /** The assistant pressed a button of the form: the page may go on to its next step. */
  public pressed(): void { if (this.#filling) this.#filling.movesUntil = Date.now() + MOVES_MS; }

  /** Writing ends once the tab shows something else than the form, whoever led it there. */
  public follow(tabId: string, url: string | undefined): void {
    const filling = this.#filling;
    if (!filling || filling.gone || filling.tabId !== tabId || !url || stillAtForm(filling.url, url)) return;
    const goesOn = isStepOfForm(filling.url, url) || (Date.now() < filling.movesUntil && originOf(url) === filling.origin);
    if (goesOn && !namesOtherPosting(filling.url, url)) filling.url = url;
    else {
      filling.gone = true;
      this.#left = { ...filling };
      this.forget();
      this.ports.gate.end();
      // The answer may go on for a while; the page must not say that it is being filled in.
      this.ports.ended(false);
    }
  }

  /** The tab shows something else than the form that was being filled in: its fields are not there any more. */
  public hasLeft(now = this.ports.target()): boolean {
    return !!this.#left && this.#left.tabId === now?.tabId && !stillAtForm(this.#left.url, now.url);
  }

  /** The user leads the tab on by hand: what comes next is not a step the assistant took. */
  public left(): void { if (this.#filling) this.#filling.movesUntil = 0; }

  /** The user stopped the filling: at once, not when the answer has come to its end. */
  public stop(): void {
    this.forget();
    this.#paused = undefined;
    if (!this.#filling) return;
    this.#stopped = true;
    this.ports.gate.end();
    this.ports.ended(false);
  }

  /** What the assistant is told when it goes on after the user stopped it, or `leaves` the form. */
  public refusal(leaves = false): string | undefined {
    return !this.#filling ? undefined : this.#stopped ? STOPPED : leaves ? LEAVES : undefined;
  }

  /** The answer is over, and with it what the click allowed to be written. */
  public runEnded(conversationId: string, stopped: boolean, ticket?: string): void {
    // The answer ended before the click was used.
    if (ticket && this.#ticket?.id === ticket) {
      this.forget();
      this.ports.ended(this.#ticket !== undefined && !this.#ticket.stalled);
    }
    const filling = this.#filling;
    if (filling?.conversationId !== conversationId) return;
    const quit = stopped || this.#stopped;
    this.#filling = undefined;
    this.#stopped = false;
    this.#paused = quit || this.#reviewed ? undefined : { ...filling, until: Date.now() + TICKET_MS };
    if (quit) this.forget();
    this.ports.gate.end();
    this.ports.ended(this.#ticket !== undefined && !this.#ticket.stalled);
    // Nothing to check on the page: what came of it stands in the chat.
    if (!this.#reviewed) this.ports.attention();
  }

  /** The user accepted a card of this very fill, such as the upload of a resume: it goes on where it was. */
  public goOn(conversationId: string): boolean {
    const paused = this.#paused;
    const target = this.ports.target();
    const { gate } = this.ports;
    if (paused?.conversationId !== conversationId || Date.now() > paused.until || target?.tabId !== paused.tabId ||
        target.origin !== paused.origin || !stillAtForm(paused.url, target.url) || gate.isReviewing()) return false;
    if (!gate.reopen(paused.tabId)) {
      // Nothing had been written, so nothing was kept; what another card opened meanwhile is left alone.
      if (gate.snapshot().granted) return false;
      this.ports.open(target);
    }
    this.#begin(target, conversationId);
    return true;
  }

  /** The user went elsewhere, or does not want this form filled. */
  public forget(): void {
    this.#standing = undefined;
    this.#drop();
  }

  /** Nothing is allowed any more, and nothing is left to check. */
  public closed(): void {
    this.forget();
    this.#paused = this.#left = undefined;
  }

  public sync(urlOf: (tabId: string) => string | undefined): void {
    const held = this.#standing;
    if (held && originOf(urlOf(held.tabId)) !== held.origin) this.forget();
    if (this.#filling) this.follow(this.#filling.tabId, urlOf(this.#filling.tabId) ?? "about:blank");
  }

  #begin(target: FillTarget, conversationId: string): void {
    this.#filling = { ...target, conversationId, movesUntil: 0 };
    this.#paused = this.#left = undefined;
    this.#reviewed = false;
    this.#stopped = false;
  }

  #issue(target: FillTarget): string {
    this.#drop();
    const id = randomUUID();
    const ticket: Ticket = { ...target, id, until: Date.now() + TICKET_MS };
    this.#ticket = ticket;
    // Nobody took it up: the chat cannot take the request now, and says why.
    this.#stall = setTimeout(() => {
      ticket.stalled = true;
      this.ports.attention();
      this.ports.ended(this.#ticket !== undefined && !this.#ticket.stalled);
    }, this.ports.stallMs ?? 8_000);
    this.#stall.unref?.();
    return id;
  }

  #drop(): void {
    clearTimeout(this.#stall);
    this.#ticket = undefined;
  }
}

function originOf(url: string | undefined): string | null {
  try { return url ? new URL(url).origin : null; } catch { return null; }
}
