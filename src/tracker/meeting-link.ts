export interface MeetingAccess {
  /** Opens in the system browser, which hands it to the meeting app. */
  url?: string;
  /** Typed into the meeting app when the link is missing or does not work. */
  code?: string;
}

const LINK = /https:\/\/[^\s<>"'，。；、）)】\]]+/iu;
const NAMED_CODE = /(?:会议\s*(?:号码?|ID)|(?:腾讯|飞书)会议|Meeting\s*(?:ID|number|code)|Zoom|房间号|入会码)[^\d\n]{0,12}(\d[\d\s-]{5,18}\d)/iu;
const GROUPED_CODE = /(?<![\d-])(\d{3}[\s-]\d{3,4}[\s-]\d{3,4})(?![\d-])/u;

/** The link and the meeting number in what the user noted as the place of an interview. */
export function meetingAccess(text: string | null | undefined): MeetingAccess {
  if (!text) return {};
  const url = secureUrl(LINK.exec(text)?.[0]);
  // The digits of the link are no number to type.
  const rest = text.replace(new RegExp(LINK, "giu"), " ");
  const code = (NAMED_CODE.exec(rest)?.[1] ?? GROUPED_CODE.exec(rest)?.[1])?.replace(/[\s-]/gu, "");
  return { ...url ? { url } : {}, ...code && code.length >= 6 && code.length <= 13 ? { code } : {} };
}

function secureUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : undefined;
  } catch { return undefined; }
}
