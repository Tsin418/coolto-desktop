import { chatBrowserAccess } from "../../agent-task/chat-url-policy.js";
import type { BrowserPageOperator } from "../../browser/types.js";

/** How one chat takes up, and gives back, the permission of a "fill in this form" click. */
export function fillPermissionOfChat(operator: BrowserPageOperator, conversationId: string) {
  // The permission is this chat's, like one accepted on a card of it.
  const access = chatBrowserAccess(operator, conversationId);
  let release = (): void => undefined;
  const heed = (stop: AbortSignal): void => {
    release();
    // Stopping counts at once; the answer may take a while to come to its end. It also ends what this chat
    // left on the page for later, such as a button that makes it go on.
    const halt = (): void => { if (access.holds()) operator.fillConsent?.stop(); };
    if (stop.aborted) return halt();
    stop.addEventListener("abort", halt, { once: true });
    release = () => stop.removeEventListener("abort", halt);
  };
  return {
    /** At the start of every answer. */
    take(ticket: string | undefined, stop: AbortSignal): void {
      if (ticket && operator.fillConsent?.redeem(ticket, conversationId)) access.claim();
      heed(stop);
    },
    /** A card of this fill was accepted, which carries it on. */
    goOn(stop: AbortSignal): void {
      if (operator.fillConsent?.goOn(conversationId)) access.claim();
      heed(stop);
    },
    /** `unasked`: the answer is over and nothing of it waits for the user. */
    ended(stopped: boolean, ticket?: string, unasked = false): void {
      release();
      operator.fillConsent?.runEnded(conversationId, stopped, ticket, unasked ? "unasked" : undefined);
    },
  };
}
