import type { ApplicationRecord, ApplicationStatus, InterviewRound, Reminder } from "@desktop/types";
import { canTransitionApplication } from "../../../../tracker/application-status.js";
import { emptyOffer, type OfferDecision } from "../../../../tracker/offer.js";
import { desktopApi } from "../lib/desktop-api";
import { applicationFormOf, toUpdateInput } from "../tracker/application-form";

/** The saved changes behind the buttons of the page of today. */

/** Answers with the offer as it was, so that the answer can be taken back. */
export async function saveOfferDecision(applicationId: string, decision: OfferDecision): Promise<OfferDecision> {
  const current = await desktopApi.applications.get(applicationId);
  const offer = current.offer ?? emptyOffer();
  const proposal = await desktopApi.applications.prepareUpdate({
    applicationId, changes: { ...toUpdateInput(applicationFormOf(current)), offer: { ...offer, decision } },
  });
  await desktopApi.applications.executeProposal(proposal.id);
  return offer.decision;
}

/** Some versions of the flow need the step between 已投递 and 面试中. */
export async function moveTo(application: ApplicationRecord, target: ApplicationStatus): Promise<void> {
  if (!canTransitionApplication(application.status, target)) await transition(application.id, "screening");
  await transition(application.id, target);
}

export async function transition(applicationId: string, toStatus: ApplicationStatus, correction = false): Promise<void> {
  const proposal = await desktopApi.applications.prepareTransition({
    applicationId, transition: { toStatus, reason: null, ...(correction ? { correction: true } : {}) },
  });
  await desktopApi.applications.executeProposal(proposal.id);
}

export async function saveInterview(interview: InterviewRound, status: InterviewRound["status"]): Promise<void> {
  const { roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer } = interview;
  const proposal = await desktopApi.interviews.prepareUpdate({ id: interview.id, value: {
    roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer, status,
  } });
  await desktopApi.interviews.executeProposal(proposal.id);
}

export async function saveReminder(
  { interviewRoundId, title, remindAt, status, deliveredAt, id }: Reminder,
  change: Partial<Pick<Reminder, "status" | "remindAt" | "deliveredAt">>,
): Promise<void> {
  const value = { interviewRoundId, title, remindAt, status, deliveredAt, ...change };
  await desktopApi.reminders.executeProposal((await desktopApi.reminders.prepareUpdate({ id, value })).id);
}

export async function saveNote(
  applicationId: string, value: Parameters<typeof desktopApi.notes.prepareCreate>[0]["value"],
): Promise<string> {
  const proposal = await desktopApi.notes.prepareCreate({ applicationId, value });
  return (await desktopApi.notes.executeProposal(proposal.id)).id;
}
