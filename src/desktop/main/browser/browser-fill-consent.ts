import { randomUUID } from "node:crypto";

import { isBrowserSitePolicyAllowed } from "../../../browser/site-policy-registry.js";
import type { BrowserWriteAccessGate } from "./browser-write-access-gate.js";

interface Target { tabId: string; origin: string | null }

export interface FillConsentPorts {
  gate: BrowserWriteAccessGate;
  target(): Target | null;
  /** Writes of an earlier permission the user has not checked yet. */
  unchecked(): boolean;
  /** Turns the gate on for this one fill, with everything that goes with a permission. */
  open(target: Target): void;
  /** Something in the main window waits for the user. */
  attention(): void;
  ended(): void;
  stallMs?: number;
}

const TICKET_MS = 5 * 60_000;

/**
 * "Fill in this form" is the permission for that fill. The host issues a ticket at the user's click,
 * bound to the tab and site; the chat that sends the request turns it into write access once.
 * Neither a page nor the model can make one.
 */
export class BrowserFillConsent {
  #ticket: (Target & { id: string; until: number }) | undefined;
  /** What the user's click covers, for the next pages of the same form. */
  #standing: Target | undefined;
  #runner: string | undefined;
  #reviewed = false;
  #stall: ReturnType<typeof setTimeout> | undefined;

  public constructor(private readonly ports: FillConsentPorts) {}

  /** At a click of the user. */
  public offer(): string | undefined {
    const target = this.ports.target();
    this.forget();
    if (!target?.origin || !isBrowserSitePolicyAllowed(target.origin, "browser_fill_field")) return undefined;
    this.#standing = target;
    return this.#issue(target);
  }

  /** The next page of the form the user asked for: same tab, same site, or nothing. */
  public offerNext(): string | undefined {
    const target = this.ports.target();
    return target && this.#covers(target) ? this.#issue(target) : undefined;
  }

  public redeem(ticket: string, conversationId: string): boolean {
    const held = this.#ticket;
    if (!held || held.id !== ticket) return false;
    this.#drop();
    const target = this.ports.target();
    const { granted } = this.ports.gate.snapshot();
    if (Date.now() > held.until || !target || target.tabId !== held.tabId || target.origin !== held.origin ||
        this.ports.gate.isReviewing() || (granted && this.ports.unchecked())) {
      // The chat will ask on a card instead, which has to be seen.
      this.ports.attention();
      this.ports.ended();
      return false;
    }
    this.#runner = conversationId;
    this.#reviewed = false;
    this.ports.open(held);
    return true;
  }

  public reviewStarted(): void { this.#reviewed = true; }

  /** The answer is over, and with it what the click allowed to be written. */
  public runEnded(conversationId: string, stopped: boolean): void {
    if (this.#runner !== conversationId) return;
    this.#runner = undefined;
    if (stopped) this.forget();
    this.ports.gate.end();
    this.ports.ended();
    // Nothing to check on the page: what came of it stands in the chat.
    if (!this.#reviewed) this.ports.attention();
  }

  /** The user stopped, or went elsewhere. */
  public forget(): void {
    this.#standing = undefined;
    this.#drop();
  }

  public sync(originOf: (tabId: string) => string | null | undefined): void {
    const held = this.#standing;
    if (held && originOf(held.tabId) !== held.origin) this.forget();
  }

  #covers(target: Target): boolean {
    return this.#standing?.tabId === target.tabId && this.#standing.origin === target.origin;
  }

  #issue(target: Target): string {
    this.#drop();
    const id = randomUUID();
    this.#ticket = { ...target, id, until: Date.now() + TICKET_MS };
    // Nobody took it up: the chat cannot take the request now, and says why.
    this.#stall = setTimeout(() => { this.ports.attention(); this.ports.ended(); }, this.ports.stallMs ?? 8_000);
    this.#stall.unref?.();
    return id;
  }

  #drop(): void {
    clearTimeout(this.#stall);
    this.#ticket = undefined;
  }
}
