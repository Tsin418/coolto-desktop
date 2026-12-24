import type { InterviewRound } from "./child-types.js";
import { interviewEnd } from "./interview-reminders.js";
import type { ApplicationRecord } from "./types.js";

/** What is still running after the user accepted one offer. */
export interface OfferWrapUp {
  accepted: ApplicationRecord;
  /** Other offers that still wait for an answer. */
  offers: ApplicationRecord[];
  /** Interviews with other employers that are still planned. */
  interviews: { application: ApplicationRecord; interview: InterviewRound; start: number }[];
}

/** Offers answered before the time was noted only have the record's last save. */
const acceptedAt = (item: ApplicationRecord): number => Date.parse(item.offer?.decidedAt ?? item.updatedAt);

/** The accepted offer, if the user accepted one. The newest one counts. */
export function acceptedOffer(applications: readonly ApplicationRecord[]): ApplicationRecord | undefined {
  return applications.filter((item) => item.status === "offer" && item.offer?.decision === "accepted")
    .sort((left, right) => acceptedAt(right) - acceptedAt(left))[0];
}

/** Sent before the offer was accepted: part of the search that ended with it, not of a new one. */
export function beforeAcceptance(application: ApplicationRecord, accepted: ApplicationRecord): boolean {
  return Date.parse(application.appliedAt ?? application.createdAt) <= acceptedAt(accepted);
}

export function offerWrapUp(
  applications: readonly ApplicationRecord[], interviews: readonly InterviewRound[], now: number,
): OfferWrapUp | undefined {
  const accepted = acceptedOffer(applications);
  if (!accepted) return undefined;
  const others = new Map(applications.filter((item) => item.id !== accepted.id && item.status !== "rejected" &&
    beforeAcceptance(item, accepted)).map((item) => [item.id, item]));
  const offers = [...others.values()].filter((item) => item.status === "offer" &&
    (item.offer?.decision ?? "pending") === "pending");
  const planned = interviews.flatMap((interview) => {
    const application = others.get(interview.applicationId);
    return application && interview.status === "scheduled" && interviewEnd(interview) > now
      ? [{ application, interview, start: Date.parse(interview.scheduledAt!) }] : [];
  }).sort((left, right) => left.start - right.start);
  return offers.length || planned.length ? { accepted, offers, interviews: planned } : undefined;
}
