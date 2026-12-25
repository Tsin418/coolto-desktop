import type { BrowserFieldWriteRecord } from "../../../browser/types.js";
import { BrowserFillConsent } from "./browser-fill-consent.js";
import type { BrowserFillLog } from "./browser-fill-log.js";
import type { ActiveTabResolver, WriteAccessLifecycle } from "./browser-page-operator-ports.js";
import type { BrowserWriteAccessGate } from "./browser-write-access-gate.js";
import { fillTargetOf } from "./browser-write-target.js";

export interface FillConsentHost {
  gate: BrowserWriteAccessGate;
  activeTab: ActiveTabResolver;
  fillLog: BrowserFillLog;
  lifecycle: WriteAccessLifecycle;
  /** What was written and is not checked yet. */
  unchecked(): BrowserFieldWriteRecord[];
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
