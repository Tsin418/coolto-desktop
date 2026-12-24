import { chatBrowserAccess } from "../../agent-task/chat-url-policy.js";
import type { BrowserPageOperator } from "../../browser/types.js";

/** How one chat takes up, and gives back, the permission of a "fill in this form" click. */
export function fillPermissionOfChat(operator: BrowserPageOperator, conversationId: string) {
  let release = (): void => undefined;
  const begin = (stop: AbortSignal): void => {
    // The permission is this chat's, like one accepted on a card of it.
    chatBrowserAccess(operator, conversationId).claim();
    // Stopping counts at once; the answer may take a while to come to its end.
    const halt = (): void => operator.fillConsent?.stop();
    if (stop.aborted) return halt();
    stop.addEventListener("abort", halt, { once: true });
    release = () => stop.removeEventListener("abort", halt);
  };
  return {
    take(ticket: string, stop: AbortSignal): void {
      if (operator.fillConsent?.redeem(ticket, conversationId)) begin(stop);
    },
    /** A card of this fill was accepted, which carries it on. */
    goOn(stop: AbortSignal): void {
      if (operator.fillConsent?.goOn(conversationId)) begin(stop);
    },
    ended(stopped: boolean, ticket?: string): void {
      release();
      operator.fillConsent?.runEnded(conversationId, stopped, ticket);
    },
  };
}
