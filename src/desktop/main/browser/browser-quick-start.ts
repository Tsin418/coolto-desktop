import { setTimeout as delay } from "node:timers/promises";

import { resolveAiProviderConfig } from "../../../ai-provider-runtime.js";
import { worksWithoutKey } from "../../../agent/provider-address.js";
import type { KnownFacts } from "../../../browser/known-field-values.js";
import type { BrowserFormNotice } from "../../shared/types/browser-jobs.js";
import { LOCAL_FILL, type BrowserFillConsent } from "./browser-fill-consent.js";
import type { BrowserPageOperatorImpl } from "./browser-page-operator.js";
import { quickFill } from "./browser-quick-fill.js";

export type KnownFactsSource = (domain: string | undefined) => Promise<KnownFacts>;

/** Whether an assistant can be asked: a key, or a server of the user's own that needs none. */
export function modelIsConnected(): boolean {
  const { apiKey, baseUrl } = resolveAiProviderConfig();
  return Boolean(apiKey) || worksWithoutKey(baseUrl ?? "");
}

export interface QuickStartPorts {
  operator(): BrowserPageOperatorImpl | undefined;
  connected(): boolean;
  /** Nothing could be written, and there is no assistant to go on with. */
  tell(notice: Extract<BrowserFormNotice, "local_none">, empty: readonly string[]): void;
}

/** What is left for the chat: nothing, or its request with the ticket that carries the fill on. */
export type QuickStarted = { chat: false } | { chat: true; ticket: string | undefined; prefilled?: number };

/** Uses the click's permission for what needs no model, then ends in the review or hands the rest on. */
export class BrowserQuickStart {
  #facts: KnownFactsSource | undefined;
  #run = 0;

  public constructor(private readonly ports: QuickStartPorts) {}

  public connect(facts: KnownFactsSource): void { this.#facts = facts; }

  public async start(ticket: string, about: { jdId?: string | undefined; referralCode?: string | undefined }): Promise<QuickStarted> {
    const operator = this.ports.operator();
    const source = this.#facts;
    const consent: BrowserFillConsent | undefined = operator?.fillConsent;
    if (!operator || !consent || !source || !consent.redeem(ticket, LOCAL_FILL)) return { chat: true, ticket };
    const connected = this.ports.connected();
    const run = this.#run += 1;
    let result: Awaited<ReturnType<typeof quickFill>> | undefined;
    try {
      const origin = operator.activeWriteTarget()?.origin;
      const facts = await source(origin ? new URL(origin).hostname : undefined);
      result = await quickFill(operator, { ...facts, referralCode: about.referralCode }, () => this.#ready(operator, run));
    } catch { /* A page that cannot be read is left to the assistant, which says why. */ }
    // The user began anew, here or in another form.
    if (run !== this.#run) return { chat: false };
    // The user stopped, or left the form: nothing goes on by itself.
    const over = consent.refusal() !== undefined || !operator.checkWriteAccess().ok;
    if (!over && (!connected || result && !result.forAssistant)) {
      const empty = result?.empty ?? [];
      if (operator.getFillLog().length) await this.#review(operator, empty);
      else this.ports.tell("local_none", empty.map(({ label }) => label));
      consent.runEnded(LOCAL_FILL, false, undefined, "quiet");
      return { chat: false };
    }
    consent.runEnded(LOCAL_FILL, false, undefined, "quiet");
    if (over || !connected) return { chat: false };
    return { chat: true, ticket: consent.offerNext(about.jdId), ...(result?.filled ? { prefilled: result.filled } : {}) };
  }

  /** Nothing is written while the user looks at another tab; the fill goes on when they are back. */
  async #ready(operator: BrowserPageOperatorImpl, run: number): Promise<boolean> {
    for (;;) {
      if (run !== this.#run) return false;
      if (operator.checkWriteAccess().ok) return true;
      const isAway = operator.isWriteAccessGranted() && !operator.isReviewing() && operator.fillConsent.refusal() === undefined &&
        operator.activeWriteTarget()?.tabId !== operator.grantedTabId();
      if (!isAway) return false;
      await delay(250);
    }
  }

  /** The review lists every field that is still empty, the required ones first. */
  async #review(operator: BrowserPageOperatorImpl, empty: Awaited<ReturnType<typeof quickFill>>["empty"]): Promise<void> {
    const open = await operator.readOpenFields().catch(() => []);
    const listed = new Set(open.map(({ fillId }) => fillId));
    operator.enterReview([...open, ...empty.filter(({ fillId, label }) => !listed.has(fillId) &&
      !open.some((other) => other.label === label))]);
  }
}
