import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type ApplicationTransitionInput,
} from "./types.js";

/** Employers skip steps, and some answer long after the user gave up on them. */
const TRANSITIONS: Readonly<Record<ApplicationStatus, readonly ApplicationStatus[]>> = {
  applied: ["screening", "interviewing", "offer", "rejected", "no_response"],
  screening: ["interviewing", "offer", "rejected", "no_response"],
  interviewing: ["interviewing", "offer", "rejected", "no_response"],
  offer: [],
  rejected: [],
  no_response: ["screening", "interviewing", "offer", "rejected"],
};

export function allowedApplicationTransitions(
  status: ApplicationStatus,
): readonly ApplicationStatus[] {
  return TRANSITIONS[status];
}

export function canTransitionApplication(
  from: ApplicationStatus,
  to: ApplicationStatus,
): boolean {
  return TRANSITIONS[from].includes(to);
}

/** Any other status can be the right one when the current one was set by mistake. */
export function applicationCorrectionTargets(
  status: ApplicationStatus,
): readonly ApplicationStatus[] {
  return APPLICATION_STATUSES.filter((target) => target !== status);
}

export function assertApplicationTransition(
  from: ApplicationStatus,
  input: Pick<ApplicationTransitionInput, "toStatus" | "correction">,
): void {
  const allowed = input.correction
    ? applicationCorrectionTargets(from) : allowedApplicationTransitions(from);
  if (!allowed.includes(input.toStatus)) {
    throw new Error(`非法投递状态迁移：${from} → ${input.toStatus}`);
  }
}

export function isTerminalApplicationStatus(
  status: ApplicationStatus,
): boolean {
  return TRANSITIONS[status].length === 0;
}

/** Whether an interview that was arranged moves the application on. */
export function interviewAdvances(status: ApplicationStatus): boolean {
  return status !== "interviewing" && canTransitionApplication(status, "interviewing");
}
