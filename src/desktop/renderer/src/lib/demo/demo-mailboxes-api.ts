import type { MailboxesDesktopApi, MailboxState } from "@desktop/types";

const NONE: MailboxState = { mailboxes: [], checking: false, notify: true };

/** The browser demo reads no mailbox. */
export const demoMailboxesApi: MailboxesDesktopApi = {
  state: async () => NONE,
  connect: async () => ({ ok: false, problem: "network", oddCode: false }),
  cancelConnect: async () => undefined,
  check: async () => NONE,
  disconnect: async () => NONE,
  setNotify: async () => NONE,
  found: async () => [],
  text: async () => "",
  dismiss: async () => undefined,
  undoNotice: async () => ({ status: "gone" }),
  onChanged: () => () => undefined,
  onOpen: () => () => undefined,
};
