/** Whether to say, once, that reminders need Coolto running, and about which interview. */
import type { InterviewRound } from "../../../../tracker/child-types.js";

const SEEN = "coolto.reminder-while-open-hint";
type Seen = Pick<Storage, "getItem" | "setItem">;

export function interviewToHintAt(
  interviews: readonly InterviewRound[], now: number, storage: Seen = localStorage,
): InterviewRound | undefined {
  if (storage.getItem(SEEN)) return undefined;
  return interviews
    .filter((item) => item.status === "scheduled" && Date.parse(item.scheduledAt ?? "") > now)
    .sort((left, right) => Date.parse(left.scheduledAt!) - Date.parse(right.scheduledAt!))[0];
}

export function dismissReminderHint(storage: Seen = localStorage): void { storage.setItem(SEEN, "1"); }
