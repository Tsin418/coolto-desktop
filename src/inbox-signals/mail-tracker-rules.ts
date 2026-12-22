import { allowedApplicationTransitions, isTerminalApplicationStatus } from "../tracker/application-status.js";
import type { InterviewInput, InterviewRound } from "../tracker/child-types.js";
import type { ApplicationStatus } from "../tracker/types.js";
import { resolveInstant } from "../tracker/zoned-instant.js";

/**
 * The steps from one status to another, as the Tracker allows them. An invitation often is the
 * first mail after 已投递, and the Tracker has no direct step from there to 面试中.
 */
export function mailStatusPath(from: ApplicationStatus, to: ApplicationStatus): ApplicationStatus[] {
  if (isTerminalApplicationStatus(from)) {
    throw new Error("这条投递已结束，不能由邮件重新打开。如果状态有误，请先在投递追踪里更正");
  }
  const queue: ApplicationStatus[][] = [[]];
  const seen = new Set<ApplicationStatus>([from]);
  for (let path = queue.shift(); path; path = queue.shift()) {
    for (const next of allowedApplicationTransitions(path.at(-1) ?? from)) {
      if (next === to) return [...path, next];
      if (!seen.has(next)) { seen.add(next); queue.push([...path, next]); }
    }
  }
  throw new Error(`投递状态不能从 ${from} 变为 ${to}`);
}

/** Tells the same invitation, or a round that cannot be saved, before the user is asked. */
export function assertNewInterview(rounds: readonly InterviewRound[], value: InterviewInput): void {
  const instant = value.scheduledAt ? resolveInstant(value.scheduledAt, value.timezone) : Number.NaN;
  const same = rounds.find((round) => round.status !== "canceled" && round.scheduledAt &&
    resolveInstant(round.scheduledAt, round.timezone) === instant);
  if (same) {
    throw new Error(`投递追踪里已有同一时间的面试（第 ${same.roundNumber} 轮），不需要再次创建`);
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
