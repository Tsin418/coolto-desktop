import type { ImapProblem } from "../../../inbox-signals/imap/imap-error.js";
import type { MailboxInput, MailboxInputProblem, MailServiceId } from "../../../inbox-signals/mailbox/mail-services.js";
import type { MailNoticeKind } from "../../../inbox-signals/mailbox/mailbox-notice.js";
import type { NoticeUndoResult } from "./notices.js";

export type { MailboxInput, MailNoticeKind, MailServiceId };
export type MailboxProblem = ImapProblem;

/** A mailbox read with an authorization code. The code itself never leaves the main process. */
export interface MailboxView {
  id: string;
  service: MailServiceId;
  address: string;
  host: string;
  lastCheckedAt: string | null;
  /** Why the last look did not work. */
  problem: MailboxProblem | null;
  /** No further look until the user has done something about the problem. */
  stopped: boolean;
}

export interface MailboxState {
  mailboxes: MailboxView[];
  checking: boolean;
  /** Show a notification of the system when a notice was found. */
  notify: boolean;
  /** Mailboxes connected before can no longer be read and have to be connected again. */
  lost?: boolean;
}

/** A mail that seems to be about an application. Nothing is written before the user has checked it. */
export interface FoundNoticeView {
  id: string;
  kind: MailNoticeKind;
  /** The time or the news could not be told for certain. */
  unclear: boolean;
  /** Of the saved application when it fits one, else as the mail writes it; may be empty. */
  companyName: string;
  roleName: string;
  at: string | null;
  /** `at` is the last moment, not the beginning. */
  due: boolean;
  subject: string;
  /** The address it came from: a mail can call itself what it likes. Empty when it has none. */
  sender: string;
  receivedAt: string;
}

export type MailboxConnectResult =
  | { ok: true; state: MailboxState }
  | { ok: false; problem: MailboxProblem | MailboxInputProblem; /** The code has another length than the codes of this service. */ oddCode: boolean };

export interface MailboxesDesktopApi {
  state(): Promise<MailboxState>;
  /** Signs in once to see whether it works, then keeps the code encrypted. */
  connect(input: MailboxInput): Promise<MailboxConnectResult>;
  /** Gives up a connection that is still being tried. */
  cancelConnect(): Promise<void>;
  /** Looks for new mail now. With an id, also in a mailbox that was stopped. */
  check(id?: string): Promise<MailboxState>;
  /** Forgets the mailbox: its code, and everything found in it. */
  disconnect(id: string): Promise<MailboxState>;
  setNotify(notify: boolean): Promise<MailboxState>;
  found(): Promise<FoundNoticeView[]>;
  /** The text of a found mail, for the dialog that checks notices. */
  text(id: string): Promise<string>;
  /** Saved, or no notice at all: it does not come back. */
  dismiss(id: string): Promise<void>;
  /**
   * Takes back everything one save wrote, or nothing of it. `id`: the mail that was saved; it is on
   * the list again afterwards, with any other the tracker knew only from that save.
   */
  undoNotice(undoId: string, id?: string): Promise<NoticeUndoResult>;
  onChanged(listener: () => void): () => void;
  /** A notification of the system was clicked. */
  onOpen(listener: () => void): () => void;
}
