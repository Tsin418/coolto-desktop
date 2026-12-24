export interface MeetingAccess {
  /** Opens in the system browser, which hands it to the meeting app. */
  url?: string;
  /** Typed into the meeting app when the link is missing or does not work. */
  code?: string;
}

/** Chinese text is often written right after a link, without a space. */
const LINK = /https:\/\/[^\s<>"')\]\p{Script=Han}\u2018-\u201d\u3000-\u303f\uff00-\uffef]+/iu;
const DIGITS = String.raw`(\d{3,4}(?:[\s-]\d{3,4}){1,3}(?:[\s-]\d{2})?|\d{6,13})(?![\d:：])`;
/** Between the name and its number; a password, a phone number or a date is another number. */
const GAP = String.raw`(?:(?!密码|口令|电话|手机|时间|pass|pwd|tel|phone)[^\d\n]){0,12}`;
const NAMED_CODE = new RegExp(
  String.raw`(?:会议\s*(?:号码?|ID)|(?:腾讯|飞书)会议|Meeting\s*(?:ID|number|code)|Zoom|房间号|入会码)${GAP}${DIGITS}`, "giu");
const GROUPED_CODE =
  /(?<![\d-]|(?:电话|手机|tel|phone)\D{0,4}|\+\d{1,3}[\s-])(\d{3}[\s-]\d{3,4}[\s-]\d{3,4})(?![\d-])/giu;
const DATE = /^20\d{2}[\s-]\d{1,2}[\s-]\d{1,2}(?!\d)/u;
/** A landline, a service line or a mobile number, as its digits alone. */
const PHONE = /^(?:0\d+|[48]00\d{7}|1[3-9]\d{9})$/u;

/** The link and the meeting number in what the user noted as the place of an interview. */
export function meetingAccess(text: string | null | undefined): MeetingAccess {
  if (!text) return {};
  const url = secureUrl(LINK.exec(text)?.[0]);
  // The digits of the link are no number to type.
  const rest = text.replace(new RegExp(LINK, "giu"), " ");
  const code = numbers(rest, NAMED_CODE)[0] ?? numbers(rest, GROUPED_CODE).find((item) => !PHONE.test(item));
  return { ...url ? { url } : {}, ...code ? { code } : {} };
}

function numbers(text: string, pattern: RegExp): string[] {
  return [...text.matchAll(pattern)].map((match) => match[1]!)
    .filter((item) => !DATE.test(item))
    .map((item) => item.replace(/[\s-]/gu, ""))
    .filter((item) => item.length >= 6 && item.length <= 13);
}

function secureUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value.replace(/[.,;:!?#]+$/u, ""));
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : undefined;
  } catch { return undefined; }
}
