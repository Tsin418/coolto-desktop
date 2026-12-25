import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import type { InterviewRound } from "../../../tracker/child-types.js";
import { resolveInstant } from "../../../tracker/zoned-instant.js";
import { fits, savedDay, timedUpdate } from "./notice-round-time.js";

export type NoticeUpdate = NonNullable<NoticeReading["update"]>;
/** Why the user has to say which interview a notice is about. */
export type RoundDoubt = "same_round" | "unsure" | "old_time";
/** The interview the user picked: a saved one, or one that is not recorded yet. */
export const NEW_ROUND = "new";

export interface RoundPick { why: RoundDoubt; rounds: InterviewRound[]; allowNew: boolean }
export interface RoundPlan {
  /** Present when the user chooses, also after having chosen. */
  pick?: RoundPick;
  /** Null until the user has chosen. */
  update: NoticeUpdate | null;
  /** The new time was worked out from the saved one, which the user should check. */
  computed?: boolean;
  problem?: string;
}

export interface RoundContext {
  about: NoticeReading["about"];
  rounds: readonly InterviewRound[];
  references: TrackerReferences;
  deviceZone: string;
  now: number;
  chosen?: string | undefined;
  /** Of a mail found in a mailbox. */
  receivedAt?: string | undefined;
}

/** A changed interview nobody recorded is an interview at the new time. */
export function asNewInterview(update: NoticeUpdate): NoticeUpdate {
  return update.change === "interview_changed" ? { ...update, change: "interview_invited" } : update;
}

/**
 * The update for the saved rounds of an application. When it could mean another round than one of
 * them, the user chooses: a notice about "二面" must not move "一面".
 */
export function updateForRounds(update: NoticeUpdate, context: RoundContext): RoundPlan {
  const { about, rounds } = context;
  const open = rounds.filter((round) => round.status === "scheduled");
  if (update.change === "interview_changed" || update.change === "interview_canceled") {
    const canceled = update.change === "interview_canceled";
    if (open.length === 0) {
      if (canceled) throw new Error("「投递与面试」里没有这家公司的面试，不需要取消");
      return asNew(update, context);
    }
    const numbered = about.roundNumber ? open.filter((round) => talkNumber(round, rounds) === about.roundNumber) : open;
    const among = numbered.length > 0 ? numbered : open;
    const from = about.move?.from;
    if (!canceled && from && (from.days || from.minutes)) {
      const zone = update.interview?.timezone ?? context.deviceZone;
      let meant = numbered.filter((round) => fits(round, from, zone));
      // Pasted again after it was saved: the round is at the new time already.
      if (meant.length === 0) meant = numbered.filter((round) => atNewTime(round, update, context));
      if (meant.length === 1) return toRound(update, meant[0]!, context);
      return choose(update, context, { why: meant.length ? "unsure" : "old_time", rounds: meant.length ? meant : open, allowNew: true });
    }
    // A new time says nothing about the old one; a canceled interview is named by its day.
    const meant = numbered.filter((round) => !canceled || about.days.length === 0 || !round.scheduledAt ||
      about.days.includes(savedDay(round)));
    if (meant.length === 1) return toRound(update, meant[0]!, context);
    return choose(update, context, { why: "unsure", rounds: meant.length ? meant : among, allowNew: !canceled });
  }
  const { interview } = update;
  if (update.change !== "interview_invited" || !interview?.startsAt) return { update };
  const same = interview.roundNumber ? rounds.find((round) => talkNumber(round, rounds) === interview.roundNumber) : undefined;
  const untimed = same ?? (open.length === 1 && !interview.roundNumber ? open[0] : undefined);
  // The round was saved without its time, which this notice names.
  if (untimed?.status === "scheduled" && !untimed.scheduledAt) {
    const { roundNumber: _number, interviewType, ...told } = interview;
    const known = { ...told, ...interviewType && interviewType !== "other" ? { interviewType } : {} };
    return { update: { ...update, change: "interview_changed", interview: { ...known, interviewRef: context.references.interview(untimed.id) } } };
  }
  const there = (round: InterviewRound): boolean => atNewTime(round, update, context);
  // The same notice again; what is saved tells the user so.
  if (same ? there(same) && same.status === "scheduled" : open.some(there)) return { update };
  if (same) {
    return choose(update, context, { why: "same_round", rounds: same.status === "completed" ? [] : [same], allowNew: true });
  }
  // A second invitation without a round number may be the one still to come, at another time.
  const test = interview.interviewType === "assessment";
  const ahead = interview.roundNumber ? [] : open.filter((round) => (round.interviewType === "assessment") === test &&
    round.scheduledAt && Date.parse(round.scheduledAt) > context.now);
  if (ahead.length > 0) return choose(update, context, { why: "same_round", rounds: ahead, allowNew: true });
  return { update: withFreeNumber(update, rounds) };
}

/** "一面" is the first talk, also when a written test was saved before it. Null for a test. */
export function talkNumber(round: InterviewRound, rounds: readonly InterviewRound[]): number | null {
  if (round.interviewType === "assessment") return null;
  return round.roundNumber - rounds.filter((item) =>
    item.interviewType === "assessment" && item.roundNumber < round.roundNumber).length;
}

function choose(update: NoticeUpdate, context: RoundContext, pick: RoundPick): RoundPlan {
  const round = pick.rounds.find((item) => item.id === context.chosen);
  if (round) return { ...toRound(update, round, context), pick };
  if (context.chosen === NEW_ROUND && pick.allowNew) return { ...asNew(update, context), pick };
  return { update: null, pick };
}

/** The notice moves or cancels this round; what it is called and how it is held stay as they are. */
function toRound(update: NoticeUpdate, round: InterviewRound, context: RoundContext): RoundPlan {
  const { roundNumber: _number, interviewType: _type, ...interview } = update.interview ?? {};
  const interviewRef = context.references.interview(round.id);
  if (update.change === "interview_canceled") return { update: { ...update, interview: { ...interview, interviewRef } } };
  const timed = timedUpdate(interview, round, context);
  if (typeof timed === "string") return { update: null, problem: timed };
  return {
    update: { ...update, change: "interview_changed", interview: { ...timed.interview, interviewRef } },
    computed: timed.computed,
  };
}

function asNew(update: NoticeUpdate, context: RoundContext): RoundPlan {
  if (update.interview && !update.interview.startsAt) {
    return { update: null, problem: "通知里没有写全新的日期和时间，记录里也没有可以推算的那场面试。请把新时间补进上面的原文，或交给助手识别" };
  }
  return { update: withFreeNumber(asNewInterview(update), context.rounds) };
}

function atNewTime(round: InterviewRound, update: NoticeUpdate, context: RoundContext): boolean {
  const { startsAt, timezone } = update.interview ?? {};
  return Boolean(startsAt && round.scheduledAt) &&
    resolveInstant(round.scheduledAt!, round.timezone) === resolveInstant(startsAt!, timezone ?? context.deviceZone);
}

/** The number of the notice when it is free; otherwise the interview gets the next one. */
function withFreeNumber(update: NoticeUpdate, rounds: readonly InterviewRound[]): NoticeUpdate {
  const { roundNumber, ...interview } = update.interview ?? {};
  return rounds.some((round) => round.roundNumber === roundNumber) ? { ...update, interview } : update;
}
