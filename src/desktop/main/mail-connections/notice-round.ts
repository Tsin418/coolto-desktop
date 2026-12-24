import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import { isIanaTimeZone, resolveInstant, wallTimeOf } from "../../../tracker/zoned-instant.js";

export type NoticeUpdate = NonNullable<NoticeReading["update"]>;

/** A changed interview nobody recorded is an interview at the new time. */
export function asNewInterview(update: NoticeUpdate): NoticeUpdate {
  return update.change === "interview_changed" ? { ...update, change: "interview_invited" } : update;
}

/**
 * The update for the saved rounds of an application. Null when it could mean another round than the
 * saved ones: a notice about "二面" must not move "一面".
 */
export function updateForRounds(
  update: NoticeUpdate, about: NoticeReading["about"], rounds: readonly InterviewRound[], references: TrackerReferences,
  deviceZone: string,
): NoticeUpdate | null {
  const open = rounds.filter((round) => round.status === "scheduled");
  if (update.change === "interview_changed" || update.change === "interview_canceled") {
    const canceled = update.change === "interview_canceled";
    if (open.length === 0) {
      if (canceled) throw new Error("「投递与面试」里没有这家公司的面试，不需要取消");
      return withFreeNumber(asNewInterview(update), rounds);
    }
    const meant = open.filter((round) =>
      (!about.roundNumber || talkNumber(round, rounds) === about.roundNumber) &&
      // A new time says nothing about the old one; a canceled interview is named by its day.
      (!canceled || about.days.length === 0 || !round.scheduledAt || about.days.includes(dayOf(round))));
    if (meant.length !== 1) return null;
    // What the saved round is called and how it is held stay as they are.
    const { roundNumber: _number, interviewType: _type, ...interview } = update.interview ?? {};
    return { ...update, interview: { ...interview, interviewRef: references.interview(meant[0]!.id) } };
  }
  const { interview } = update;
  if (update.change !== "interview_invited" || !interview?.startsAt) return update;
  const same = interview.roundNumber ? rounds.find((round) => talkNumber(round, rounds) === interview.roundNumber) : undefined;
  const untimed = same ?? (open.length === 1 && !interview.roundNumber ? open[0] : undefined);
  // The round was saved without its time, which this notice names.
  if (untimed?.status === "scheduled" && !untimed.scheduledAt) {
    const { roundNumber: _number, interviewType, ...told } = interview;
    const known = { ...told, ...interviewType && interviewType !== "other" ? { interviewType } : {} };
    return { ...update, change: "interview_changed", interview: { ...known, interviewRef: references.interview(untimed.id) } };
  }
  const instant = resolveInstant(interview.startsAt, interview.timezone ?? deviceZone);
  if (same) return same.scheduledAt && resolveInstant(same.scheduledAt, same.timezone) === instant ? update : null;
  return withFreeNumber(update, rounds);
}

/** "一面" is the first talk, also when a written test was saved before it. */
function talkNumber(round: InterviewRound, rounds: readonly InterviewRound[]): number | null {
  if (round.interviewType === "assessment") return null;
  return round.roundNumber - rounds.filter((item) =>
    item.interviewType === "assessment" && item.roundNumber < round.roundNumber).length;
}

/** The number of the notice when it is free; otherwise the interview gets the next one. */
function withFreeNumber(update: NoticeUpdate, rounds: readonly InterviewRound[]): NoticeUpdate {
  const { roundNumber, ...interview } = update.interview ?? {};
  return rounds.some((round) => round.roundNumber === roundNumber) ? { ...update, interview } : update;
}

function dayOf(round: InterviewRound): string {
  return isIanaTimeZone(round.timezone) ? wallTimeOf(round.scheduledAt!, round.timezone).slice(0, 10) : "";
}
