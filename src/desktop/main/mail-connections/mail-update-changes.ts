import type { InterviewSource, MailInterview } from "../../../inbox-signals/mail-update-interview.js";
import { interviewFromMail } from "../../../inbox-signals/mail-update-interview.js";
import { assertNewInterview, mailStatusPath, OFFER_KEEPS_ITS_STATUS } from "../../../inbox-signals/mail-tracker-rules.js";
import type { MailChange, MailUpdateInput } from "../../../inbox-signals/mail-update-types.js";
import type { TrackerReferences } from "../../../inbox-signals/tracker-references.js";
import { isTerminalApplicationStatus } from "../../../tracker/application-status.js";
import type { InterviewInput, InterviewRound, InterviewStatus } from "../../../tracker/child-types.js";
import type { ApplicationStatus } from "../../../tracker/types.js";
import { validateInterview } from "../tracker/interview-sync-mapping.js";
import { resolveInstant } from "../tracker/zoned-instant.js";

const TARGET_STATUS: Partial<Record<MailChange, ApplicationStatus>> = {
  screening: "screening", interview_invited: "interviewing", interview_completed: "interviewing",
  offer: "offer", rejected: "rejected", no_response: "no_response",
};
const INTERVIEW_STATUS: Partial<Record<MailChange, InterviewStatus>> = {
  interview_invited: "scheduled", interview_changed: "scheduled",
  interview_canceled: "canceled", interview_completed: "completed",
};

/** The steps the application takes; none when it is there already. */
export function statusSteps(change: MailChange, from: ApplicationStatus, test = false): ApplicationStatus[] {
  // A written test is part of the screening: many employers send it to everybody who applies.
  const target = test && TARGET_STATUS[change] === "interviewing" ? "screening" : TARGET_STATUS[change];
  if (!target || from === target || target === "screening" && test && (from === "interviewing" || from === "offer")) return [];
  if (!isTerminalApplicationStatus(from)) return mailStatusPath(from, target);
  // An interview that took place says nothing new about an application that has its answer.
  if (change === "interview_completed") return [];
  if (from === "offer") throw new Error(OFFER_KEEPS_ITS_STATUS);
  throw new Error("这条投递已结束，不能直接重新打开。如果状态有误，请先在「投递与面试」里更正");
}

/** Whether an update is about a written test: by what it says, or by the saved round it names. */
export function aboutTest(value: MailUpdateInput, rounds: readonly InterviewRound[], references: TrackerReferences): boolean {
  const reference = value.interview?.interviewRef ?? value.finishedInterviewRef;
  const type = value.interview?.interviewType ??
    (reference ? rounds.find((round) => round.id === references.interviewId(reference))?.interviewType : undefined);
  return type === "assessment";
}

export interface InterviewChange extends MailInterview { current: InterviewRound | null; next: InterviewInput }

/** The interview an update adds or changes; null when it is about none, or names no time for a new one. */
export function interviewChange(
  value: MailUpdateInput, rounds: readonly InterviewRound[], references: TrackerReferences,
  source: Pick<InterviewSource, "texts" | "deviceZone" | "now" | "disputed" | "typed" | "sentOn">,
): InterviewChange | null {
  const status = INTERVIEW_STATUS[value.change];
  if (!status || value.change === "interview_invited" && !value.interview?.startsAt) return null;
  const current = value.change === "interview_invited" ? null : savedRound(value, rounds, references);
  const interview = interviewFromMail({ value: value.interview ?? {}, current, status, rounds, ...source });
  const next = validateInterview(interview.next, current?.timezone);
  if (!current) assertNewInterview(rounds, next);
  // The same notice again, for a round that already is as it says.
  else if (samePlan(current, next)) return null;
  return { ...interview, current, next };
}

/** The round that is over, when the news is about what comes after it. */
export function finishedRound(
  value: MailUpdateInput, rounds: readonly InterviewRound[], references: TrackerReferences,
): InterviewRound | null {
  if (!value.finishedInterviewRef || value.change === "interview_completed") return null;
  const round = roundOf(value.finishedInterviewRef, rounds, references);
  return round.status === "completed" ? null : round;
}

/** The round that is off, beside what the same news arranges. */
export function calledOffRound(
  value: MailUpdateInput, rounds: readonly InterviewRound[], references: TrackerReferences,
): InterviewRound | null {
  return value.canceledInterviewRef ? roundOf(value.canceledInterviewRef, rounds, references) : null;
}

function savedRound(
  value: MailUpdateInput, rounds: readonly InterviewRound[], references: TrackerReferences,
): InterviewRound | null {
  const reference = value.interview?.interviewRef ?? (value.change === "interview_completed" ? value.finishedInterviewRef : undefined);
  if (value.change === "interview_completed") {
    if (reference) return roundOf(reference, rounds, references);
    if (rounds.some((round) => round.status === "scheduled")) {
      throw new Error("请用 interviewRef 指明已经面完的是哪一场");
    }
    return null;
  }
  if (rounds.length === 0) {
    throw new Error(value.change === "interview_canceled" ? "「投递与面试」里没有这家公司的面试，不需要取消"
      : "「投递与面试」里还没有这场面试；请用 interview_invited 按新的时间添加");
  }
  return roundOf(reference ?? "", rounds, references);
}

function roundOf(reference: string, rounds: readonly InterviewRound[], references: TrackerReferences): InterviewRound {
  const id = references.interviewId(reference);
  const round = rounds.find((item) => item.id === id);
  if (!round) throw new Error("这场面试不属于所选的投递，请重新查找");
  return round;
}

function samePlan(round: InterviewRound, next: InterviewInput): boolean {
  const at = next.scheduledAt ? resolveInstant(next.scheduledAt, next.timezone) : null;
  return next.status === round.status && next.roundNumber === round.roundNumber &&
    next.interviewType === round.interviewType &&
    at === (round.scheduledAt ? Date.parse(round.scheduledAt) : null) &&
    (next.durationMinutes ?? null) === (round.durationMinutes ?? null) &&
    (next.locationOrLink?.trim() || null) === (round.locationOrLink ?? null) &&
    (next.interviewer?.trim() || null) === (round.interviewer ?? null);
}
