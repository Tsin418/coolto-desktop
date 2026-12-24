/** A reply put together from what is saved; no model is asked, and nothing is sent. */
import type { ReplyFacts, ReplyKind, ReplyLang, ReplyLength, ReplyText } from "./reply-types.js";
import { writeEnglish } from "./reply-words-en.js";
import { writeChinese } from "./reply-words-zh.js";

export function writeReply(kind: ReplyKind, lang: ReplyLang, length: ReplyLength, facts: ReplyFacts): ReplyText {
  return (lang === "zh" ? writeChinese : writeEnglish)(kind, length, facts);
}
