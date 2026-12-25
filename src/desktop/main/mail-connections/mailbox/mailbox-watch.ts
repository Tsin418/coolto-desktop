import { randomUUID } from "node:crypto";
import { setImmediate } from "node:timers/promises";

import { connectionError, ImapError, needsTheUser, type ImapProblem } from "../../../../inbox-signals/imap/imap-error.js";
import type { ImapInboxAdapter } from "../../../../inbox-signals/imap/imap-inbox-adapter.js";
import type { ImapAccount } from "../../../../inbox-signals/imap/imap-session.js";
import type { InboxMessagePayloadV1 } from "../../../../inbox-signals/inbox-signal-types.js";
import { looksLikePassword, mailboxAccount, signIn } from "../../../../inbox-signals/mailbox/mail-services.js";
import { worthReading, type NoticeClock } from "../../../../inbox-signals/mailbox/mailbox-notice.js";
import type { FoundNoticeView, MailboxConnectResult, MailboxInput, MailboxState } from "../../../shared/types/mailboxes.js";
import type { NoticeCheckView } from "../../../shared/types/notices.js";
import { addNotice, DealtNotices, presentNotice } from "./found-notices.js";
import { mailboxState, savedMailboxes, trimmed, type MailboxStore, type SavedMailbox, type SavedMailboxes, type SavedNotice } from "./mailbox-state.js";

const EVERY_MS = 20 * 60_000;
/** A server that counts sign-ins is left alone for longer. */
const LIMITED_MS = 60 * 60_000;
const MAILS_AT_ONCE = 300;
const MOST_PAGES = 6;

export interface MailboxWatchInput {
  store: MailboxStore;
  adapter: Pick<ImapInboxAdapter, "fetch" | "hasMore">;
  /** Signs in and opens the inbox, to see whether the address and the code work. */
  probe(account: ImapAccount, signal: AbortSignal): Promise<void>;
  check(text: string, receivedAt: string): Promise<NoticeCheckView>;
  /** Names of the companies in the tracker. */
  companies(): Promise<string[]>;
  clock(): NoticeClock;
  changed(): void;
  notify(found: FoundNoticeView[]): void;
}

/**
 * Looks into the connected mailboxes now and then, and keeps what may be a notice until the user has
 * checked it. It reads only: neither the mailbox nor the tracker is ever changed from here.
 */
export class MailboxWatch {
  #loaded: Promise<SavedMailboxes> | undefined;
  #running: Promise<void> | undefined;
  #stop = new AbortController();
  #connecting: AbortController | undefined;
  readonly #asked = new Map<string | undefined, Promise<MailboxState>>();
  readonly #nextLook = new Map<string, number>();
  readonly #dealt = new DealtNotices();

  public constructor(private readonly input: MailboxWatchInput) {}

  public async state(): Promise<MailboxState> {
    return mailboxState(await this.#state(), this.#running !== undefined);
  }

  public async connect(input: MailboxInput): Promise<MailboxConnectResult> {
    const account = mailboxAccount(input);
    if ("problem" in account) return { ok: false, problem: account.problem, oddCode: false };
    this.cancelConnect();
    const waiting = this.#connecting = new AbortController();
    try {
      await this.input.probe(signIn(account), waiting.signal);
    } catch (cause) {
      const { problem } = connectionError(cause);
      return { ok: false, problem, oddCode: ["rejected", "code_needed"].includes(problem) && looksLikePassword(account.service, account.code) };
    }
    // The user gave up while the server was answering.
    if (waiting.signal.aborted) return { ok: false, problem: "network", oddCode: false };
    const state = await this.#state();
    const known = state.mailboxes.find((item) => item.address.toLowerCase() === account.address.toLowerCase());
    if (known) Object.assign(known, account, { problem: null, stopped: false }, known.host === account.host ? {} : { cursor: null });
    else state.mailboxes.push({ ...account, id: randomUUID(), cursor: null, lastCheckedAt: null, problem: null, stopped: false });
    delete state.lost;
    await this.#save(state);
    const id = (known ?? state.mailboxes.at(-1)!).id;
    void this.#look((item) => item.id === id).catch(() => undefined);
    return { ok: true, state: await this.state() };
  }

  public cancelConnect(): void {
    this.#connecting?.abort();
  }

  /** A stopped mailbox is only tried again when the user asks for exactly this one. */
  public check(id?: string): Promise<MailboxState> {
    const asked = this.#asked.get(id);
    // Pressed twice, it is one look: mail services count how often somebody signs in.
    if (asked) return asked;
    const look = this.#checkNow(id).finally(() => this.#asked.delete(id));
    this.#asked.set(id, look);
    return look;
  }

  async #checkNow(id: string | undefined): Promise<MailboxState> {
    // A look on its way may have begun before the mail the user is waiting for came in.
    await this.#running?.catch(() => undefined);
    await this.#look((item) => id === undefined ? !item.stopped : item.id === id);
    return this.state();
  }

  /** Called every few minutes; also finds out after a sleep that a look is overdue. */
  public async checkDue(): Promise<void> {
    if (this.#running) return;
    const { now } = this.input.clock();
    await this.#look((item) => !item.stopped && (this.#nextLook.get(item.id) ?? 0) <= now);
  }

  public async disconnect(id: string): Promise<MailboxState> {
    // The look that is on its way may be in this mailbox; the others are looked into again next time.
    this.#stop.abort();
    this.#stop = new AbortController();
    const state = await this.#state();
    state.mailboxes = state.mailboxes.filter((item) => item.id !== id);
    state.found = state.found.filter((item) => item.mailboxId !== id);
    state.settled = state.settled.filter((item) => item.mailboxId !== id);
    this.#nextLook.delete(id);
    await this.#save(state);
    return this.state();
  }

  public async setNotify(notify: boolean): Promise<MailboxState> {
    await this.#save(Object.assign(await this.#state(), { notify }));
    return this.state();
  }

  /** The found notices that still are news. Those the tracker knows by now are taken off for good. */
  public async found(): Promise<FoundNoticeView[]> {
    const state = await this.#state();
    const views = await this.#present([...state.found]);
    const left = state.found.filter((item) => views.some(({ notice, view }) => notice === item && !view));
    if (left.length > 0) {
      this.#dealt.settle(state, left, this.input.clock().now);
      await this.#save(state, false);
    }
    return views.flatMap(({ view }) => view ? [view] : [])
      .sort((one, other) => other.receivedAt.localeCompare(one.receivedAt));
  }

  public async text(id: string): Promise<string> {
    const notice = (await this.#state()).found.find((item) => item.id === id);
    if (!notice) throw new Error("这条通知已经处理过了");
    return notice.text;
  }

  public async dismiss(id: string): Promise<void> {
    const state = await this.#state();
    this.#dealt.settle(state, state.found.filter((item) => item.id === id), this.input.clock().now);
    await this.#save(state);
  }

  /** The save of this notice was taken back, so it waits to be checked again. */
  public async restore(id: string): Promise<void> {
    const state = await this.#state();
    if (this.#dealt.restore(state, id)) await this.#save(state);
  }

  /** Ends every connection; what has been read so far is kept. */
  public close(): void {
    this.cancelConnect();
    this.#stop.abort();
  }

  #look(wanted: (mailbox: SavedMailbox) => boolean): Promise<void> {
    const before = this.#running ?? Promise.resolve();
    const run = before.catch(() => undefined).then(async () => {
      const added: SavedNotice[] = [];
      for (const { id } of (await this.#state()).mailboxes.filter(wanted)) added.push(...await this.#read(id));
      if (added.length === 0 || !(await this.#state()).notify) return;
      const news = (await this.#present(added)).flatMap(({ view }) => view ? [view] : []);
      if (news.length > 0) this.input.notify(news);
    });
    const done = run.finally(() => {
      if (this.#running !== done) return;
      this.#running = undefined;
      this.input.changed();
    });
    this.#running = done;
    this.input.changed();
    return done;
  }

  /** Reads what is new in one mailbox. Returns the notices worth a notification. */
  async #read(id: string): Promise<SavedNotice[]> {
    const { signal } = this.#stop;
    const added: SavedNotice[] = [];
    const current = async (): Promise<SavedMailbox | undefined> =>
      signal.aborted ? undefined : (await this.#state()).mailboxes.find((item) => item.id === id);
    const mailbox = await current();
    if (!mailbox) return added;
    // The user sits in front of the list after connecting.
    const first = mailbox.lastCheckedAt === null;
    let problem: ImapProblem | null = null;
    try {
      const companies = await this.input.companies();
      for (let page = 0; page < MOST_PAGES; page += 1) {
        const { messages, cursor } = await this.input.adapter.fetch({
          connection: { id, provider: "imap", ...signIn(mailbox) }, cursor: mailbox.cursor, maxResults: MAILS_AT_ONCE,
          wants: (head) => worthReading(head, companies), signal,
        });
        for (const mail of messages) {
          // Reading hundreds of mails at once would hold up the window.
          await setImmediate();
          if (await current() !== mailbox) return [];
          const notice = this.#add(await this.#state(), mail, companies);
          if (notice) added.push(notice);
        }
        if (await current() !== mailbox) return [];
        mailbox.cursor = cursor;
        await this.#save(await this.#state(), messages.length > 0);
        if (!this.input.adapter.hasMore(cursor)) break;
      }
    } catch (cause) {
      if (await current() !== mailbox) return [];
      if (!(cause instanceof ImapError)) throw cause;
      ({ problem } = cause);
    }
    const { now } = this.input.clock();
    this.#nextLook.set(id, now + (problem === "limited" ? LIMITED_MS : EVERY_MS));
    Object.assign(mailbox, { problem, stopped: problem !== null && needsTheUser(problem) }, problem ? {} : { lastCheckedAt: new Date(now).toISOString() });
    await this.#save(await this.#state(), false);
    return first ? [] : added;
  }

  /** A mail the rules cannot take must not hold up the ones after it. */
  #add(state: SavedMailboxes, mail: InboxMessagePayloadV1, companies: readonly string[]): SavedNotice | null {
    try { return addNotice(state, mail, { companies, clock: this.input.clock(), id: randomUUID() }); }
    catch { return null; }
  }

  async #present(notices: readonly SavedNotice[]): Promise<{ notice: SavedNotice; view: FoundNoticeView | null }[]> {
    const result = [];
    for (const notice of notices) {
      result.push({ notice, view: await presentNotice(notice, this.input.clock(), (text) => this.input.check(text, notice.receivedAt)) });
      // With a thousand applications each one takes a while; the window must not wait for all of them.
      await setImmediate();
    }
    return result;
  }

  #state(): Promise<SavedMailboxes> {
    const loading = this.#loaded ??= this.input.store.read().then(savedMailboxes);
    // A locked file can open the next time.
    loading.catch(() => { if (this.#loaded === loading) this.#loaded = undefined; });
    return loading;
  }

  async #save(state: SavedMailboxes, tell = true): Promise<void> {
    Object.assign(state, trimmed(state, this.input.clock().now));
    await this.input.store.write(state);
    if (tell) this.input.changed();
  }
}
