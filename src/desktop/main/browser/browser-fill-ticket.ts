import { randomUUID } from "node:crypto";

import type { FillTarget } from "./browser-fill-consent.js";

interface Ticket extends FillTarget { id: string; until: number; stalled?: boolean }

export interface FillTicketPorts {
  /** An answer is still being written, so nobody can take the ticket up yet. */
  busy(): boolean;
  /** Nobody took it up: the chat cannot take the request now, and says why. */
  stalled(): void;
  stallMs?: number | undefined;
}

export const TICKET_MS = 5 * 60_000;

/** The one-time ticket of a click, for the page it was made on. */
export class BrowserFillTicket {
  #held: Ticket | undefined;
  #stall: ReturnType<typeof setInterval> | undefined;

  public constructor(private readonly ports: FillTicketPorts) {}

  public get held(): Ticket | undefined { return this.#held; }
  /** It is about to be taken up. */
  public get waiting(): Ticket | undefined { return this.#held?.stalled ? undefined : this.#held; }

  public issue(target: FillTarget): string {
    this.drop();
    const ticket: Ticket = { ...target, id: randomUUID(), until: Date.now() + TICKET_MS };
    this.#held = ticket;
    this.#stall = setInterval(() => {
      if (this.ports.busy()) return;
      clearInterval(this.#stall);
      ticket.stalled = true;
      this.ports.stalled();
    }, this.ports.stallMs ?? 8_000);
    this.#stall.unref?.();
    return ticket.id;
  }

  public drop(): void {
    clearInterval(this.#stall);
    this.#held = undefined;
  }
}
