export const OFFER_DECISIONS = ["pending", "accepted", "declined"] as const;
export type OfferDecision = (typeof OFFER_DECISIONS)[number];

export const OFFER_CURRENCIES = ["CNY", "HKD", "USD", "SGD", "EUR", "GBP", "JPY"] as const;
export type OfferCurrency = (typeof OFFER_CURRENCIES)[number];

/** What the employer offered, as the user wrote it down. Everything but the decision may be unknown. */
export interface ApplicationOffer {
  /** Before tax, for one `salaryPeriod`, in `currency`. */
  salary: number | null;
  salaryPeriod: "month" | "year" | "day" | "hour";
  currency: OfferCurrency;
  /** Monthly salaries paid in one year, such as 13 or 14.5; without it a year has 12. */
  salaryMonths: number | null;
  city: string | null;
  /** The last day to answer, `YYYY-MM-DD` on the user's calendar. */
  replyBy: string | null;
  /** The year's package as the employer put it; it is not a salary and is never turned into one. */
  totalPackage: number | null;
  /** Signing fee and bonuses, in the employer's words. */
  bonus: string | null;
  /** The first day of work, `YYYY-MM-DD`. */
  startDate: string | null;
  note: string | null;
  decision: OfferDecision;
  /** When an accepted or declined answer was given; offers saved by earlier versions have none. */
  decidedAt?: string;
}

export const OFFER_PERIODS: readonly ApplicationOffer["salaryPeriod"][] = ["month", "year", "day", "hour"];
/** The legal average of paid days in a month, and the hours of one of them; how daily and hourly pay compare. */
export const PAID_DAYS_A_MONTH = 21.75;
export const HOURS_A_DAY = 8;

const MAX_SALARY = 1_000_000_000;
const MAX_CITY = 200;
const MAX_NOTE = 20_000;
const MAX_BONUS = 500;
const KEYS = new Set([
  "salary", "salaryPeriod", "currency", "salaryMonths", "city", "replyBy", "totalPackage", "bonus", "startDate",
  "note", "decision", "decidedAt",
]);

export function emptyOffer(): ApplicationOffer {
  return {
    salary: null, salaryPeriod: "month", currency: "CNY", salaryMonths: null,
    city: null, replyBy: null, totalPackage: null, bonus: null, startDate: null, note: null, decision: "pending",
  };
}

/** Checks an offer from the page, the store or a backup; the messages are for the user. */
export function parseOffer(value: unknown): ApplicationOffer {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Offer 内容无效");
  const offer = value as Record<string, unknown>;
  const unknown = Object.keys(offer).find((key) => !KEYS.has(key));
  if (unknown) throw new Error(`不支持字段 ${unknown}`);
  const salaryPeriod = oneOf(offer.salaryPeriod, OFFER_PERIODS, "薪资周期无效");
  return {
    salary: numberIn(offer.salary, 0, MAX_SALARY, "薪资必须是大于 0 的数字"),
    salaryPeriod,
    currency: oneOf(offer.currency, OFFER_CURRENCIES, "币种无效"),
    salaryMonths: numberIn(offer.salaryMonths, 0, 60, "薪数必须在 0 到 60 之间"),
    city: text(offer.city, MAX_CITY, "城市"),
    replyBy: day(offer.replyBy, "答复期限"),
    totalPackage: numberIn(offer.totalPackage, 0, MAX_SALARY, "总包必须是大于 0 的数字"),
    bonus: text(offer.bonus, MAX_BONUS, "奖金"),
    startDate: day(offer.startDate, "入职日期"),
    note: text(offer.note, MAX_NOTE, "备注"),
    decision: oneOf(offer.decision, OFFER_DECISIONS, "Offer 决定无效"),
    ...(offer.decidedAt === null || offer.decidedAt === undefined ? {} : { decidedAt: instant(offer.decidedAt) }),
  };
}

/**
 * The offer as a save at `now` stores it, with the time of its answer. An answer that stays keeps
 * its time, whatever else is edited; a time given with a changed answer is one being put back.
 */
export function datedOffer(
  before: { offer?: ApplicationOffer | null; updatedAt: string }, next: ApplicationOffer | null | undefined, now: string,
): ApplicationOffer | null {
  const offer = next === undefined ? before.offer : next;
  if (!offer) return null;
  const { decidedAt: given, ...rest } = offer;
  if (rest.decision === "pending") return rest;
  const earlier = before.offer?.decidedAt;
  // With no time noted, the last save is the best there is; a later one would move it.
  const decidedAt = rest.decision === before.offer?.decision ? earlier ?? before.updatedAt
    : given && given !== earlier ? given : now;
  return { ...rest, decidedAt };
}

/** What one year pays before tax and without a bonus; undefined while the salary is unknown. */
export function yearlySalary(offer: ApplicationOffer): number | undefined {
  if (offer.salary === null) return undefined;
  if (offer.salaryPeriod === "year") return offer.salary;
  if (offer.salaryPeriod === "month") return offer.salary * (offer.salaryMonths ?? 12);
  return monthlySalary(offer)! * 12;
}

/** What one month pays before tax, to compare offers quoted by the day, the hour, the month or the year. */
export function monthlySalary(offer: ApplicationOffer): number | undefined {
  if (offer.salary === null) return undefined;
  const times = { month: 1, year: 1 / 12, day: PAID_DAYS_A_MONTH, hour: PAID_DAYS_A_MONTH * HOURS_A_DAY };
  return offer.salary * times[offer.salaryPeriod];
}

function numberIn(value: unknown, above: number, most: number, message: string): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= above || value > most) {
    throw new Error(message);
  }
  return value;
}

function instant(value: unknown): string {
  if (typeof value !== "string" || value.length > 40 || !Number.isFinite(Date.parse(value))) {
    throw new Error("Offer 决定时间无效");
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

function day(value: unknown, label: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value)
    ? new Date(`${value}T00:00:00Z`) : undefined;
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error(`${label}无效`);
  }
  return value as string;
}
