import type { ApplicationStatusEvent } from "./child-types.js";
import type { ApplicationRecord, ApplicationStatus } from "./types.js";

/** How far along the flow a status is; only an answer after 无回应 goes back (application-status.ts). */
const STAGE: Readonly<Record<ApplicationStatus, number>> = {
  applied: 0, screening: 1, interviewing: 2, offer: 3, rejected: 3, no_response: 3,
};

/**
 * Orders status events as they were recorded, so the last one is the current status.
 * `occurredAt` cannot do that: the Inbox dates a transition by the mail, which may be
 * older than a step already on record. Steps recorded within one millisecond follow the
 * status flow, because event ids are hashes and say nothing about time.
 */
export function compareStatusEvents(
  left: ApplicationStatusEvent,
  right: ApplicationStatusEvent,
): number {
  return Date.parse(left.createdAt) - Date.parse(right.createdAt) ||
    stage(left.fromStatus) - stage(right.fromStatus) ||
    stage(left.toStatus) - stage(right.toStatus) ||
    left.id.localeCompare(right.id);
}

/**
 * The steps that still stand, oldest first. A correction replaces the step it corrects; one that
 * goes back to an earlier status takes back everything since, as if none of it had happened.
 */
export function standingStatusEvents(events: readonly ApplicationStatusEvent[]): ApplicationStatusEvent[] {
  const steps: ApplicationStatusEvent[] = [];
  for (const event of [...events].sort(compareStatusEvents)) {
    const left = event.correction ? steps.map((step) => step.fromStatus).lastIndexOf(event.toStatus) : -1;
    if (left >= 0) { steps.length = left; continue; }
    if (event.correction) steps.pop();
    steps.push(event);
  }
  return steps;
}

export function statusHistoryConsistent(
  application: ApplicationRecord,
  events: ApplicationStatusEvent[],
): boolean {
  if (application.syncStatus !== "clean") return true;
  const latest = events
    .filter((event) => event.applicationId === application.id)
    .sort(compareStatusEvents)
    .at(-1);
  return (latest?.toStatus ?? "applied") === application.status;
}

function stage(status: ApplicationStatus | null): number {
  return status === null ? -1 : STAGE[status];
}
