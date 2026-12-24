import * as commands from "./imap-commands.js";
import { ImapError, refusal } from "./imap-error.js";
import type { ImapBudget, ImapResponse } from "./imap-reader.js";
import { ImapWire, type ImapTimes, type OpenMailSocket } from "./imap-socket.js";
import { imapValues, type ImapValue } from "./imap-values.js";

export interface ImapAccount { host: string; user: string; code: string }
export interface ImapOptions {
  /** Of the app, for servers that ask which program this is. */
  version: string;
  openSocket?: OpenMailSocket;
  times?: Partial<ImapTimes>;
  signal?: AbortSignal;
}
/** What the server sent for one mail, by name in capitals: `UID`, `RFC822.SIZE`, `BODY[…]`. */
export type ImapItems = ReadonlyMap<string, ImapValue>;

const SMALL: ImapBudget = { bytes: 256 * 1024, responses: 500 };
const LIST: ImapBudget = { bytes: 8 * 1024 * 1024, responses: 2_000 };
const HIGHEST_UID = 0xffff_ffff;
const GOODBYE_MS = 2_000;

/** One signed-in visit to the inbox of a mailbox, opened so that the server allows no change. */
export class ImapSession {
  #count = 0;
  #capabilities = new Set<string>();

  private constructor(private readonly wire: ImapWire) {}

  public static async open(account: ImapAccount, options: ImapOptions): Promise<ImapSession> {
    const session = new ImapSession(await ImapWire.open(account.host, options));
    try {
      await session.#greet();
      await session.#ask(commands.login(account.user, account.code), "rejected");
      // NetEase refuses to open a mailbox for a program that did not say its name.
      if (session.#capabilities.has("ID")) await session.#ask(commands.identify(options.version), null);
      return session;
    } catch (cause) {
      session.wire.close();
      throw cause;
    }
  }

  /** `validity` changes when the server has numbered the mails anew. */
  public async examine(): Promise<{ validity: string; next: number }> {
    const { lines } = await this.#ask("EXAMINE INBOX", "not_read_only");
    const text = lines.map((line) => line.filter((part) => typeof part === "string").join("")).join("\n");
    return {
      validity: /\[UIDVALIDITY (\d{1,10})\]/iu.exec(text)?.[1] ?? "0",
      next: Number(/\[UIDNEXT (\d{1,10})\]/iu.exec(text)?.[1] ?? 0),
    };
  }

  /** The numbers found, in order; null when the server does not know this kind of search. */
  public async search(command: string): Promise<number[] | null> {
    const { ok, lines } = await this.#ask(command, null, LIST);
    if (!ok) return null;
    const found = new Set<number>();
    for (const line of lines) {
      const numbers = typeof line[0] === "string" ? /^\* SEARCH([ \d]*)/iu.exec(line[0])?.[1] : undefined;
      for (const item of numbers?.match(/\d+/gu) ?? []) if (Number(item) > 0 && Number(item) <= HIGHEST_UID) found.add(Number(item));
    }
    return [...found].sort((left, right) => left - right);
  }

  /** What is known of each mail. One that cannot be understood is left out, the others still count. */
  public async fetch(command: string, budget: ImapBudget = LIST): Promise<ImapItems[]> {
    const { lines } = await this.#ask(command, "unexpected", budget);
    return lines.flatMap((line) => {
      const start = typeof line[0] === "string" ? /^\* \d{1,10} FETCH /iu.exec(line[0]) : null;
      if (!start) return [];
      try {
        const [items] = imapValues([(line[0] as string).slice(start[0].length), ...line.slice(1)]);
        return Array.isArray(items) ? [new Map(items.flatMap((item, index) =>
          index % 2 === 0 && typeof item === "string" ? [[item.toUpperCase(), items[index + 1] ?? null] as const] : []))] : [];
      } catch { return []; }
    });
  }

  public async close(): Promise<void> {
    // Everything is read by now: a server that does not answer must not hold up the user.
    const waited = setTimeout(() => this.wire.close(), GOODBYE_MS);
    try { await this.#ask("LOGOUT", null); }
    catch { /* The connection is closed either way. */ }
    finally { clearTimeout(waited); this.wire.close(); }
  }

  async #greet(): Promise<void> {
    const greeting = textOf(await this.wire.read({ ...SMALL }));
    this.wire.answered();
    if (!/^\* OK\b/iu.test(greeting)) throw new ImapError(refusal(greeting, /^\* BYE\b/iu.test(greeting) ? "busy" : "unexpected"));
    this.#learn(greeting);
    if (this.#capabilities.size === 0) await this.#ask("CAPABILITY", null);
  }

  /**
   * Sends one command and collects what comes until its end. A refusal is an error when `refused` names
   * one. The server never gets more than the command: a request to continue is not answered.
   */
  async #ask(command: string, refused: ImapError["problem"] | null, limit = SMALL): Promise<{ ok: boolean; lines: ImapResponse[] }> {
    const tag = `A${this.#count += 1}`;
    const lines: ImapResponse[] = [];
    const budget = { ...limit };
    let goodbye = "";
    this.wire.send(`${tag} ${command}`);
    for (;;) {
      const response = await this.wire.read(budget);
      if (!response) throw new ImapError(refusal(goodbye, "network"));
      const text = textOf(response);
      const end = /^(A\d+) (OK|NO|BAD)\b/iu.exec(text);
      if (end?.[1] === tag) {
        this.wire.answered();
        const ok = end[2]!.toUpperCase() === "OK";
        if (!ok && refused) throw new ImapError(refusal(readable(text), refused));
        if (ok) this.#learn(text);
        return { ok, lines };
      }
      if (!text.startsWith("* ")) throw new ImapError("unexpected");
      if (/^\* BYE\b/iu.test(text)) goodbye = readable(text);
      this.#learn(text);
      lines.push(response);
    }
  }

  #learn(text: string): void {
    const list = /^\* CAPABILITY (.*)$/iu.exec(text)?.[1] ?? /\[CAPABILITY ([^\]]*)\]/iu.exec(text.slice(0, 5_000))?.[1];
    for (const name of list?.split(/\s+/u) ?? []) this.#capabilities.add(name.toUpperCase());
  }
}

function textOf(response: ImapResponse | undefined): string {
  if (!response) throw new ImapError("network");
  return typeof response[0] === "string" ? response[0] : "";
}

/** Chinese servers explain a refusal in UTF-8, although the protocol only knows ASCII. */
function readable(text: string): string {
  return Buffer.from(text.slice(0, 2_000), "latin1").toString("utf8");
}
