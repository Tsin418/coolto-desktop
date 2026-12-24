import type { Duplex } from "node:stream";
import { connect } from "node:tls";

import { connectionError, ImapError } from "./imap-error.js";
import { assertReadOnlyCommand } from "./imap-commands.js";
import { ImapReader, type ImapBudget, type ImapResponse } from "./imap-reader.js";

/** Opens the encrypted connection to a mail server. Tests hand in their own. */
export type OpenMailSocket = (host: string) => Duplex & { once(event: "secureConnect", listener: () => void): unknown };

/**
 * Encrypted from the first byte, on the port kept for that, and only with the server that the certificate
 * names. `rejectUnauthorized` is written out, as an environment variable of Node could turn its default off.
 */
export const openMailSocket: OpenMailSocket = (host) => connect({
  host, port: 993, servername: host, rejectUnauthorized: true, minVersion: "TLSv1.2",
});

export interface ImapTimes { connect: number; command: number; session: number }
const TIMES: ImapTimes = { connect: 15_000, command: 30_000, session: 180_000 };

/** The wire to a mail server: nothing but read-only commands goes out, and no answer is waited for forever. */
export class ImapWire {
  readonly #reader: ImapReader;
  readonly #session: NodeJS.Timeout;
  #answer: NodeJS.Timeout | undefined;

  private constructor(private readonly socket: Duplex, private readonly times: ImapTimes) {
    this.#reader = new ImapReader(socket[Symbol.asyncIterator]());
    this.#session = setTimeout(() => this.#giveUp(), times.session);
  }

  public static async open(host: string, options: {
    openSocket?: OpenMailSocket; times?: Partial<ImapTimes>; signal?: AbortSignal;
  } = {}): Promise<ImapWire> {
    const times = { ...TIMES, ...options.times };
    if (options.signal?.aborted) throw new ImapError("network");
    const socket = (options.openSocket ?? openMailSocket)(host);
    // A connection that breaks between two commands is found out by the next one.
    socket.on("error", () => undefined);
    const stop = (): void => { socket.destroy(new ImapError("network")); };
    options.signal?.addEventListener("abort", stop, { once: true });
    socket.once("close", () => options.signal?.removeEventListener("abort", stop));
    const timer = setTimeout(stop, times.connect);
    try {
      await new Promise<void>((resolve, reject) => {
        socket.once("secureConnect", resolve);
        socket.once("error", (cause) => reject(connectionError(cause)));
        socket.once("close", () => reject(new ImapError("network")));
      });
    } catch (cause) {
      socket.destroy();
      throw cause;
    } finally { clearTimeout(timer); }
    return new ImapWire(socket, times);
  }

  public send(command: string): void {
    assertReadOnlyCommand(command);
    this.socket.write(`${command}\r\n`);
  }

  public async read(budget: ImapBudget): Promise<ImapResponse | undefined> {
    this.#answer ??= setTimeout(() => this.#giveUp(), this.times.command);
    return this.#reader.next(budget);
  }

  /** The command has its answer; the next one gets its own time. */
  public answered(): void {
    clearTimeout(this.#answer);
    this.#answer = undefined;
  }

  public close(): void {
    this.answered();
    clearTimeout(this.#session);
    this.socket.destroy();
  }

  #giveUp(): void {
    this.socket.destroy(new ImapError("network"));
  }
}
