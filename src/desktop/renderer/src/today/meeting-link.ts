/** The https address in the place of an interview; only such an address is ever opened. */
export function meetingLink(place: string | null | undefined): string | undefined {
  const found = /https:\/\/[^\s<>"'，。；、（）【】「」]+/iu.exec(place ?? "")?.[0].replace(/[.,;:!?)\]]+$/u, "");
  try { return found && new URL(found).hostname.includes(".") ? found : undefined; } catch { return undefined; }
}

/** The number of a meeting that came without a link, such as "腾讯会议 123-456-789". */
export function meetingNumber(place: string | null | undefined): string | undefined {
  if (!place || meetingLink(place) || !/会议|meeting|zoom|teams|webex/iu.test(place)) return undefined;
  return /(?<![\d-])\d{3}[ -]?\d{3,4}[ -]?\d{3,4}(?![\d-])/u.exec(place)?.[0];
}
