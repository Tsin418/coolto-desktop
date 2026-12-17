/**
 * Arabic-number tokenization for evidence numbers. A number may touch Han
 * text ("营收提升10%", "12个月") but not a Latin word or another number
 * ("H5", "B2B", "v1.2"), except after a multiplier "x" ("7x24h"). The digit
 * run is captured atomically (lookahead + backreference) so a rejected suffix
 * can never backtrack into a shorter, different number ("3.2s" must not
 * become "3"). Chinese units end the token even when Han or Latin text
 * follows ("1.2 亿元", "10万QPS"); 万 right before 亿 is left alone so "万亿"
 * is never read as 万. Common unit suffixes ("3.2s", "2x", "100ms", "5GB")
 * end a number instead of hiding it.
 */
const ARABIC_NUMBER_REGEX = new RegExp(
  String.raw`(?<!\d)(?<!\d[.,])(?:(?<!\p{Script=Latin})|(?<=\dx))` +
    String.raw`(?:\p{Sc}\s*)?(?=(\d+(?:[.,]\d+)*))\1(?:` +
    String.raw`\s*(?:百万|千万|百亿|千亿|万(?!亿)|亿|千|百(?!分))(?:\s*\+)?(?:\s*%)?` +
    String.raw`|(?:\s*[kmb](?!\p{Script=Latin}))?(?:\s*\+)?(?:\s*%)?` +
    String.raw`(?=(?:ms|s|x|h|hrs?|mins?|[kmgtp]b|kg|km)(?!\p{Script=Latin})` +
    String.raw`|(?![\p{Script=Latin}\d])))`,
  "giu",
);

const THOUSANDS_GROUPED = /^\d{1,3}(?:,\d{3})+(?:\.\d+)*$/u;

const UNIT_MULTIPLIERS: Record<string, number> = {
  百万: 1_000_000,
  千万: 10_000_000,
  百亿: 10_000_000_000,
  千亿: 100_000_000_000,
  万: 10_000,
  亿: 100_000_000,
  千: 1_000,
  百: 100,
  k: 1_000,
  m: 1_000_000,
  b: 1_000_000_000,
};

/**
 * NFKC folds full-width digits, "％" and "，" into ASCII ("１０％" -> "10%").
 * Circled or parenthesized list markers ("①", "⑴") and super/subscripts
 * ("¹", "₂") are layout, not claims, so they are blanked before NFKC would
 * turn them into digits.
 */
export function normalizeNumberText(value: string): string {
  return value
    .replace(
      /[²³¹⁰-₟①-⓿❶-➓㈠-㉟㊀-㊿]/gu,
      " ",
    )
    .normalize("NFKC");
}

/** Raw Arabic number tokens of already-normalized text, in source order. */
export function arabicNumberTokens(text: string): string[] {
  return [...text.matchAll(ARABIC_NUMBER_REGEX)].flatMap((match) => {
    const digits = match[1]!;
    if (!digits.includes(",") || THOUSANDS_GROUPED.test(digits)) {
      return [match[0]];
    }
    // NFKC folds "，" into ",": "3，5 人" is a list of two numbers, not 35.
    const parts = digits.split(",");
    const last = parts.pop()!;
    return [...parts, match[0].replace(digits, last)];
  });
}

/**
 * Canonical value of a cleaned Arabic token ("4.1m" -> "4100000"), or
 * undefined when the token is not a single Arabic number.
 */
export function canonicalArabicNumber(clean: string): string | undefined {
  const arabic =
    /^(\d+(?:\.\d+)?)(百万|千万|百亿|千亿|万|亿|千|百|k|m|b)?\+?%?$/.exec(clean);
  if (!arabic) return undefined;
  const value = Number.parseFloat(arabic[1]!);
  const unit = arabic[2];
  if (!unit) return String(value);
  // Scaling a decimal by a unit leaves binary floating-point residue
  // ("4.1M" -> 4099999.9999999995); 12 significant digits removes it
  // without merging any two numbers a resume could distinguish.
  return String(Number((value * UNIT_MULTIPLIERS[unit]!).toPrecision(12)));
}
