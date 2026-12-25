/** The Offer a row tells of, so that the comparison and the last day to answer have it. */
import { readMailTimes } from "../../inbox-signals/mail-times.js";
import { readOfferTerms } from "../../inbox-signals/notice-offer.js";
import { emptyOffer, parseOffer, type ApplicationOffer } from "../offer.js";
import { dayText } from "./dates.js";

const DECLINED = /(?:拒|放弃|declin)[^，,。；;]{0,4}offer|offer[^，,。；;]{0,4}(?:拒|放弃|declin)/iu;
const ACCEPTED = /已接|接了|接受了|签约|已签|签了|三方|accepted|signed/iu;
const ANSWER_BY = /答复|回复|回信|确认|前回|之前回|reply|respond|answer|deadline|截止/iu;
/** "42K*15" says a monthly salary without the word for it. */
const BARE_PAY = /^\d+(?:\.\d+)?\s?[kKwW万千]?\s?(?:[*×x]\s?\d{2}(?:\.\d)?(?:\s?薪)?|[·]?\s?\d{2}\s?薪)$/u;

/** The largest figure without "a month" or "a year" that is still taken for a month's pay. */
const MOST_A_MONTH = 100_000;
const PAY_SAID = /薪|工资|待遇|总包|年包|base|salary|pay|package/iu;

/**
 * `after`: the day of applying, from which an answer date without a year is counted.
 * `chinese`: the row is written in Chinese, where a bare figure means a month's pay.
 */
export function rowOffer(
  status: string, salary: string, note: string, after: Date, chinese = false,
): ApplicationOffer | null {
  const parts = [status, salary, note].join("\n").split(/[\n；;]|\s\/\s|(?<=\p{Script=Han})\/|\/(?=\p{Script=Han})/u)
    .map((part) => part.trim()).filter(Boolean);
  const text = parts.map((part) =>
    BARE_PAY.test(part) || salary.includes(part) && !PAY_SAID.test(part) ? `薪资：${part}` : part).join("\n");
  const today = dayText(after);
  const terms = readOfferTerms(text, today);
  // A year's figure saved as a month's would count twelve times in the comparison.
  if (terms.salary !== undefined && !terms.salaryPeriod &&
    (!chinese || terms.salary >= MOST_A_MONTH || terms.currency && terms.currency !== "CNY")) delete terms.salary;
  const replyBy = answerDay(text, today);
  const decision = DECLINED.test(status) ? "declined" as const : ACCEPTED.test(status) ? "accepted" as const : "pending" as const;
  if (!Object.keys(terms).length && !replyBy && decision === "pending") return null;
  try {
    return parseOffer({ ...emptyOffer(), ...terms, salaryPeriod: terms.salaryPeriod ?? "month", replyBy: replyBy ?? null, decision });
  } catch {
    // A figure no Offer can hold stays in the notes, where the whole text is.
    return null;
  }
}

function answerDay(text: string, today: string): string | undefined {
  const days = new Set(text.split(/[。；;！!？?\n，,]|\.\s/u).filter((clause) => ANSWER_BY.test(clause)).flatMap((clause) =>
    // "周五前" means a day of the week it was written in, which a table does not tell.
    readMailTimes(clause, today).flatMap((time) => /\d/u.test(time.words) && time.days.length === 1 ? time.days : [])));
  return days.size === 1 ? [...days][0] : undefined;
}
