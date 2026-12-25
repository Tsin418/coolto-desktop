import { ImapInboxAdapter } from "../../src/inbox-signals/imap/imap-inbox-adapter.js";
import { ImapSession } from "../../src/inbox-signals/imap/imap-session.js";
import { trackedCompanies } from "../../src/inbox-signals/unrelated-mail.js";
import { MailboxWatch } from "../../src/desktop/main/mail-connections/mailbox/mailbox-watch.js";
import type { FoundNoticeView } from "../../src/desktop/shared/types/mailboxes.js";
import { fakeMailServer, type FakeMailServerOptions } from "./fake-mail-server.js";
import { NOW, noticeDialog, ZONE } from "./notice-tracker.js";

export const ACCOUNT = { service: "qq" as const, address: "me@qq.com", code: "abcdefghijklmnop" };

/** The whole way from a mail server on this computer to the list on the "Today" page. */
export async function mailbox(options: FakeMailServerOptions = {}) {
  const server = await fakeMailServer({ user: ACCOUNT.address, ...options });
  const tracker = await noticeDialog();
  const time = { now: NOW };
  const saved: { value: unknown; writes: number } = { value: undefined, writes: 0 };
  const notified: FoundNoticeView[][] = [];
  const socket = { openSocket: server.openSocket, version: "0.2.0", times: { connect: 2_000, command: 1_000, session: 20_000 } };
  const clock = () => ({ now: time.now, deviceZone: ZONE, language: "zh" as const });
  const open = () => new MailboxWatch({
    store: {
      read: async () => saved.value === undefined ? undefined : JSON.parse(JSON.stringify(saved.value)) as unknown,
      write: async (state) => { saved.value = state.mailboxes.length ? JSON.parse(JSON.stringify(state)) : undefined; saved.writes += 1; },
    },
    adapter: new ImapInboxAdapter({ ...socket, text: clock, now: () => time.now }),
    probe: async (account, signal) => {
      const session = await ImapSession.open(account, { ...socket, signal });
      try { await session.examine(); } finally { await session.close(); }
    },
    check: (text, receivedAt) => tracker.open(tracker.applications, () => time.now).check({ text }, receivedAt),
    companies: () => trackedCompanies(tracker.applications),
    clock, changed: () => undefined, notify: (found) => { notified.push(found); },
  });
  const watch = open();
  return {
    ...tracker, openDialog: tracker.open, server, saved, notified, time, watch, open,
    /** Connects and waits for the first look. */
    async connected() {
      const result = await watch.connect(ACCOUNT);
      if (!result.ok) throw new Error(`not connected: ${result.problem}`);
      return watch.check();
    },
    close: () => server.close(),
  };
}

/** One line for each found notice, as short as the page shows it. */
export function lines(found: readonly FoundNoticeView[]): string[] {
  return found.map((item) => [item.kind, item.unclear ? "?" : "", item.companyName || item.subject, item.at ?? "", item.due ? "due" : ""].filter(Boolean).join(" "));
}
