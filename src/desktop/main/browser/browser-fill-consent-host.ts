import type { BrowserFieldWriteRecord } from "../../../browser/types.js";
import { BrowserFillConsent } from "./browser-fill-consent.js";
import type { BrowserFillLog } from "./browser-fill-log.js";
import { urlOf } from "./browser-page-click.js";
import type { ActiveTabContext, ActiveTabResolver, WriteAccessLifecycle } from "./browser-page-operator-ports.js";
import type { BrowserWriteAccessGate } from "./browser-write-access-gate.js";
import { fillTargetOf } from "./browser-write-target.js";

export interface FillConsentHost {
  gate: BrowserWriteAccessGate;
  activeTab: ActiveTabResolver;
  fillLog: BrowserFillLog;
  lifecycle: WriteAccessLifecycle;
  /** What was written and is not checked yet. */
  unchecked(): BrowserFieldWriteRecord[];
  review(): void;
  accessChanged(): void;
  /** Takes the permission back, with everything that belongs to it. */
  end(cause: string): void;
}

/** The permission that comes with the user's click on "fill in this form", bound to the page operator. */
export function createFillConsent({ gate, lifecycle, ...host }: FillConsentHost): BrowserFillConsent {
  const consent: BrowserFillConsent = new BrowserFillConsent({
    gate, target: () => fillTargetOf(host.activeTab), unchecked: () => host.unchecked().length > 0,
    open: ({ tabId, origin }, fresh) => {
      if (fresh) host.fillLog.clear(tabId);
      gate.grant("帮我填这张表", tabId, origin, true);
      lifecycle.onGranted();
      host.accessChanged();
    },
    attention: () => lifecycle.onAttention?.(),
    review: () => host.review(),
    // With nothing written there is nothing left to keep the tab for.
    ended: (more) => {
      const over = gate.isEnded() && !gate.isReviewing() && !consent.refusal();
      if (over && !host.unchecked().length) host.end("one-fill-done");
      else host.accessChanged();
      lifecycle.onFillEnded?.(more);
    },
    ledByUser: (tabId) => lifecycle.ledByUser?.(tabId) ?? false,
    waitsOnPage: (tabId) => lifecycle.waitsOnPage?.(tabId) ?? false,
    stopped: () => lifecycle.onStopped?.(),
  });
  return consent;
}

/**
 * Where the page goes after a click of the assistant is a step of the form. Not so when the button was left
 * to the user, or could not be pressed: then only what the page has done by now can come from the click.
 */
export async function clickAsStep<T extends { left?: string }>(
  consent: BrowserFillConsent, { tabId, webContents }: ActiveTabContext, click: () => Promise<T>,
): Promise<T> {
  const takeBack = consent.pressed();
  let isPressed = false;
  try {
    const outcome = await click();
    isPressed = !outcome.left;
    return outcome;
  } finally {
    if (isPressed) consent.pressed();
    else {
      consent.follow(tabId, urlOf(webContents));
      takeBack();
    }
  }
}
