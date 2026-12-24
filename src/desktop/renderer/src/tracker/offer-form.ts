import type { ApplicationOffer } from "../../../../tracker/offer.js";

/** The offer as its fields hold it: every value is the text in an input. */
export interface OfferForm {
  salary: string;
  /** Empty while nobody said whether the salary is by month or by year. */
  salaryPeriod: ApplicationOffer["salaryPeriod"] | "";
  currency: ApplicationOffer["currency"];
  salaryMonths: string;
  totalPackage: string;
  bonus: string;
  city: string;
  replyBy: string;
  startDate: string;
  note: string;
  decision: ApplicationOffer["decision"];
}

export function offerForm(offer: ApplicationOffer, periodUnknown = false): OfferForm {
  return {
    salary: offer.salary?.toString() ?? "", salaryPeriod: periodUnknown ? "" : offer.salaryPeriod,
    currency: offer.currency, salaryMonths: offer.salaryMonths?.toString() ?? "",
    totalPackage: offer.totalPackage?.toString() ?? "", bonus: offer.bonus ?? "", city: offer.city ?? "",
    replyBy: offer.replyBy ?? "", startDate: offer.startDate ?? "", note: offer.note ?? "", decision: offer.decision,
  };
}

/** What is saved; undefined while a salary stands there without its month or year. */
export function offerOf(form: OfferForm): ApplicationOffer | undefined {
  const salary = Number(form.salary) || null;
  if (salary && !form.salaryPeriod) return undefined;
  const salaryPeriod = form.salaryPeriod || "month";
  return {
    salary, salaryPeriod, currency: form.currency,
    salaryMonths: salaryPeriod === "month" ? Number(form.salaryMonths) || null : null,
    totalPackage: Number(form.totalPackage) || null, bonus: String(form.bonus).trim() || null,
    city: form.city.trim() || null, replyBy: form.replyBy || null, startDate: form.startDate || null,
    note: form.note.trim() || null, decision: form.decision,
  };
}
