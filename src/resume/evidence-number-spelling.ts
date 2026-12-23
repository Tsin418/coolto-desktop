/**
 * Respells numbers that touch Latin letters before they are tokenized. The tokenizer skips a digit
 * next to a Latin letter ("H5", "B2B", "v1.2"), so a currency code, "Top", "bn" or "w" (万) would
 * otherwise hide the number from the check, and an altered one would pass.
 */

/** Digits that are not part of a longer word or number. */
const DIGITS = String.raw`(?<![\p{Script=Latin}\d]|\d[.,])(\d+(?:[.,]\d+)*)`;

/** Words that state an amount, rank or score when a number follows without a space. */
const LABEL_BEFORE =
  /(?<![\p{Script=Latin}\d])(rmb|cny|usd|hkd|sgd|jpy|eur|gbp|us|top|gpa|roi)(?=\d)/giu;

const SCALES: Record<string, string> = { mn: "million", bn: "billion", tn: "trillion" };
const ENGLISH_SHORT_SCALE = new RegExp(String.raw`${DIGITS}\s*(mn|bn|tn)(?!\p{Script=Latin})`, "giu");

/** A "W" that is watts stays a plain number, so it never supports the same figure in 万. */
const WATTS = new RegExp(String.raw`${DIGITS}w(?=\s*(?:快充|闪充|充电|功率|电源|适配器|电机|光源|灯))`, "giu");
const METRIC = String.raw`(?:dau|mau|pv|uv|qps|gmv)(?!\p{Script=Latin})`;
const WAN = new RegExp(String.raw`${DIGITS}(w)(?:(?![\p{Script=Latin}\d])|(?=${METRIC}))`, "giu");
/** Written small, "10w" is 万. A capital is watts as often ("100W 设备"), so it needs a "+" or a metric. */
const SAYS_WAN = new RegExp(String.raw`^\s?(?:\+|${METRIC})`, "iu");

export function separateGluedNumbers(text: string): string {
  return text
    .replace(LABEL_BEFORE, "$1 ")
    .replace(ENGLISH_SHORT_SCALE, (_, digits: string, scale: string) => `${digits} ${SCALES[scale.toLowerCase()]!}`)
    .replace(WATTS, "$1 W")
    .replace(WAN, (whole: string, digits: string, letter: string, at: number, all: string) =>
      letter === "w" || SAYS_WAN.test(all.slice(at + whole.length, at + whole.length + 8)) ? `${digits}万` : whole);
}
