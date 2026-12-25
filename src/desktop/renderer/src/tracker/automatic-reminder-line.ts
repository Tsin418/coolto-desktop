import type { InterviewRound, Reminder } from "../../../shared/types.js";
import { automaticAlarmMinutes } from "../../../../tracker/interview-reminders.js";

/** What the app will say by itself before the interviews, in words; undefined when nothing is due. */
export function automaticReminderLine(
  interviews: readonly InterviewRound[], reminders: readonly Reminder[], muted: ReadonlySet<string>, now: number,
): string | undefined {
  const ahead = new Set(interviews.flatMap((interview) => {
    if (interview.status !== "scheduled" || !interview.scheduledAt || muted.has(interview.id)) return [];
    const start = Date.parse(interview.scheduledAt);
    const own = reminders.filter((item) => item.interviewRoundId === interview.id && item.status === "scheduled")
      .map((item) => (start - Date.parse(item.remindAt)) / 60_000);
    return automaticAlarmMinutes(own).filter((minutes) => start - minutes * 60_000 > now);
  }));
  if (ahead.has(1_440)) return ahead.has(60) ? "面试会自动提醒：提前 1 天和 1 小时。" : "面试会自动提醒：提前 1 天。";
  return ahead.has(60) ? "面试会自动提醒：提前 1 小时。" : undefined;
}
