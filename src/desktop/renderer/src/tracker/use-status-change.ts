import { shallowRef } from "vue";

import type { ApplicationRecord, ApplicationStatus } from "@desktop/types";
import {
  applicationCorrectionTargets,
  canTransitionApplication,
} from "../../../../tracker/application-status";
import { translateFormat } from "../i18n/locale";
import { STATUS_LABELS } from "./application-labels";

export interface StatusChangeRequest {
  application: ApplicationRecord;
  targets: readonly ApplicationStatus[];
}

/** The last change, with what it takes to go back. */
export interface StatusChangeDone {
  label: string;
  target: ApplicationStatus;
  previous: ReadonlyArray<{ id: string; status: ApplicationStatus }>;
}

/** Status changes: by menu, by a dropped card, or for several applications at once. */
export function useStatusChange(options: {
  find(id: string): ApplicationRecord | undefined;
  /** A refusal has a reason and a further round needs a note. */
  ask(application: ApplicationRecord, target: ApplicationStatus): void;
  save(
    application: ApplicationRecord, target: ApplicationStatus,
    reason: string | null, correction: boolean,
  ): Promise<void>;
  /** After a change was stored; the history shown elsewhere is read again. */
  saved(applications: readonly ApplicationRecord[], target?: ApplicationStatus): Promise<void>;
}) {
  const request = shallowRef<StatusChangeRequest>();
  const done = shallowRef<StatusChangeDone>();

  function correct(application: ApplicationRecord): void {
    request.value = {
      application,
      targets: applicationCorrectionTargets(application.status)
        .filter((target) => !canTransitionApplication(application.status, target)),
    };
  }

  /** The chosen step is saved at once; the bar that follows takes it back. */
  async function change(application: ApplicationRecord, target: ApplicationStatus): Promise<void> {
    if (target === "rejected" || target === application.status) options.ask(application, target);
    else await changeMany([application], target);
  }

  async function changeMany(
    applications: readonly ApplicationRecord[], target: ApplicationStatus,
  ): Promise<void> {
    const changed: ApplicationRecord[] = [];
    try {
      for (const application of applications) {
        await options.save(application, target, null, false);
        changed.push(application);
      }
    } catch { /* the tracker shows the error; what was saved before it can still be taken back */ }
    if (!changed.length) return;
    done.value = { label: labelOf(changed, target), target, previous: changed.map(({ id, status }) => ({ id, status })) };
    await options.saved(changed, target);
  }

  async function undo(): Promise<void> {
    const { previous = [], target } = done.value ?? {};
    done.value = undefined;
    const restored: ApplicationRecord[] = [];
    try {
      for (const { id, status } of previous) {
        const application = options.find(id);
        // Changed again since, by the user or by mail: the newer status stays.
        if (!application || application.status !== target) continue;
        // Never a normal step: the employer did not answer because a slip was taken back.
        await options.save(application, status, null, true);
        restored.push(application);
      }
    } catch { /* the tracker shows the error */ }
    if (restored.length) await options.saved(restored);
  }

  /** The application got another status in another way, so there is nothing left to take back. */
  function superseded(id: string): void {
    const previous = done.value?.previous.filter((item) => item.id !== id) ?? [];
    done.value = done.value && previous.length ? { ...done.value, previous } : undefined;
  }

  function drop(application: ApplicationRecord, statuses: readonly ApplicationStatus[]): void {
    if (statuses.includes(application.status)) return;
    const [target] = statuses;
    if (statuses.length === 1 && target && canTransitionApplication(application.status, target)) {
      void change(application, target);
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
      superseded(application.id);
      await options.saved([application], target);
    } catch { /* the tracker shows the error in the dialog */ }
  }

  return { change, changeMany, confirm, correct, done, drop, request, superseded, undo };
}

function labelOf(changed: readonly ApplicationRecord[], target: ApplicationStatus): string {
  const [first] = changed;
  return changed.length === 1
    ? `${first!.companyName}：${STATUS_LABELS[first!.status]} → ${STATUS_LABELS[target]}`
    : translateFormat("{count} 条投递已标为「{status}」", { count: changed.length, status: STATUS_LABELS[target] });
}
