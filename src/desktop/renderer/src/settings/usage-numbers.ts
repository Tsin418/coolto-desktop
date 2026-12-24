import type { AiUsagePrice, AiUsageRow } from "../../../shared/types/ai-usage.js";

/** 1234567 as "1,234,567". */
export const count = (value: number, locale: string): string => value.toLocaleString(locale);

/** The part of the prompts the service read from its cache, or "—" before anything was counted. */
export function cacheShare(row: Pick<AiUsageRow, "input" | "cacheRead">): string {
  return row.input > 0 ? `${Math.round(row.cacheRead / row.input * 100)}%` : "—";
}

export function priceOf(prices: readonly AiUsagePrice[], row: Pick<AiUsageRow, "server" | "model">): AiUsagePrice | undefined {
  return prices.find((price) => price.server === row.server && price.model === row.model);
}

/** In the money the user's prices are in. Undefined unless every side that was used has a price. */
export function estimate(row: AiUsageRow, price: AiUsagePrice | undefined): number | undefined {
  // Counting a missing price as free would show less than was spent.
  if (!price || (price.inputPrice === undefined && row.input) || (price.outputPrice === undefined && row.output)) return undefined;
  return (row.input * (price.inputPrice ?? 0) + row.output * (price.outputPrice ?? 0)) / 1_000_000;
}

export function money(value: number, locale: string): string {
  return value.toLocaleString(locale, { maximumFractionDigits: value < 1 ? 4 : 2 });
}

/** "" and anything that is not a price of 0 or more gives undefined. */
export function parsePrice(text: string): number | undefined {
  const value = Number(text.trim().replace(/,/gu, ""));
  return text.trim() && Number.isFinite(value) && value >= 0 && value <= 1_000_000 ? value : undefined;
}
