import type { BrowserPageFormView } from "../../shared/types/browser-jobs.js";
import type { LeftButtonView } from "./browser-left-buttons.js";

export interface FormBarFacts {
  /** The form is being filled in by a click of the user. */
  writes: boolean;
  /** The button to press, unless a review lies over the page. */
  left: LeftButtonView | undefined;
  /** Filling starts once the user has gone on from this page to the form. */
  waits: boolean;
}

/** One notice at a time: what is done now, then what the user is asked to do, then what the page says. */
export function formBarView(view: BrowserPageFormView | null, { writes, left, waits }: FormBarFacts): BrowserPageFormView | null {
  if (writes) {
    return { form: view?.form ?? false, notice: view?.notice === "continuing" ? "continuing" : "filling",
      ...(view?.embedded ? { embedded: view.embedded } : {}) };
  }
  // Once the page says that the application arrived, its buttons do not matter any more.
  if (left && view?.notice !== "sent") {
    return { form: false, ...view, notice: "press_by_hand", more: left.count - 1,
      next: { text: left.text, ...(left.place ? { place: left.place } : {}), ...(left.answers ? { answers: true } : {}) } };
  }
  return waits && !view?.form && !view?.notice ? { form: false, ...view, notice: "waiting" } : view;
}
