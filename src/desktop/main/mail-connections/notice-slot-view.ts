/** What the dialog offers of a message that leaves the time open, and the update for the one picked. */
import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import type { OfferedTime, SlotOffer } from "../../../inbox-signals/notice-slots.js";
import { calledOff } from "../../../tracker/called-off.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import { interviewClashes } from "../../../tracker/interview-clash.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { NoticeChooseView, NoticeManualKind, NoticeSlotOption } from "../../shared/types/notices.js";

export const PICKED = "这是你选的时间，对方确认前可能会变";
const MINUTE = 60_000;
const USUAL_MINUTES = 60;
/** Enough to choose from, out of a long span. */
const HOURS_OFFERED = 3;
export const MOST_OPTIONS = 6;

export function slotKinds(offer: SlotOffer, reading: NoticeReading): NoticeManualKind[] {
  const time = reading.about.test || reading.partial?.subject === "test" ? "test" : "interview";
  if (offer.kind === "link") return ["booking", time];
  return offer.link ? [time, "booking"] : [time];
}

export async function chooseView(offer: SlotOffer, input: {
  interviews: { list(): Promise<InterviewRound[]> }; applications: readonly ApplicationRecord[];
  deviceZone: string; now: number;
  /** The application the message belongs to; its own interview may be the one that is moved. */
  applicationId?: string | undefined;
}): Promise<NoticeChooseView> {
  const { applications, applicationId, deviceZone, now } = input;
  const byId = new Map(applications.map((item) => [item.id, item]));
  const interviews = (await input.interviews.list())
    .filter((item) => byId.has(item.applicationId) && !calledOff(item, byId.get(item.applicationId)!.status, now));
  const wall = (instant: number): string => wallTimeOf(new Date(instant).toISOString(), deviceZone);
  const option = ({ instant, minutes, theirs, offset }: OfferedTime): NoticeSlotOption => {
    const found = clashes(instant, minutes);
    const clash = found.find((item) => item.overlaps) ?? found[0];
    const other = clash && byId.get(clash.interview.applicationId)!;
    return {
      at: wall(instant), ...minutes ? { minutes } : {}, ...theirs ? { theirs } : {}, ...offset ? { offset } : {},
      ...other ? { clash: { company: other.companyName, at: wall(Date.parse(clash.interview.scheduledAt!)), overlaps: clash.overlaps } } : {},
    };
  };
  const clashes = (instant: number, minutes = USUAL_MINUTES) => interviewClashes(
    { scheduledAt: new Date(instant).toISOString(), timezone: deviceZone, durationMinutes: minutes, ...applicationId ? { applicationId } : {} }, interviews);
  // A span offered beside single times counts too.
  const hours = hoursIn(offer.windows, (start, minutes) => !clashes(start, minutes).length, now);
  return {
    kind: offer.kind, options: [...offer.times, ...hours].sort((left, right) => left.instant - right.instant).slice(0, MOST_OPTIONS).map(option),
    spans: offer.windows.map((item) => ({ from: wall(item.instant), to: wall(item.until!) })),
    off: offer.off.map(wall), ...offer.link ? { link: offer.link } : {}, ...offer.due ? { due: offer.due.dueAt } : {},
    unreadable: offer.unreadable,
  };
}

/** Whole hours of the spans that run into nothing, spread over them; the user picks, never the app. */
export function hoursIn(
  windows: readonly OfferedTime[], free: (start: number, minutes: number | undefined) => boolean, now: number,
): OfferedTime[] {
  const found = windows.flatMap(({ instant, until, minutes, theirs }) => {
    const last = until! - (minutes ?? USUAL_MINUTES) * MINUTE;
    const every = (step: number): number[] => {
      const starts: number[] = [];
      for (let start = Math.ceil(instant / step) * step; start <= last; start += step) if (start > now) starts.push(start);
      return starts;
    };
    // "14:30-15:30" has no whole hour with an hour after it.
    const starts = [every(60 * MINUTE), every(30 * MINUTE), instant > now ? [instant] : []].find((item) => item.length) ?? [];
    return starts.filter((start) => free(start, minutes))
      .map((start) => ({ instant: start, ...minutes ? { minutes } : {}, ...theirs ? { theirs } : {} }));
  });
  if (found.length <= HOURS_OFFERED) return found;
  return Array.from({ length: HOURS_OFFERED }, (_, index) =>
    found[Math.round(index * (found.length - 1) / (HOURS_OFFERED - 1))]!);
}

/** The length of the picked time goes with it, as far as the notice tells one. */
export function pickedUpdate(
  update: NonNullable<NoticeReading["update"]>, view: NoticeChooseView | undefined, at: string,
): NonNullable<NoticeReading["update"]> {
  const minutes = view?.options.find((item) => item.at === at)?.minutes;
  return minutes && update.interview && !update.interview.durationMinutes
    ? { ...update, interview: { ...update.interview, durationMinutes: minutes } } : update;
}
