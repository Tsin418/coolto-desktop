import { wallTimeOf } from "../tracker/zoned-instant.js";
import { readClockWords } from "./mail-clock-words.js";
import type { MailDeadlineInput } from "./mail-update-types.js";
import type { ChatHead } from "./notice-chat-heads.js";
import { deadlineTitle, type NoticeLanguage } from "./notice-deadline.js";
import { dueAfter, dueIn } from "./notice-due-in.js";
import type { NoticeKind, NoticeSentence } from "./notice-kind.js";

interface CountedInput {
  kind: NoticeKind;
  /** The newest message, as written. */
  body: string;
  sentences: readonly NoticeSentence[];
  language: NoticeLanguage;
  text: string;
  heads: readonly ChatHead[];
  /** `YYYY-MM-DDTHH:mm` of this moment on the clock of this computer. */
  now: string;
  /** The header lines of the mail, when it is one. */
  header: string;
  sent: string;
  receivedAt: string | undefined;
  deviceZone: string;
}

const ASKS: readonly NoticeKind[] = ["assessment", "screening", "offer", "invited", "changed"];

/** A deadline that the notice gives as a span, counted from when the message arrived. */
export function countedDeadline(
  input: CountedInput,
): { deadline: MailDeadlineInput; from: "received" | "now" } | "unclear" | null {
  if (!ASKS.includes(input.kind)) return null;
  const span = dueIn(input.body);
  if (!span) return null;
  // Of an interview, a span that cannot be counted is beside its time.
  if (span === "unclear") return input.kind === "invited" || input.kind === "changed" ? null : "unclear";
  const sentence = input.sentences.find((item) => item.text.includes(span.words))?.text ?? span.sentence;
  const clause = sentence.split(/[，,]/u).find((item) => item.includes(span.words)) ?? span.words;
  const title = deadlineTitle(input.kind, { clause, sentence }, input.language);
  if (!title) return null;
  const received = receivedAt(input, span.words);
  return {
    deadline: { title, dueAt: dueAfter(received ?? input.now, span.minutes), timeQuote: clause.trim() },
    from: received ? "received" : "now",
  };
}

/** The stamp of the chat message or the mail that says it, else when the mailbox got it. */
function receivedAt(input: CountedInput, words: string): string | null {
  const line = input.text.split("\n").findIndex((item) => item.includes(words));
  const head = input.heads.filter((item) => item.line < line).at(-1);
  if (head) return `${head.day}T${head.clock}`;
  if (input.header.trim()) {
    const stamp = input.header.split("\n").find((item) => /^\W*(?:date|sent|发送时间|发件时间|时间|日期)\s*[:：]/iu.test(item));
    const [clock] = stamp ? readClockWords(stamp) : [];
    const minutes = clock?.minutes.length === 1 ? clock.minutes[0]! : 0;
    return `${input.sent}T${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }
  return input.receivedAt ? wallTimeOf(input.receivedAt, input.deviceZone) : null;
}
