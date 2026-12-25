/** The written salary of an offer, as a reply names it. */
import type { ApplicationOffer } from "../tracker/offer.js";
import type { ReplyLang } from "./reply-types.js";

export function salaryText(offer: ApplicationOffer | null | undefined, lang: ReplyLang): string {
  if (!offer || offer.salary === null) return "";
  const amount = offer.salary.toLocaleString("en-US");
  if (lang === "en") {
    const months = offer.salaryPeriod === "month" && offer.salaryMonths ? `, ${offer.salaryMonths} months a year` : "";
    return `${offer.currency} ${amount} per ${offer.salaryPeriod} before tax${months}`;
  }
  const unit = offer.currency === "CNY" ? "元" : ` ${offer.currency}`;
  const period = { month: "月", year: "年", day: "天", hour: "小时" }[offer.salaryPeriod];
  const months = offer.salaryPeriod === "month" && offer.salaryMonths ? `（${offer.salaryMonths} 薪）` : "";
  return `税前 ${amount}${unit}/${period}${months}`;
}

/** What a request for more starts from: the salary, else the year's package as stated. */
export function offeredText(offer: ApplicationOffer | null | undefined, lang: ReplyLang): string {
  const salary = salaryText(offer, lang);
  if (salary || !offer || offer.totalPackage === null) return salary;
  const amount = `${offer.currency} ${offer.totalPackage.toLocaleString("en-US")}`;
  return lang === "en" ? `a total package of ${amount}` : `总包 ${amount}`;
}
