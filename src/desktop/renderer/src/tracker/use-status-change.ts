import { shallowRef } from "vue";

import type { ApplicationRecord, ApplicationStatus } from "@desktop/types";
import {
  applicationCorrectionTargets,
  canTransitionApplication,
} from "../../../../tracker/application-status";

export interface StatusChangeRequest {
  application: ApplicationRecord;
  targets: readonly ApplicationStatus[];
}

/** Status changes that need a choice or go against the usual order: by menu or by a dropped card. */
export function useStatusChange(options: {
  /** The ordinary next step, with its own confirmation. */
  advance(application: ApplicationRecord, target: ApplicationStatus): void;
  save(
    application: ApplicationRecord, target: ApplicationStatus,
    reason: string | null, correction: boolean,
  ): Promise<void>;
}) {
  const request = shallowRef<StatusChangeRequest>();

  function correct(application: ApplicationRecord): void {
    request.value = {
      application,
      targets: applicationCorrectionTargets(application.status)
        .filter((target) => !canTransitionApplication(application.status, target)),
    };
  }

  function drop(application: ApplicationRecord, statuses: readonly ApplicationStatus[]): void {
    if (statuses.includes(application.status)) return;
    const [target] = statuses;
    if (statuses.length === 1 && target && canTransitionApplication(application.status, target)) {
      options.advance(application, target);
    } else {
      request.value = { application, targets: statuses };
    }
  }

  async function confirm(target: ApplicationStatus, reason: string | null): Promise<void> {
    const application = request.value?.application;
    if (!application) return;
    try {
      await options.save(application, target, reason,
        !canTransitionApplication(application.status, target));
      request.value = undefined;
    } catch { /* the tracker shows the error in the dialog */ }
  }

  return { confirm, correct, drop, request };
}
