import type { BrowserFormNotice, BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import type { AppliedPage } from "./browser-applied-names.js";
import type { FormPageButton } from "./browser-form-page.js";

/** What is known of the form in one tab. */
export interface FormOfTab {
  form: boolean;
  /** The application form of another site inside this page. */
  embedded?: string | undefined;
  origin: string;
  /** Pages the user has gone through after the assistant filled them. */
  pages: number;
  /** What was still the user's to do on the page that was checked last. */
  left?: { count: number; names: string[] } | undefined;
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
  /** The last form page seen before anything was sent: what a record is pre-filled from. */
  applied?: AppliedPage | undefined;
  /** What the first page of this form asked. */
  first?: string[] | undefined;
  /** Where the form that waits to be sent was filled in. The user may look at other jobs before recording it. */
  filledAt?: string | undefined;
}

export function originOf(url: string): string {
  try { return new URL(url).origin; } catch { return ""; }
}

export function asOfForm(button: FormPageButton): FormPageButton {
  return button.around ? { ...button, around: { ...button.around, gone: true } } : button;
}

/** Seen this often at another address without a form, the user has gone elsewhere. */
export const LOOKS_UNTIL_LEFT = 3;

/** What the bar above the page says about the form. `local`: no model is connected. */
export function viewOf(tab: FormOfTab, local: boolean): BrowserPageFormView {
  const asksForNext = tab.notice === "next_by_hand" || tab.notice === "maybe_last";
  // The user went elsewhere on the site. Back at the form the button is there to press again.
  const gone = (asksForNext && (tab.awaits?.left ?? 0) >= LOOKS_UNTIL_LEFT) || (tab.notice === "other_site" && !tab.form);
  const notice = gone ? null : tab.notice ?? null;
  const isDone = notice === "ready" || notice === "local_none";
  return { form: tab.form, notice, ...((notice && asksForNext) || notice === "ready" ? tab.next && { next: tab.next } : {}),
    ...(isDone && tab.left?.count ? { left: tab.left } : {}), ...(isDone && local ? { local: true } : {}),
    ...(tab.embedded ? { embedded: new URL(tab.embedded).hostname } : {}) };
}
