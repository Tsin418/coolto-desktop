import { ImapError } from "./imap-error.js";
import type { ImapResponse } from "./imap-reader.js";

/** A value of an answer: words, raw bytes, `NIL`, or a list in brackets. */
export type ImapValue = string | Buffer | null | ImapValue[];

const DEEPEST = 40;
const MOST_VALUES = 20_000;
/** `BODY[HEADER.FIELDS (FROM SUBJECT)]<0>` is one word. */
const WORD = /[^\s()"[\]]+(?:\[[^\]]{0,500}\](?:<\d{1,10}>)?)?/uy;
const QUOTED = /"((?:[^"\\]|\\.)*)"/uy;
const SPACE = /\s+/uy;

/** The values of one answer, read in one pass and without recursion. */
export function imapValues(parts: ImapResponse): ImapValue[] {
  const top: ImapValue[] = [];
  const open: ImapValue[][] = [top];
  let count = 0;
  const add = (value: ImapValue): void => {
    count += 1;
    if (count > MOST_VALUES) throw new ImapError("too_large");
    open.at(-1)!.push(value);
  };
  for (const part of parts) {
    if (Buffer.isBuffer(part)) { add(part); continue; }
    for (let at = 0; at < part.length;) {
      const next = (pattern: RegExp): RegExpExecArray | null => {
        pattern.lastIndex = at;
        const match = pattern.exec(part);
        if (match) at += match[0].length;
        return match;
      };
      if (next(SPACE)) continue;
      if (part[at] === "(") {
        const list: ImapValue[] = [];
        add(list);
        open.push(list);
        if (open.length > DEEPEST) throw new ImapError("too_large");
        at += 1;
      } else if (part[at] === ")") {
        if (open.length === 1) throw new ImapError("unexpected");
        open.pop();
        at += 1;
      } else {
        const text = next(QUOTED);
        const word = text ? null : next(WORD);
        if (!text && !word) throw new ImapError("unexpected");
        add(text ? text[1]!.replace(/\\(.)/gu, "$1") : /^NIL$/iu.test(word![0]) ? null : word![0]);
      }
    }
  }
  if (open.length !== 1) throw new ImapError("unexpected");
  return top;
}
