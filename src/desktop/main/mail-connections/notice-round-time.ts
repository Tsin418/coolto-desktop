import { wall, type NoticeOldTime } from "../../../inbox-signals/notice-move.js";
import type { MailInterviewInput } from "../../../inbox-signals/mail-update-types.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import { isIanaTimeZone, resolveInstant, wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { RoundContext } from "./notice-round.js";

const NO_TIME = "通知只说了提前或推迟多久，记录里这场面试没有时间，算不出新时间。请把新时间补进上面的原文，或交给助手识别";
const DIFFERS = "按记录的时间推算出来的结果和通知写的对不上。请对照原文改一下上面的内容，或交给助手识别";
const CHANGED_SINCE = "这场面试在收到这封邮件之后改过，不能再按“提前或推迟多久”推算。请在「投递与面试」里核对时间";

export function savedDay(round: InterviewRound): string {
  return isIanaTimeZone(round.timezone) ? wallTimeOf(round.scheduledAt!, round.timezone).slice(0, 10) : "";
}

/** Whether a round is at the old time a notice names, in the zone of the notice. */
export function fits(round: InterviewRound, from: NoticeOldTime, zone: string): boolean {
  if (!round.scheduledAt) return false;
  const saved = wallTimeOf(round.scheduledAt, zone);
  const [hours, minutes] = saved.slice(11, 16).split(":").map(Number);
  return (!from.days || from.days.includes(saved.slice(0, 10))) && (!from.minutes || from.minutes.includes(hours! * 60 + minutes!));
}

/**
 * The new time for a saved round. A notice can leave out the day, or name only by how much it moves;
 * the saved round then tells the rest. A string says why it cannot.
 */
export function timedUpdate(
  interview: MailInterviewInput, round: InterviewRound, context: Pick<RoundContext, "about" | "deviceZone" | "receivedAt">,
): { interview: MailInterviewInput; computed: boolean } | string {
  const { move } = context.about;
  if (!move || interview.startsAt) return { interview, computed: false };
  if (!round.scheduledAt) return NO_TIME;
  const zone = interview.timezone ?? context.deviceZone;
  const [day, clock] = wallTimeOf(round.scheduledAt, zone).split("T") as [string, string];
  const [hours, minutes] = clock.split(":").map(Number);
  const saved = hours! * 60 + minutes!;
  if (move.shift === undefined) return { interview: { ...interview, startsAt: wall(day, move.clock!) }, computed: true };
  // A mail read again must not move the interview a second time.
  if (context.receivedAt && Date.parse(round.updatedAt) > Date.parse(context.receivedAt)) return CHANGED_SINCE;
  const instant = resolveInstant(round.scheduledAt, round.timezone) + move.shift * 60_000;
  const startsAt = wallTimeOf(new Date(instant).toISOString(), zone).slice(0, 16);
  const expected = move.clock === undefined ? startsAt : wall(startsAt.slice(0, 10), move.clock);
  if (expected !== startsAt || move.from.minutes && !move.from.minutes.includes(saved)) return DIFFERS;
  return { interview: { ...interview, startsAt }, computed: true };
}
