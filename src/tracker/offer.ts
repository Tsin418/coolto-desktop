export const OFFER_DECISIONS = ["pending", "accepted", "declined"] as const;
export type OfferDecision = (typeof OFFER_DECISIONS)[number];

export const OFFER_CURRENCIES = ["CNY", "HKD", "USD", "SGD", "EUR", "GBP", "JPY"] as const;
export type OfferCurrency = (typeof OFFER_CURRENCIES)[number];

/** What the employer offered, as the user wrote it down. Everything but the decision may be unknown. */
export interface ApplicationOffer {
  /** Before tax, for one `salaryPeriod`, in `currency`. */
  salary: number | null;
  salaryPeriod: "month" | "year";
  currency: OfferCurrency;
  /** Monthly salaries paid in one year, such as 13 or 14.5; without it a year has 12. */
  salaryMonths: number | null;
  city: string | null;
  /** The last day to answer, `YYYY-MM-DD` on the user's calendar. */
  replyBy: string | null;
  note: string | null;
  decision: OfferDecision;
}

const MAX_SALARY = 1_000_000_000;
const MAX_CITY = 200;
const MAX_NOTE = 20_000;
const KEYS = new Set([
  "salary", "salaryPeriod", "currency", "salaryMonths", "city", "replyBy", "note", "decision",
]);

export function emptyOffer(): ApplicationOffer {
  return {
    salary: null, salaryPeriod: "month", currency: "CNY", salaryMonths: null,
    city: null, replyBy: null, note: null, decision: "pending",
  };
}

/** Checks an offer from the page, the store or a backup; the messages are for the user. */
export function parseOffer(value: unknown): ApplicationOffer {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Offer 内容无效");
  const offer = value as Record<string, unknown>;
  const unknown = Object.keys(offer).find((key) => !KEYS.has(key));
  if (unknown) throw new Error(`不支持字段 ${unknown}`);
  if (offer.salaryPeriod !== "month" && offer.salaryPeriod !== "year") throw new Error("薪资周期无效");
  return {
    salary: numberIn(offer.salary, 0, MAX_SALARY, "薪资必须是大于 0 的数字"),
    salaryPeriod: offer.salaryPeriod,
    currency: oneOf(offer.currency, OFFER_CURRENCIES, "币种无效"),
    salaryMonths: numberIn(offer.salaryMonths, 0, 60, "薪数必须在 0 到 60 之间"),
    city: text(offer.city, MAX_CITY, "城市"),
    replyBy: day(offer.replyBy),
    note: text(offer.note, MAX_NOTE, "备注"),
    decision: oneOf(offer.decision, OFFER_DECISIONS, "Offer 决定无效"),
  };
}

/** What one year pays before tax and without a bonus; undefined while the salary is unknown. */
export function yearlySalary(offer: ApplicationOffer): number | undefined {
  if (offer.salary === null) return undefined;
  return offer.salaryPeriod === "year" ? offer.salary : offer.salary * (offer.salaryMonths ?? 12);
}

function numberIn(value: unknown, above: number, most: number, message: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= above || value > most) {
    throw new Error(message);
  }
  return value;
}

function oneOf<T extends string>(value: unknown, values: readonly T[], message: string): T {
  if (!values.includes(value as T)) throw new Error(message);
  return value as T;
}

function text(value: unknown, most: number, label: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string" || value.length > most) throw new Error(`${label}无效`);
  return value.trim() || null;
}

function day(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value)
    ? new Date(`${value}T00:00:00Z`) : undefined;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("答复期限无效");
  }
  return value as string;
}
