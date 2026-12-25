/** What the dialog offers of a message that leaves the time open, and the update for the one picked. */
import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import type { OfferedTime, SlotOffer } from "../../../inbox-signals/notice-slots.js";
import { noticeDuration } from "../../../inbox-signals/notice-duration.js";
import { calledOff } from "../../../tracker/called-off.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import { interviewClashes } from "../../../tracker/interview-clash.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { NoticeChooseView, NoticeManualKind, NoticeSlotOption } from "../../shared/types/notices.js";

export const PICKED = "这是你选的时间，对方确认前可能会变";
const HOUR = 3_600_000;
const USUAL_MINUTES = 60;
/** Enough to choose from, out of a long span. */
const HOURS_OFFERED = 3;
const OPTIONS = 6;

export function slotKinds(offer: SlotOffer, reading: NoticeReading): NoticeManualKind[] {
  const time = reading.about.test || reading.partial?.subject === "test" ? "test" : "interview";
  if (offer.kind === "link") return ["booking", time];
  return offer.link ? [time, "booking"] : [time];
}

export async function chooseView(offer: SlotOffer, input: {
  interviews: { list(): Promise<InterviewRound[]> }; applications: readonly ApplicationRecord[];
  deviceZone: string; now: number;
}): Promise<NoticeChooseView> {
  const { applications, deviceZone, now } = input;
  const byId = new Map(applications.map((item) => [item.id, item]));
  const interviews = (await input.interviews.list())
    .filter((item) => byId.has(item.applicationId) && !calledOff(item, byId.get(item.applicationId)!.status, now));
  const wall = (instant: number): string => wallTimeOf(new Date(instant).toISOString(), deviceZone);
  const option = ({ instant, minutes, theirs }: OfferedTime): NoticeSlotOption => {
    const length = minutes ?? USUAL_MINUTES;
    const found = clashes(instant, length);
    const clash = found.find((item) => item.overlaps) ?? found[0];
    const other = clash && byId.get(clash.interview.applicationId)!;
    return {
      at: wall(instant), minutes: length, ...theirs ? { theirs } : {},
      ...other ? { clash: { company: other.companyName, at: wall(Date.parse(clash.interview.scheduledAt!)), overlaps: clash.overlaps } } : {},
    };
  };
  const clashes = (instant: number, minutes: number) => interviewClashes(
    { scheduledAt: new Date(instant).toISOString(), timezone: deviceZone, durationMinutes: minutes }, interviews);
  // A span offered beside single times counts too.
  const hours = hoursIn(offer.windows, (start) => !clashes(start, USUAL_MINUTES).length, now);
  return {
    kind: offer.kind, options: [...offer.times, ...hours].sort((left, right) => left.instant - right.instant).slice(0, OPTIONS).map(option),
    spans: offer.windows.map((item) => ({ from: wall(item.instant), to: wall(item.until!) })),
    ...offer.link ? { link: offer.link } : {}, ...offer.due ? { due: offer.due.dueAt } : {},
    unreadable: offer.unreadable,
  };
}

/** Whole hours of the spans that run into nothing, spread over them; the user picks, never the app. */
export function hoursIn(windows: readonly OfferedTime[], free: (start: number) => boolean, now: number): OfferedTime[] {
  const found = windows.flatMap(({ instant, until, theirs }) => {
    const starts: OfferedTime[] = [];
    for (let start = Math.ceil(instant / HOUR) * HOUR; start + USUAL_MINUTES * 60_000 <= until!; start += HOUR) {
      if (start > now && free(start)) starts.push({ instant: start, ...theirs ? { theirs } : {} });
    }
    return starts;
  });
  if (found.length <= HOURS_OFFERED) return found;
  return Array.from({ length: HOURS_OFFERED }, (_, index) =>
    found[Math.round(index * (found.length - 1) / (HOURS_OFFERED - 1))]!);
}

/** The length of the picked time goes with it; "一小时" in the notice counts before the usual hour. */
export function pickedUpdate(
  update: NonNullable<NoticeReading["update"]>, view: NoticeChooseView | undefined, at: string,
): NonNullable<NoticeReading["update"]> {
  const option = view?.options.find((item) => item.at === at);
  const told = update.interview?.durationMinutes ?? noticeDuration(update.evidenceQuotes.join("\n"));
  if (!option || !update.interview || told) return update;
  return { ...update, interview: { ...update.interview, durationMinutes: option.minutes } };
}
