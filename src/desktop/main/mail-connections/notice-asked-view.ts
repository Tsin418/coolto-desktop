/** What the dialog offers when the other side asks to move an interview, and the update once the user agrees. */
import type { AskedMove } from "../../../inbox-signals/notice-asked-move.js";
import { wall } from "../../../inbox-signals/notice-move.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { resolveInstant, wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { NoticeChooseView } from "../../shared/types/notices.js";
import type { NoticeUpdate } from "./notice-round.js";
import { fits } from "./notice-round-time.js";
import { chooseView, MOST_OPTIONS } from "./notice-slot-view.js";

export async function askedView(asked: AskedMove, input: {
  interviews: { list(applicationId?: string): Promise<InterviewRound[]> }; applications: readonly ApplicationRecord[];
  deviceZone: string; now: number; applicationId?: string | undefined; test: boolean;
}): Promise<NoticeChooseView> {
  const { deviceZone, now, applicationId } = input;
  const open = applicationId ? (await input.interviews.list(applicationId)).filter((item) => item.status === "scheduled" &&
    (item.interviewType === "assessment") === input.test && item.scheduledAt && Date.parse(item.scheduledAt) > now) : [];
  const { from } = asked;
  const fitting = from.days || from.minutes ? open.filter((item) => fits(item, from, deviceZone)) : open;
  const round = fitting.length === 1 ? fitting[0] : undefined;
  const current = round ? wallTimeOf(round.scheduledAt!, deviceZone).slice(0, 16)
    : from.days?.length === 1 && from.minutes?.length === 1 ? wall(from.days[0]!, from.minutes[0]!) : undefined;
  const times: { instant: number; minutes?: number }[] = [];
  const days: string[] = [];
  let unreadable = false;
  for (const { day: told, minutes } of asked.proposed) {
    // "改到下午4点" keeps the day of the interview.
    const day = told ?? current?.slice(0, 10);
    if (!day) { unreadable = true; continue; }
    if (minutes === null) { days.push(day); continue; }
    const instant = resolveInstant(wall(day, minutes), deviceZone);
    if (instant > now) times.push({ instant, ...round?.durationMinutes ? { minutes: round.durationMinutes } : {} });
  }
  const view = await chooseView({ kind: "times", times: times.slice(0, MOST_OPTIONS), windows: [], off: [], unreadable }, input);
  return { ...view, kind: "move", ...current ? { current } : {}, ...days.length ? { days: [...new Set(days)] } : {} };
}

/** Agreed: the saved interview moves, and keeps its round and its notes. */
export function askedUpdate(asked: AskedMove, at: string): NoticeUpdate {
  return { change: "interview_changed", evidenceQuotes: [asked.quote], interview: { startsAt: at } };
}
