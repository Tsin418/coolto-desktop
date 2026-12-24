import type { ApplicationOffer } from "@desktop/types";
import { yearlySalary, type OfferCurrency, type OfferDecision } from "../../../../tracker/offer.js";
import { localeCode, localizedRecord, translate, translateFormat } from "../i18n/locale.js";

export const OFFER_DECISION_LABELS = localizedRecord<OfferDecision>({
  pending: "还在考虑", accepted: "已接受", declined: "已婉拒",
});
export const OFFER_CURRENCY_LABELS = localizedRecord<OfferCurrency>({
  CNY: "人民币", HKD: "港币", USD: "美元", SGD: "新加坡元", EUR: "欧元", GBP: "英镑", JPY: "日元",
});

export function money(amount: number, currency: OfferCurrency): string {
  return new Intl.NumberFormat(localeCode(), {
    style: "currency", currency, maximumFractionDigits: 0,
  }).format(amount);
}

/** "¥30,000 每月 × 15" as the employer said it. */
export function salaryLabel(offer: ApplicationOffer): string {
  if (offer.salary === null) return "";
  const amount = money(offer.salary, offer.currency);
  if (offer.salaryPeriod === "year") return translateFormat("{amount} 每年", { amount });
  return offer.salaryMonths === null ? translateFormat("{amount} 每月", { amount })
    : translateFormat("{amount} 每月 × {months}", { amount, months: offer.salaryMonths });
}

export function yearlyLabel(offer: ApplicationOffer): string {
  const amount = yearlySalary(offer);
  return amount === undefined ? "" : money(amount, offer.currency);
}

/** The package as the employer said it; no figure is worked out from another. */
export function totalLabel(offer: ApplicationOffer): string {
  return offer.totalPackage === null ? "" : money(offer.totalPackage, offer.currency);
}

export function dayText(day: string | null): string {
  return day ? new Date(`${day}T00:00:00`).toLocaleDateString(localeCode()) : "";
}

/** The last day to answer and how far away it is; a passed or decided one only names the day. */
export function replyByLabel(offer: ApplicationOffer, now = Date.now()): string {
  if (!offer.replyBy) return "";
  const today = new Date(now);
  const days = Math.round((Date.parse(`${offer.replyBy}T00:00:00Z`)
    - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000);
  const day = new Date(`${offer.replyBy}T00:00:00`).toLocaleDateString(localeCode());
  if (offer.decision !== "pending") return day;
  if (days < 0) return `${day} · ${translate("已过期")}`;
  return `${day} · ${days ? translateFormat("还有 {count} 天", { count: days }) : translate("今天截止")}`;
}
