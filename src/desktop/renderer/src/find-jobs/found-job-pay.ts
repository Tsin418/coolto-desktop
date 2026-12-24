/** The "least pay" filter over what was already found. */
import { monthlyPay, type PayCurrency } from "../../../../job-search/pay.js";
import type { FoundJobView } from "../../../shared/types.js";

export type { PayCurrency };

/** The currency most of these jobs name their pay in; undefined when none does. */
export function payCurrency(jobs: readonly FoundJobView[]): PayCurrency | undefined {
  const named = jobs.flatMap((job) => monthlyPay(job)?.currency ?? []);
  if (!named.length) return undefined;
  return named.filter((currency) => currency === "HKD").length * 2 > named.length ? "HKD" : "CNY";
}

export const PAY_STEPS: Record<PayCurrency, readonly number[]> = {
  CNY: [3_000, 5_000, 8_000, 10_000, 15_000, 20_000, 30_000],
  HKD: [15_000, 20_000, 25_000, 30_000, 40_000, 50_000],
};

/** `least` is "any" or "CNY:10000". A job that names no pay, or names another currency, stays. */
export function paysEnough(job: FoundJobView, least: string): boolean {
  const [currency, amount] = least.split(":");
  const stated = amount ? monthlyPay(job) : null;
  return !stated || stated.currency !== currency || stated.amount >= Number(amount);
}
