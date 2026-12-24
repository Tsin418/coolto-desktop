import type { NoticeReading } from "../../../inbox-signals/notice-reading.js";
import { readOfferTerms } from "../../../inbox-signals/notice-offer.js";
import { isTerminalApplicationStatus } from "../../../tracker/application-status.js";
import type { Reminder } from "../../../tracker/child-types.js";
import { localDay } from "../../../tracker/deadlines.js";
import type { ApplicationRecord } from "../../../tracker/types.js";

/**
 * Whether a mail of the mailbox tells nothing the record of its application does not have. A mailbox
 * that is connected again is read again, and what was checked before must not be asked about twice.
 */
export async function alreadyRecorded(input: {
  application: ApplicationRecord; receivedAt: string; reading: NoticeReading; text: string; now: number;
  reminders(applicationId: string): Promise<Reminder[]>;
}): Promise<boolean> {
  const { application, reading: { update }, text } = input;
  // Interviews and tests are left to the other rules: a company that comes back is news.
  if (update?.change !== "offer") return false;
  // An offer counts as over too, but has rules of its own; to the others a later letter is news.
  if (application.status !== "offer") {
    return isTerminalApplicationStatus(application.status) && Date.parse(input.receivedAt) <= Date.parse(application.updatedAt);
  }
  const { offer } = application;
  if (offer && offer.decision !== "pending") return true;
  const day = update.deadline?.dueAt.slice(0, 10);
  if (day && day !== offer?.replyBy &&
    !(await input.reminders(application.id)).some((item) => item.dueAt && localDay(item.dueAt) === day)) return false;
  const { salary } = readOfferTerms(text, localDay(input.now));
  return !salary || !offer?.salary || salary === offer.salary;
}
