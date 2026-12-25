import { app, type BrowserWindow } from "electron";

import { ImapInboxAdapter } from "../../../../inbox-signals/imap/imap-inbox-adapter.js";
import { ImapSession } from "../../../../inbox-signals/imap/imap-session.js";
import { trackedCompanies } from "../../../../inbox-signals/unrelated-mail.js";
import { hostLanguage } from "../../host-language.js";
import { electronSystemNotices } from "../../system-notices.js";
import type { UserServices } from "../../user-services.js";
import { noticeCheckService } from "../notice-check-service.js";
import { ElectronMailboxStore } from "./electron-mailbox-store.js";
import { noticesHidden } from "../../notice-privacy.js";
import { mailboxNoticeText } from "./mailbox-notice-text.js";
import { MailboxWatch } from "./mailbox-watch.js";

export function createMailboxWatch(
  services: UserServices, window: BrowserWindow, input: { isOpen(): boolean; send(channel: string): void },
): MailboxWatch {
  const version = app.getVersion();
  const clock = () => ({
    now: Date.now(), deviceZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    language: hostLanguage() === "en-US" ? "en" as const : "zh" as const,
  });
  // A check of its own: the one of the dialog remembers what the user is about to save.
  const checks = noticeCheckService(services);
  const show = electronSystemNotices(window);
  return new MailboxWatch({
    store: new ElectronMailboxStore(services.apiBaseUrl, services.ownerId, input.isOpen),
    adapter: new ImapInboxAdapter({ version, text: clock }),
    probe: async (account, signal) => {
      const session = await ImapSession.open(account, { version, signal });
      try { await session.examine(); } finally { await session.close(); }
    },
    check: (text, receivedAt) => checks.check({ text }, receivedAt),
    companies: () => trackedCompanies(services.applications),
    clock,
    changed: () => input.send("mailboxes:changed"),
    notify: (found) => show(mailboxNoticeText(found, hostLanguage(), noticesHidden()), () => input.send("mailboxes:open")),
  });
}
