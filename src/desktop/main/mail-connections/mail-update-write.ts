/** Writes one confirmed update: the status, the interview, the reminders and the terms of an offer. */
import { isDeepStrictEqual } from "node:util";

import { assertNewInterview } from "../../../inbox-signals/mail-tracker-rules.js";
import type { MailDeadline, MailUpdateView } from "../../../inbox-signals/mail-update-types.js";
import { savedApplications } from "../../../inbox-signals/saved-applications.js";
import type { ApplicationOffer } from "../../../tracker/offer.js";
import type { ApplicationRecord } from "../../../tracker/types.js";
import { confirmedApplicationUpdate } from "../agent-task/inbox-signal-application-service.js";
import type { ReminderProposalService } from "../tracker/reminder-proposal-service.js";
import type { MailTrackerUpdateSource } from "./mail-tracker-update-service.js";
import { assertNotRecorded, reminderInput, sameTask } from "./mail-update-records.js";

/** `notice`: the message somebody sent that the update is read from, which may wait for an answer. */
export interface StoredUpdate {
  notice?: string | undefined;
  view: MailUpdateView;
  application: ApplicationRecord | null;
  done: boolean;
  running?: Promise<void> | undefined;
}

export async function writeMailUpdate(
  source: MailTrackerUpdateSource, update: StoredUpdate, deadline: MailDeadline | null, offer: ApplicationOffer | undefined,
): Promise<ApplicationRecord> {
  const { view } = update;
  const { applications, interviews, interviewProposals, reminderProposals } = source;
  for (const round of [view.interview?.current, view.finished, view.calledOff]) {
    if (round && !isDeepStrictEqual(await interviews.get(round.id), round)) throw changed();
  }
  const { applicationId } = view;
  if (applicationId && !isDeepStrictEqual(await applications.getApplication(applicationId), update.application)) throw changed();
  // Checked again: another round may have been added while the card waited. No status moves then.
  if (applicationId && view.interview && !view.interview.current) {
    assertNewInterview(await interviews.list(applicationId), view.interview.next);
  }
  // Another card may have added it while this one waited.
  if (!update.application) assertNotRecorded(view, await savedApplications(applications));
  const application = update.application ?? await source.newApplications?.create(view, view.source === "mail");
  if (!application) throw new Error("这里不能新建投递，请先在「投递与面试」里记录");
  if (view.clearPendingConfirmation) {
    await applications.updateApplication(application.id, confirmedApplicationUpdate(application));
  }
  for (const toStatus of view.statusPath) {
    await applications.transitionApplication(application.id, { toStatus, reason: view.evidenceQuotes[0]!.slice(0, 500) });
  }
  if (view.finished) {
    const { id: roundId, roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer } = view.finished;
    await interviewProposals.execute((await interviewProposals.prepareUpdate(roundId, {
      roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer, status: "completed",
    })).id);
  }
  if (view.calledOff) {
    const { id: roundId, roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer } = view.calledOff;
    await interviewProposals.execute((await interviewProposals.prepareUpdate(roundId, {
      roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer, status: "canceled",
    })).id);
  }
  if (view.interview) {
    const { current, next } = view.interview;
    await interviewProposals.execute((current ? await interviewProposals.prepareUpdate(current.id, next)
      : await interviewProposals.prepareCreate(application.id, next)).id);
  }
  // The same notice may have been confirmed somewhere else while this card waited.
  if (deadline && !await reminded(reminderProposals, application.id, deadline)) {
    await reminderProposals.execute((await reminderProposals.prepareCreate(application.id,
      reminderInput(deadline, source.deviceZone))).id);
  }
  const { booking } = view;
  if (booking && !await bookingKnown(reminderProposals, application.id, booking.link)) {
    const { title, link, dueAt, dueText, remindAt } = booking;
    const due = dueText?.replace(` (${source.deviceZone})`, "");
    await reminderProposals.execute((await reminderProposals.prepareCreate(application.id, {
      interviewRoundId: null, title: due ? `${title} · ${due}` : title, remindAt, status: "scheduled", deliveredAt: null,
      dueAt, link,
    })).id);
  }
  for (const task of view.booked ?? []) await finishBooking(reminderProposals, application.id, task.id);
  if (offer) {
    const current = await applications.getApplication(application.id);
    await applications.updateApplication(current.id, { ...confirmedApplicationUpdate(current), offer });
  }
  return application;
}

/** As the user left it: one that was done or removed meanwhile stays so. */
async function finishBooking(reminders: ReminderProposalService, applicationId: string, id: string): Promise<void> {
  const task = (await reminders.list(applicationId)).find((item) => item.id === id);
  if (task?.status !== "scheduled" && task?.status !== "delivered") return;
  const { interviewRoundId, title, remindAt, deliveredAt } = task;
  await reminders.execute((await reminders.prepareUpdate(id, {
    interviewRoundId, title, remindAt, deliveredAt, status: "dismissed",
  })).id);
}

/** By what is due: the hour of the reminder depends on when the notice was read. */
export async function reminded(
  reminders: Pick<ReminderProposalService, "list">, applicationId: string, { dueAt, remindAt, title }: MailDeadline,
): Promise<boolean> {
  return (await reminders.list(applicationId)).some((item) => sameTask(item.title, title) &&
    (item.dueAt ? Date.parse(item.dueAt) === Date.parse(dueAt)
      : item.status === "scheduled" && Date.parse(item.remindAt) === Date.parse(remindAt)));
}

/** The same page is booked once. */
export async function bookingKnown(
  reminders: Pick<ReminderProposalService, "list">, applicationId: string, link: string,
): Promise<boolean> {
  return (await reminders.list(applicationId)).some((item) =>
    item.link === link && (item.status === "scheduled" || item.status === "delivered"));
}

function changed(): Error { return new Error("投递记录已变化，请重新检查后再确认"); }
