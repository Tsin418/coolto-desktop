import { isBrowserSitePolicyAllowed } from "../../../browser/site-policy-registry.js";
import { isStepOfForm, namesOtherPosting, stillAtForm } from "./browser-form-other.js";
import type { FillConsentPorts, FillTarget } from "./browser-fill-consent-ports.js";
import { BrowserFillTicket, TICKET_MS } from "./browser-fill-ticket.js";

export type * from "./browser-fill-consent-ports.js";

/** What one click covers. `url` follows the form through its own steps. */
interface Covered extends FillTarget { jdId?: string | undefined }

/** A page may take this long to go on after the assistant pressed its button. */
const MOVES_MS = 10_000;
/** The fill that this computer does itself, before any model is asked. */
export const LOCAL_FILL = "local-fill";
const STOPPED = "用户停止了这次填写。不要再写入，也不要再申请写权限；告诉用户已经停下，等用户开口。";
const LEAVES = "点「帮我填这张表」只允许填写这张表，不包括打开、切换或关闭网页，也不包括下载。确实需要时请调用 request_write_access，由用户确认。";

/**
 * "Fill in this form" is the permission for that fill. The host issues a ticket at the user's click,
 * bound to the tab, the site and the page; the chat that sends the request turns it into write access
 * once. Neither a page nor the model can make one, and leaving the form ends it.
 */
export class BrowserFillConsent {
  readonly #ticket: BrowserFillTicket;
  /** What the user's click covers, for the next pages of the same form. */
  #standing: Covered | undefined;
  /** The form that is being filled now. */
  #filling: (FillTarget & { conversationId: string; movesUntil: number; gone?: boolean; handedOn?: boolean }) | undefined;
  /** A fill whose answer ended before anything was checked: a card of it may still be accepted. */
  #paused: (FillTarget & { conversationId: string; until: number; handedOn?: boolean }) | undefined;
  /** The form that the tab moved away from while it was being filled in. */
  #left: FillTarget | undefined;
  /** The form went on to another step: what was filled in before may be gone from the page. */
  #moved = false;
  #reviewed = false;
  #stopped = false;

  public constructor(private readonly ports: FillConsentPorts) {
    this.#ticket = new BrowserFillTicket({
      busy: () => this.#filling !== undefined, stallMs: ports.stallMs,
      stalled: () => { ports.attention(); this.#ended(); },
    });
  }

  /** At a click of the user. */
  public offer(): string | undefined {
    const target = this.ports.target();
    this.forget();
    if (!target?.origin || !isBrowserSitePolicyAllowed(target.origin, "browser_fill_field")) return undefined;
    this.#standing = { ...target };
    return this.#ticket.issue(target);
  }

  /** The saved job that the form of the last click belongs to, once it is known. */
  public about(jdId: string | undefined): void { if (this.#standing) this.#standing.jdId = jdId; }

  /** A click on this form is being carried out; a second one adds nothing. */
  public underWay(): boolean { return this.#onScreen(this.#live() ?? this.#ticket.waiting); }

  /** Something may still be written on the form that is open now. Once the user has checked it, nothing is. */
  public writes(): boolean { return this.#onScreen(this.#ticket.waiting ?? (this.#reviewed ? undefined : this.#live())); }

  /** This computer fills by itself, without an answer in a chat. */
  public fillsAlone(): boolean { return this.#filling?.conversationId === LOCAL_FILL; }

  /** The answer that filled in the form is still being written, also after the user checked it. */
  public answering(): boolean { return this.#filling !== undefined; }

  /** The next page of the form the user asked for: same tab, same site, same job, or nothing. */
  public offerNext(jdId?: string): string | undefined {
    const target = this.ports.target();
    const held = this.#standing;
    if (!target || !held || held.tabId !== target.tabId || held.origin !== target.origin ||
        held.jdId !== jdId || namesOtherPosting(held.url, target.url)) return undefined;
    return this.#ticket.issue(target);
  }

  public redeem(ticket: string, conversationId: string): boolean {
    const { held } = this.#ticket;
    if (!held || held.id !== ticket) return false;
    this.#ticket.drop();
    const target = this.ports.target();
    const { granted, tabId } = this.ports.gate.snapshot();
    // What this chat, or this computer itself, wrote here before is checked together with the rest.
    const before = this.#paused?.conversationId;
    const own = (before === conversationId || before === LOCAL_FILL) && tabId === held.tabId;
    const fresh = !!target && this.hasLeft(target);
    if (Date.now() > held.until || !target || target.tabId !== held.tabId || target.origin !== held.origin ||
        !stillAtForm(held.url, target.url) || this.ports.gate.isReviewing() || (granted && !own && !fresh && this.ports.unchecked())) {
      // The chat will ask on a card instead, which has to be seen.
      this.ports.attention();
      this.#ended();
      return false;
    }
    this.#begin(target, conversationId);
    if (own && before === LOCAL_FILL && this.ports.unchecked()) this.#filling!.handedOn = true;
    this.ports.open(target, fresh);
    return true;
  }

  public reviewStarted(): void { this.#reviewed = true; }

  /** The assistant pressed a button of the form: the page may go on to its next step. Returns how to take that back. */
  public pressed(): () => void {
    const filling = this.#filling;
    const before = filling?.movesUntil ?? 0;
    if (filling) filling.movesUntil = Date.now() + MOVES_MS;
    return () => { if (filling) filling.movesUntil = before; };
  }

  /** Writing ends once the tab shows something else than the form, whoever led it there. */
  public follow(tabId: string, url: string | undefined): void {
    const filling = this.#filling;
    if (!filling || filling.gone || filling.tabId !== tabId || !url || stillAtForm(filling.url, url)) return;
    // Checked and closed: only the last words of the answer are still to come, and the user is free to go on.
    if (this.#reviewed && !this.ports.gate.snapshot().granted) return;
    // The user's press on a button that was left to them is a step like one of the assistant's. No other press is.
    const led = Date.now() < filling.movesUntil || this.ports.ledByUser?.(tabId) === true;
    const goesOn = isStepOfForm(filling.url, url) || (led && originOf(url) === filling.origin);
    // A step may have an address without the job in it, so the one after it is held against the first as well.
    if (goesOn && ![filling.url, this.#standing?.url ?? url].some((before) => namesOtherPosting(before, url))) {
      filling.url = url;
      this.#moved = true;
    } else {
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

  /** None of what was filled in needs to be on the page any more, so a review may have nothing to show. */
  public mayBeGone(): boolean { return this.#moved || this.hasLeft(); }

  /** The user leads the tab on by hand: what comes next is not a step the assistant took. */
  public left(tabId = this.#filling?.tabId): void { if (this.#filling?.tabId === tabId) this.#filling!.movesUntil = 0; }

  /** The user stopped the filling: at once, not when the answer has come to its end. */
  public stop(): void {
    this.forget();
    this.#paused = undefined;
    this.ports.stopped?.();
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
  public runEnded(conversationId: string, stopped: boolean, ticket?: string, how?: "quiet" | "unasked"): void {
    // The answer ended before the click was used.
    if (ticket && this.#ticket.held?.id === ticket) {
      this.forget();
      this.#ended();
    }
    const filling = this.#filling;
    if (filling?.conversationId !== conversationId) return;
    const quit = stopped || this.#stopped;
    // The assistant asked for no check and waits for nothing: what this computer filled in is still to be checked.
    if (how === "unasked" && filling.handedOn && !quit && !this.#reviewed) this.ports.review?.();
    this.#filling = undefined;
    this.#stopped = false;
    this.#paused = quit || this.#reviewed ? undefined : { ...filling, until: Date.now() + TICKET_MS };
    if (quit) this.forget();
    this.ports.gate.end();
    this.#ended();
    // Nothing to check or to press on the page: what came of it stands in the chat.
    if (how !== "quiet" && !this.#reviewed && !this.ports.waitsOnPage?.(filling.tabId)) this.ports.attention();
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
    if (paused.handedOn) this.#filling!.handedOn = true;
    return true;
  }

  /** The user went elsewhere, or does not want this form filled. `tabId`: only when the click was made there. */
  public forget(tabId?: string): void {
    if (tabId !== undefined && this.#standing?.tabId !== tabId) return;
    this.#standing = undefined;
    this.#ticket.drop();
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
    this.#reviewed = this.#stopped = this.#moved = false;
  }

  /** With a ticket waiting, the user has just gone on, and the next page is written next. */
  #ended(): void { this.ports.ended(this.#ticket.waiting !== undefined); }

  #live(): FillTarget | undefined { return this.#stopped || this.#filling?.gone ? undefined : this.#filling; }

  #onScreen(held: FillTarget | undefined): boolean {
    const target = this.ports.target();
    return !!target && !!held && held.tabId === target.tabId && stillAtForm(held.url, target.url);
  }
}

function originOf(url: string | undefined): string | null {
  try { return url ? new URL(url).origin : null; } catch { return null; }
}
