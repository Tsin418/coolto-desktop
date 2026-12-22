import type { MailConnectionView } from "../../../shared/types.js";
import { webmailDomains, type WebmailProviderId } from "../../../../inbox-signals/webmail-providers.js";

/** Which inbox a task reads: signed-in mail site in the built-in browser, direct connections, or both. */
export interface MailSource {
  browserWebmail: boolean;
  webmail: WebmailProviderId;
  mailConnectionIds: string[];
}

/** A connection that works needs no page to be open, so it comes first. */
export function initialMailSource(connections: MailConnectionView[]): MailSource {
  const usable = connections.filter((item) => !item.needsReconnect).map((item) => item.id);
  return { browserWebmail: usable.length === 0, webmail: "outlook", mailConnectionIds: usable };
}

export function mailSourceInput(source: MailSource): {
  browserWebmail: boolean; mailConnectionIds: string[]; allowedDomains: string[];
} {
  return {
    browserWebmail: source.browserWebmail,
    // A copy: the form's own array is reactive, and Electron cannot send that.
    mailConnectionIds: [...source.mailConnectionIds],
    allowedDomains: source.browserWebmail ? webmailDomains(source.webmail) : [],
  };
}
