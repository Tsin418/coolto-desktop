import { plainTimeText } from "./mail-times.js";
import { addDays, readDateWords } from "./mail-date-words.js";
import { fromNoticeDialog } from "./mail-in-message.js";
import { hasMailHeader } from "./mail-segments.js";
import type { NoticeSource } from "./mail-update-types.js";

/** What a message from an employer or a job site has, and a user telling about it has not. */
const SENT_BY_OTHERS =
  /【[^】]{1,30}】|退订|拒收请回复|您|尊敬的|同学[,，:：]|https?:\/\/|\bdear\b|\bregards\b|\bunsubscribe\b/iu;

/** Whether a text is a mail, some other message the user was sent, or the user's own words. */
export function noticeSource(text: string): NoticeSource {
  if (hasMailHeader(text)) return "mail";
  return fromNoticeDialog(text) || SENT_BY_OTHERS.test(text) ? "message" : "user";
}

/** Whether the day in these words depends on when they were sent: "明天", "周四", not "12月29日". */
export function countsFromToday(words: string, today: string): boolean {
  const read = (sent: string): string => JSON.stringify(readDateWords(plainTimeText(words), sent).map(({ days }) => days));
  return read(today) !== read(addDays(today, -8));
}
