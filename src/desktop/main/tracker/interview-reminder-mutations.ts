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
  const own = readEach(liveChildren(store, "reminder", current.applicationId), toReminder);
  return followInterview(current, input, own, Date.parse(now));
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
