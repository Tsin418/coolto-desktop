import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import { readOfferTerms } from "../../../inbox-signals/notice-offer.js";
import { isTerminalApplicationStatus } from "../../../tracker/application-status.js";
import type { ApplicationStatusEvent, InterviewRound, Reminder } from "../../../tracker/child-types.js";
import { localDay } from "../../../tracker/deadlines.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { resolveInstant } from "../../../tracker/zoned-instant.js";

const DAY = 86_400_000;

interface KnownInput {
  application: ApplicationRecord; receivedAt: string; reading: NoticeReading; text: string; now: number; deviceZone: string;
  reminders(applicationId: string): Promise<Reminder[]>;
  interviews(applicationId: string): Promise<InterviewRound[]>;
  events(applicationId: string): Promise<ApplicationStatusEvent[]>;
}

/**
 * Whether a mail of the mailbox tells nothing the record of its application does not have. A mailbox
 * that is connected again is read again, and what was checked before must not be asked about twice.
 * To ask once too often is a click; news that stays away can cost the job, so any doubt shows it.
 */
export async function alreadyRecorded(input: KnownInput): Promise<boolean> {
  const { reading: { update } } = input;
  if (update?.change === "interview_invited" || update?.change === "interview_changed") return savedTalk(input);
  // What else comes for an application that is over is news: a company can think again.
  return update?.change === "offer" && savedOffer(input);
}

/** The interview is saved, also when it was called off or the application is over by now. */
async function savedTalk({ application, reading, receivedAt, deviceZone, interviews }: KnownInput): Promise<boolean> {
  const { startsAt, timezone } = reading.update!.interview ?? {};
  if (!startsAt) return false;
  const at = resolveInstant(startsAt, timezone ?? deviceZone);
  return (await interviews(application.id)).some((round) => round.scheduledAt && Date.parse(round.scheduledAt) === at &&
    // An invitation that comes after the interview was called off is a new one.
    (round.status === "canceled" ? Date.parse(receivedAt) <= Date.parse(round.createdAt)
      : isTerminalApplicationStatus(application.status)));
}

async function savedOffer({ application, reading, receivedAt, text, now, reminders, events }: KnownInput): Promise<boolean> {
  const { offer, status, updatedAt } = application;
  const history = (await events(application.id)).filter((event) => event.toStatus === "offer" || event.toStatus === status);
  const recordedAt = Date.parse(history.at(-1)?.createdAt ?? updatedAt);
  const received = Date.parse(receivedAt);
  if (status !== "offer") {
    // The tracker never had an offer: then the letter is what is missing there.
    return isTerminalApplicationStatus(status) && received <= recordedAt &&
      Boolean(offer ?? history.find((event) => event.toStatus === "offer"));
  }
  const { salary } = readOfferTerms(text, localDay(now));
  const day = reading.update!.deadline?.dueAt.slice(0, 10);
  const otherDay = day !== undefined && day !== offer?.replyBy &&
    !(await reminders(application.id)).some((item) => item.dueAt && localDay(item.dueAt) === day);
  const answeredAt = offer && offer.decision !== "pending" ? Date.parse(offer.decidedAt ?? updatedAt) : undefined;
  if (otherDay || salary && offer?.salary && salary !== offer.salary) {
    // The terms may have been corrected by hand, but a better letter may also cross with the answer.
    return answeredAt !== undefined && received <= answeredAt - DAY;
  }
  // The first letter after an offer by phone brings the terms; one the user had while writing does not.
  return !(salary && !offer?.salary && received > (answeredAt ?? recordedAt));
}
