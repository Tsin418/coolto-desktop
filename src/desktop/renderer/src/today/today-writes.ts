import type { ApplicationRecord, ApplicationStatus, InterviewRound, Reminder } from "@desktop/types";
import { canTransitionApplication } from "../../../../tracker/application-status.js";
import { emptyOffer, type ApplicationOffer, type OfferDecision } from "../../../../tracker/offer.js";
import { desktopApi } from "../lib/desktop-api";

/** The saved changes behind the buttons of the page of today. */
type Applications = Pick<typeof desktopApi.applications, "get" | "prepareUpdate" | "executeProposal">;

/**
 * Changes the answer to an offer and nothing else; answers with the offer as it was (null: nothing
 * was written down), so that it can be put back.
 */
export async function saveOfferDecision(
  applicationId: string, decision: OfferDecision, applications: Applications = desktopApi.applications,
): Promise<ApplicationOffer | null> {
  const current = await applications.get(applicationId);
  const before = current.offer ?? null;
  await writeOffer(applications, current, { ...before ?? emptyOffer(), decision });
  return before;
}

/**
 * Takes back the answer `decided` and nothing else: terms that a notice changed since stay, and so
 * does an answer that is no longer `decided`.
 */
export async function restoreOffer(
  applicationId: string, before: ApplicationOffer | null, decided: OfferDecision,
  applications: Applications = desktopApi.applications,
): Promise<void> {
  const current = await applications.get(applicationId);
  if (current.offer?.decision !== decided) return;
  const { decidedAt: _since, ...terms } = current.offer;
  const back: ApplicationOffer = {
    ...terms, decision: before?.decision ?? "pending", ...before?.decidedAt ? { decidedAt: before.decidedAt } : {},
  };
  const empty = emptyOffer();
  const nothing = !before && (Object.keys(empty) as (keyof typeof empty)[]).every((key) => back[key] === empty[key]);
  await writeOffer(applications, current, nothing ? null : back);
}

/** Every other field goes back exactly as stored; the form's clock would cut the seconds off. */
async function writeOffer(
  applications: Applications, current: ApplicationRecord, offer: ApplicationOffer | null,
): Promise<void> {
  const proposal = await applications.prepareUpdate({ applicationId: current.id, changes: {
    jdId: current.jdId, resumeId: current.resumeId, companyName: current.companyName, roleName: current.roleName,
    deliveryMethod: current.deliveryMethod, targetUrl: current.targetUrl, appliedAt: current.appliedAt,
    pendingConfirmation: current.pendingConfirmation, companyBusiness: current.companyBusiness,
    roleSummary: current.roleSummary, companyCulture: current.companyCulture,
    rejectionReason: current.rejectionReason, offer,
  } });
  await applications.executeProposal(proposal.id);
}

/** Some versions of the flow need the step between 已投递 and 面试中. */
export async function moveTo(application: ApplicationRecord, target: ApplicationStatus): Promise<void> {
  if (!canTransitionApplication(application.status, target)) await transition(application.id, "screening");
  await transition(application.id, target);
}

/** `undone`: takes that step back. One that has moved on since, by mail or in a chat, stays where it is. */
export async function transition(applicationId: string, toStatus: ApplicationStatus, undone?: ApplicationStatus): Promise<void> {
  if (undone && (await desktopApi.applications.get(applicationId)).status !== undone) return;
  const proposal = await desktopApi.applications.prepareTransition({
    applicationId, transition: { toStatus, reason: null, ...(undone ? { correction: true } : {}) },
  });
  await desktopApi.applications.executeProposal(proposal.id);
}

/**
 * Changes the status of the interview as it is stored now, not as the row showed it: a time written
 * down since stays. Answers with how many reminders were closed along with it.
 */
export async function saveInterview(shown: InterviewRound, status: InterviewRound["status"]): Promise<number> {
  const stored = (await desktopApi.tracker.detail(shown.applicationId)).interviews
    .find((item) => item.id === shown.id) ?? shown;
  const { roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer } = stored;
  const proposal = await desktopApi.interviews.prepareUpdate({ id: shown.id, value: {
    roundNumber, interviewType, scheduledAt, timezone, durationMinutes, locationOrLink, interviewer, status,
  } });
  await desktopApi.interviews.executeProposal(proposal.id);
  return proposal.reminders?.closed ?? 0;
}

export async function saveReminder(
  { interviewRoundId, title, remindAt, status, deliveredAt, id }: Reminder,
  change: Partial<Pick<Reminder, "status" | "remindAt" | "deliveredAt">>,
): Promise<void> {
  const value = { interviewRoundId, title, remindAt, status, deliveredAt, ...change };
  await desktopApi.reminders.executeProposal((await desktopApi.reminders.prepareUpdate({ id, value })).id);
}

export async function saveNewReminder(
  applicationId: string, value: Parameters<typeof desktopApi.reminders.prepareCreate>[0]["value"],
): Promise<string> {
  return (await desktopApi.reminders.executeProposal((await desktopApi.reminders.prepareCreate({ applicationId, value })).id)).id;
}

export async function deleteReminder(id: string): Promise<void> {
  await desktopApi.reminders.executeProposal((await desktopApi.reminders.prepareDelete(id)).id);
}

export async function saveNote(
  applicationId: string, value: Parameters<typeof desktopApi.notes.prepareCreate>[0]["value"],
): Promise<string> {
  const proposal = await desktopApi.notes.prepareCreate({ applicationId, value });
  return (await desktopApi.notes.executeProposal(proposal.id)).id;
}
