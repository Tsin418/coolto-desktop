import { chatBrowserAccess } from "../../agent-task/chat-url-policy.js";
import type { BrowserPageOperator } from "../../browser/types.js";

/** How one chat takes up, and gives back, the permission of a "fill in this form" click. */
export function fillPermissionOfChat(operator: BrowserPageOperator, conversationId: string) {
  return {
    take(ticket: string): void {
      // The permission is this chat's, like one accepted on a card of it.
      if (operator.fillConsent?.redeem(ticket, conversationId)) chatBrowserAccess(operator, conversationId).claim();
    },
    ended(stopped: boolean): void { operator.fillConsent?.runEnded(conversationId, stopped); },
  };
}
