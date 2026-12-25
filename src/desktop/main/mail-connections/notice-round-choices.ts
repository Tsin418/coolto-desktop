import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import { resolveInstant, wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { NoticeRoundOption, NoticeRoundPick } from "../../shared/types/notices.js";
import { timedUpdate } from "./notice-round-time.js";
import { NEW_ROUND, type RoundPick } from "./notice-round.js";

/** What the dialog shows of each interview: how it was saved, and what choosing it makes of it. */
export function roundChoices(
  pick: RoundPick, reading: NoticeReading, deviceZone: string, companyName: string,
  receivedAt?: string,
): NoticeRoundPick {
  const update = reading.update!;
  const canceled = update.change === "interview_canceled";
  const interview = update.interview ?? {};
  const local = (instant: number): string | null =>
    Number.isFinite(instant) ? wallTimeOf(new Date(instant).toISOString(), deviceZone).slice(0, 16) : null;
  const written = (startsAt: string | undefined): string | null =>
    startsAt ? local(resolveInstant(startsAt, interview.timezone ?? deviceZone)) : null;
  const option = (round: InterviewRound): NoticeRoundOption => {
    // Without a mailbox date: what cannot be worked out is told when it is picked.
    const timed = canceled ? "" : timedUpdate(interview, round, { about: reading.about, deviceZone });
    return {
      value: round.id, round: round.roundNumber, interviewType: round.interviewType, companyName,
      from: round.scheduledAt ? local(resolveInstant(round.scheduledAt, round.timezone)) : null,
      to: typeof timed === "string" ? null : written(timed.interview.startsAt),
    };
  };
  // "Put off by an hour" tells no time for an interview that is not recorded.
  const to = written(interview.startsAt);
  const added: NoticeRoundOption[] = pick.allowNew && to ? [{ value: NEW_ROUND, round: null, interviewType: null, companyName, from: null, to }] : [];
  const older = receivedAt !== undefined && pick.rounds.some((round) => Date.parse(round.updatedAt) > Date.parse(receivedAt));
  return { why: pick.why, canceled, ...older ? { older } : {}, options: [...pick.rounds.map(option), ...added] };
}
