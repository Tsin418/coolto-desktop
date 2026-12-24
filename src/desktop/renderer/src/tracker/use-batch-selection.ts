import { computed, shallowRef } from "vue";

import type { ApplicationRecord, ApplicationStatusEvent, InterviewRound } from "@desktop/types";
import { canTransitionApplication } from "../../../../tracker/application-status";
import { quietApplications } from "../../../../tracker/quiet-applications";

/** Whether an application can be marked 无回应 together with others. */
export function canGiveUp(application: ApplicationRecord): boolean {
  return canTransitionApplication(application.status, "no_response");
}

/** Choosing several cards on the board; undefined while cards open as usual. */
export function useBatchSelection(source: {
  shown(): readonly ApplicationRecord[];
  events(): readonly ApplicationStatusEvent[];
  interviews(): readonly InterviewRound[];
}) {
  const ids = shallowRef<ReadonlySet<string>>();
  // A search or a delete can take a chosen card off the board; it is no longer meant then.
  const chosen = computed(() => source.shown().filter((item) => ids.value?.has(item.id) && canGiveUp(item)));
  const quiet = computed(() => ids.value
    ? quietApplications(source.shown(), source.events(), source.interviews()) : []);

  function toggle(application: ApplicationRecord): void {
    if (!ids.value || !canGiveUp(application)) return;
    const next = new Set(ids.value);
    if (!next.delete(application.id)) next.add(application.id);
    ids.value = next;
  }

  return {
    chosen, ids, quiet, toggle,
    chooseQuiet: () => { ids.value = new Set([...ids.value ?? [], ...quiet.value.map((item) => item.id)]); },
    start: () => { ids.value = new Set(); },
    stop: () => { ids.value = undefined; },
  };
}
