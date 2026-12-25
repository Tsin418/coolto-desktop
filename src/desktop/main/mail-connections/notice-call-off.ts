/** A notice that calls off an interview and arranges another: which saved one is off, and the update for both. */
import type { CalledOffWords } from "../../../inbox-signals/notice-rebooked.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import { resolveInstant, wallTimeOf } from "../../../tracker/zoned-instant.js";
import type { NoticeCallOff } from "../../shared/types/notices.js";
import { asNewInterview, withFreeNumber, type NoticeUpdate } from "./notice-round.js";
import { savedDay } from "./notice-round-time.js";

const OVER_AFTER = 3 * 3_600_000;
/** The user keeps every saved interview. */
export const KEEP = "none";

export interface CallOff {
  view: NoticeCallOff;
  round: InterviewRound | null;
  /** Several could be meant and the user has not said which. */
  waiting: boolean;
}

export function callOffChoice(
  old: CalledOffWords, rounds: readonly InterviewRound[],
  input: { deviceZone: string; now: number; chosen?: string | undefined },
): CallOff | null {
  const { deviceZone, now, chosen } = input;
  const open = rounds.filter((round) => round.status === "scheduled" && (round.interviewType === "assessment") === old.test &&
    (!round.scheduledAt || Date.parse(round.scheduledAt) + OVER_AFTER > now));
  if (open.length === 0) return null;
  const named = old.days.length > 0 || old.roundNumber !== undefined;
  const matched = !named ? open : open.filter((round) => old.days.length === 0 ? round.roundNumber === old.roundNumber
    : Boolean(round.scheduledAt) && old.days.includes(savedDay(round)) && (old.times.length === 0 ||
      old.times.some((time) => resolveInstant(time, deviceZone) === Date.parse(round.scheduledAt!))));
  const options = matched.length ? matched : open;
  const why = matched.length === 1 ? "only" as const : matched.length ? "unsure" as const : "mismatch" as const;
  const value = chosen === KEEP || options.some((round) => round.id === chosen) ? chosen! : why === "only" ? options[0]!.id : "";
  return {
    round: options.find((round) => round.id === value) ?? null, waiting: value === "",
    view: {
      why, value,
      options: options.map((round) => ({
        id: round.id, round: round.roundNumber, interviewType: round.interviewType,
        at: round.scheduledAt ? wallTimeOf(round.scheduledAt, deviceZone).slice(0, 16) : null,
      })),
    },
  };
}

/** The interview that takes the place of the one that is off is another round; nobody is asked which one moved. */
export function calledOffUpdate(
  update: NoticeUpdate, off: CallOff, rounds: readonly InterviewRound[],
  references: TrackerReferences, deviceZone: string,
): NoticeUpdate {
  const reference = off.round ? { canceledInterviewRef: references.interview(off.round.id) } : {};
  const { interview } = update;
  if (!interview?.startsAt) return { ...update, ...reference };
  const at = resolveInstant(interview.startsAt, interview.timezone ?? deviceZone);
  const there = rounds.some((round) => round.status === "scheduled" && round.id !== off.round?.id &&
    round.scheduledAt && Date.parse(round.scheduledAt) === at);
  // The new one is saved already: what is left is to call off the old one.
  if (there && off.round) {
    return { change: "interview_canceled", evidenceQuotes: update.evidenceQuotes, interview: { interviewRef: references.interview(off.round.id) } };
  }
  const added = withFreeNumber(asNewInterview(update), rounds);
  const told = added.interview!;
  const type = told.interviewType && told.interviewType !== "other" ? told.interviewType : off.round?.interviewType;
  return { ...added, ...reference, interview: { ...told, ...type ? { interviewType: type } : {} } };
}
