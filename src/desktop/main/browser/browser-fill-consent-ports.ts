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
  /** Shows the check of what was written, where no answer is left to ask for it. */
  review?(): void;
  /** The page of this tab follows the user's press on a button that was left to them. */
  ledByUser?(tabId: string): boolean;
  /** A button on the page of this tab waits for the user, who goes on there. */
  waitsOnPage?(tabId: string): boolean;
  /** The user stopped: nothing that waits may go on by itself either. */
  stopped?(): void;
  stallMs?: number;
}
