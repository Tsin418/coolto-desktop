import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { InterviewInput, InterviewRound } from "../../../tracker/child-types.js";
import { followInterview, type FollowedReminder } from "../../../tracker/interview-reminder-follow.js";
import { readEach } from "../sync/readable-records.js";
import type { EnqueueMutation } from "../sync/local-sync-types.js";
import { localReminder, reminderWritePayload, toReminder } from "./reminder-sync-mapping.js";
import { liveChildren } from "./tracker-application-scope.js";
import type { TrackerStorage } from "./tracker-store-utils.js";

export function followedReminders(
  store: TrackerStorage, current: InterviewRound, input: InterviewInput, now: string,
): FollowedReminder[] {
  const closed = closedBy(store, current.id);
  const own = readEach(liveChildren(store, "reminder", current.applicationId), toReminder);
  return followInterview(current, input, own, Date.parse(now), closed);
}

/** The writes of those reminders, to be saved together with the interview's own. */
export function reminderMutations(
  store: TrackerStorage, current: InterviewRound, input: InterviewInput, now: string,
): EnqueueMutation[] {
  return followedReminders(store, current, input, now).map(({ reminder, input: next }) => ({
    operationId: createUuidV7(), entityType: "reminder", entityId: reminder.id,
    action: "update", expectedVersion: reminder.entityVersion,
    payload: reminderWritePayload(current.applicationId, next, reminder),
    localPayload: localReminder(reminder.id, current.applicationId, next, now, reminder), createdAt: now,
  }));
}

/** Noted on the interview itself, to reopen exactly these when it takes place after all. */
export function closedReminders(
  store: TrackerStorage, current: InterviewRound, input: InterviewInput, now: string,
): { closedReminders?: string[] } {
  if (input.status !== "canceled") return {};
  const known = current.status === "canceled" ? closedBy(store, current.id)
    : followedReminders(store, current, input, now).map(({ reminder }) => reminder.id);
  return known ? { closedReminders: known } : {};
}

function closedBy(store: TrackerStorage, interviewId: string): string[] | undefined {
  const value = store.getEntity("interview_round", interviewId)?.payload.closedReminders;
  return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : undefined;
}
