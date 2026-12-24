import { connectionError, ImapError } from "./imap-error.js";

/** One answer of the server: its text, cut where a block of raw bytes stands in it. */
export type ImapResponse = (string | Buffer)[];

/** What is still allowed to arrive for one command. */
export interface ImapBudget { bytes: number; responses: number }

const LONGEST_LINE = 2 * 1024 * 1024;
const MOST_LITERALS = 64;
const LITERAL = /\{(\d{1,10})\}$/u;

/**
 * Takes the answers of a mail server apart. The server is not trusted: every length is checked before
 * anything is kept for it, and nothing is read that no command is waiting for.
 */
export class ImapReader {
  #chunk: Buffer = Buffer.alloc(0);
  #at = 0;

  public constructor(private readonly source: AsyncIterator<unknown>) {}

  /** Undefined when the server has closed the connection. */
  public async next(budget: ImapBudget): Promise<ImapResponse | undefined> {
    if (budget.responses <= 0) throw new ImapError("too_large");
    budget.responses -= 1;
    const parts: ImapResponse = [];
    for (;;) {
      const line = await this.#line(budget);
      if (line === undefined) {
        if (parts.length > 0) throw new ImapError("network");
        return undefined;
      }
      const literal = LITERAL.exec(line);
      if (!literal) { parts.push(line); return parts; }
      if (parts.length >= MOST_LITERALS * 2) throw new ImapError("too_large");
      parts.push(line.slice(0, literal.index), await this.#bytes(Number(literal[1]), budget));
    }
  }

  async #line(budget: ImapBudget): Promise<string | undefined> {
    const pieces: Buffer[] = [];
    let length = 0;
    for (;;) {
      const end = this.#chunk.indexOf(10, this.#at);
      const piece = this.#chunk.subarray(this.#at, end < 0 ? undefined : end + 1);
      length += piece.length;
      take(budget, piece.length);
      if (length > LONGEST_LINE) throw new ImapError("too_large");
      if (piece.length > 0) pieces.push(piece);
      this.#at += piece.length;
      // One character per byte, as nothing says yet which charset the bytes are in.
      if (end >= 0) return Buffer.concat(pieces).toString("latin1").replace(/\r?\n$/u, "");
      if (!await this.#more()) {
        if (length > 0) throw new ImapError("network");
        return undefined;
      }
    }
  }

  async #bytes(count: number, budget: ImapBudget): Promise<Buffer> {
    take(budget, count);
    const pieces: Buffer[] = [];
    let missing = count;
    for (;;) {
      const piece = this.#chunk.subarray(this.#at, this.#at + missing);
      if (piece.length > 0) pieces.push(piece);
      this.#at += piece.length;
      missing -= piece.length;
      if (missing === 0) return Buffer.concat(pieces);
      if (!await this.#more()) throw new ImapError("network");
    }
  }

  async #more(): Promise<boolean> {
    const { done, value } = await this.source.next().catch((cause: unknown) => { throw connectionError(cause); });
    if (done) return false;
    this.#chunk = Buffer.isBuffer(value) ? value : Buffer.from(value as Uint8Array);
    this.#at = 0;
    return true;
  }
}

function take(budget: ImapBudget, bytes: number): void {
  budget.bytes -= bytes;
  if (budget.bytes < 0) throw new ImapError("too_large");
}
