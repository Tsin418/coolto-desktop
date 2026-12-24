/** What a stated pay comes to in a month, for the sources whose wording is certain. Anything else is unknown. */
export type PayCurrency = "CNY" | "HKD";
export interface MonthlyPay { currency: PayCurrency; amount: number }

const DAYS = 21.75;
const HOURS = 8;
const PER_MONTH: Record<string, number> = { year: 1 / 12, month: 1, week: 52 / 12, day: DAYS, hour: DAYS * HOURS };
const FIGURE = "(\\d[\\d,]*(?:\\.\\d+)?)";
/** "8–12K/月", as the state platform and Moka boards are written here. */
const THOUSANDS = new RegExp(`^${FIGURE}(?:–${FIGURE})?K/月$`, "u");
/** "CNY 200,000–300,000 / year" */
const RANGE = new RegExp(`^(CNY|RMB|HKD) ${FIGURE}(?:–${FIGURE})? / (year|month|week|day|hour)$`, "u");
/** "月薪32,315元", "時薪 港幣 796 元": Hong Kong government posts. The month counts before the day and the hour. */
const HONG_KONG: ReadonlyArray<readonly [RegExp, number]> = [["月薪", 1], ["日薪", DAYS], ["時薪", DAYS * HOURS]]
  .map(([word, times]) => [new RegExp(`${word}[\\s:：]*(?:港幣)?\\s*\\$?${FIGURE}`, "gu"), times as number] as const);

/** The most the posting names, so that a range is kept when any of it is enough. */
export function monthlyPay({ pay, sourceId }: { pay: string | null; sourceId: string }): MonthlyPay | null {
  if (!pay) return null;
  if (sourceId === "hk-government") {
    for (const [pattern, times] of HONG_KONG) {
      const amounts = [...pay.matchAll(pattern)].map(([, amount = ""]) => figure(amount) * times);
      if (amounts.length) return { currency: "HKD", amount: Math.max(...amounts) };
    }
    return null;
  }
  const short = THOUSANDS.exec(pay);
  if (short) return { currency: "CNY", amount: figure(short[2] ?? short[1]!) * 1000 };
  const [, currency, low = "", high, period = ""] = RANGE.exec(pay) ?? [];
  if (!currency) return null;
  return { currency: currency === "HKD" ? "HKD" : "CNY", amount: figure(high ?? low) * PER_MONTH[period]! };
}

function figure(text: string): number { return Number(text.replace(/,/gu, "")); }
