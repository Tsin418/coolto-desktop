import { canTransitionApplication, isTerminalApplicationStatus } from "../tracker/application-status.js";
import type { InterviewInput, InterviewRound } from "../tracker/child-types.js";
import type { ApplicationStatus } from "../tracker/types.js";
import { resolveInstant } from "../tracker/zoned-instant.js";

/** An offer leads nowhere either, but whoever holds one must not be told it is over. */
export const OFFER_KEEPS_ITS_STATUS = "这条投递已经拿到 Offer，通知里的进展不会改动它的状态。如果状态有误，请先在「投递与面试」里更正";

/** The step a mail asks for. The Tracker allows skipped stages, but never a step back. */
export function mailStatusPath(from: ApplicationStatus, to: ApplicationStatus): ApplicationStatus[] {
  if (from === "offer") throw new Error(OFFER_KEEPS_ITS_STATUS);
  if (isTerminalApplicationStatus(from)) {
    throw new Error("这条投递已结束，不能由邮件重新打开。如果状态有误，请先在「投递与面试」里更正");
  }
  if (!canTransitionApplication(from, to)) throw new Error(`投递状态不能从 ${from} 变为 ${to}`);
  return [to];
}

/** Tells the same invitation, or a round that cannot be saved, before the user is asked. */
export function assertNewInterview(rounds: readonly InterviewRound[], value: InterviewInput): void {
  const instant = value.scheduledAt ? resolveInstant(value.scheduledAt, value.timezone) : Number.NaN;
  const same = rounds.find((round) => round.status !== "canceled" && round.scheduledAt &&
    resolveInstant(round.scheduledAt, round.timezone) === instant);
  if (same) {
    throw new Error(`「投递与面试」里已有同一时间的面试（第 ${same.roundNumber} 轮），不需要再次创建`);
  }
  if (rounds.some((round) => round.roundNumber === value.roundNumber)) {
    throw new Error(`第 ${value.roundNumber} 轮面试已存在，新的面试请用第 ${nextInterviewRound(rounds)} 轮；改期请更新原来的面试`);
  }
}

export function nextInterviewRound(rounds: readonly Pick<InterviewRound, "roundNumber">[]): number {
  return Math.max(0, ...rounds.map((round) => round.roundNumber)) + 1;
}

/** What the status history shows: which mail it was. Data only, so it reads the same in any language. */
export function mailHistoryReason(mail: { sender: string; subject: string }): string {
  return `${mail.sender}: ${mail.subject}`.slice(0, 500);
}
