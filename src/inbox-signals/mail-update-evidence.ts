import { comparable } from "./mail-company.js";

/** The latest text of the user that contains the quote; a mail comes before an answer about it. */
export function textWithQuote(texts: readonly string[], quote: string): string | undefined {
  const wanted = comparable(quote);
  return wanted ? texts.findLast((text) => comparable(text).includes(wanted)) : undefined;
}

export function requireQuote(texts: readonly string[], quote: string, what: string): string {
  const source = textWithQuote(texts, quote);
  if (source === undefined) {
    throw new Error(`${what}必须逐字来自用户给出的通知或用户自己说的话；没有写的内容请留空`);
  }
  return source;
}
