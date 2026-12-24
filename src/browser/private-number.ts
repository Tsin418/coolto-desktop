/** Numbers that identify a person or an account by themselves, whatever the field is called. */
const CHINESE_ID = /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dX](?![\dX])/giu;
const CARD = /(?<!\d)(?:62\d{14,17}|4\d{15}|5[1-5]\d{14}|2[2-7]\d{14}|3[47]\d{13})(?!\d)/gu;
const US_SSN = /(?<![\d-])(?!000|666|9)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\d-])/u;
const HONG_KONG_ID = /(?<![\p{L}\d])[A-Z]{1,2}\d{6} ?\([\dA]\)/iu;
const TAIWAN_ID = /(?<![\p{L}\d])[A-Z][12]\d{8}(?!\d)/giu;
/** People write long numbers in groups. */
const GAPS = /(?<=\d)[ -](?=[\dXx])/gu;

/** What kind of number a text holds that only the user may write into a page, else "". */
export function privateNumberIn(value: string): "" | "证件号码" | "银行卡号" {
  const text = value.normalize("NFKC").replace(/\p{Cf}/gu, "");
  const joined = text.replace(GAPS, "");
  if (US_SSN.test(text) || HONG_KONG_ID.test(text) || (joined.match(CHINESE_ID) ?? []).some(hasIdChecksum) ||
    (text.match(TAIWAN_ID) ?? []).some(hasTaiwanChecksum)) return "证件号码";
  return (joined.match(CARD) ?? []).some(hasCardChecksum) ? "银行卡号" : "";
}

function hasIdChecksum(id: string): boolean {
  const sum = [...id.slice(0, 17)].reduce((all, digit, at) => all + Number(digit) * (2 ** (17 - at) % 11), 0);
  return "10X98765432"[sum % 11] === id[17]!.toUpperCase();
}

function hasCardChecksum(card: string): boolean {
  const sum = [...card].reverse().reduce((all, digit, at) => {
    const value = Number(digit) * (at % 2 ? 2 : 1);
    return all + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

const TAIWAN_LETTERS = "ABCDEFGHJKLMNPQRSTUVXYWZIO";
function hasTaiwanChecksum(id: string): boolean {
  const letter = TAIWAN_LETTERS.indexOf(id[0]!.toUpperCase()) + 10;
  const sum = Math.floor(letter / 10) + (letter % 10) * 9 +
    [...id.slice(1)].reduce((all, digit, at) => all + Number(digit) * (at === 8 ? 1 : 8 - at), 0);
  return letter >= 10 && sum % 10 === 0;
}
