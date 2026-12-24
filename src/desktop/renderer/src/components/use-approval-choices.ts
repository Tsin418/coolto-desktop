import { ref, watch } from "vue";

import type { DesktopApprovalRequest } from "@desktop/types";

/**
 * Whether a job was left ticked. A job keeps its id while its card grows or is shown again, and a
 * job the user has unticked must not come back ticked and be saved.
 */
const tickedJobs = new Map<string, boolean>();

/** What is ticked and typed on a card before it is accepted. */
export function useApprovalChoices(current: () => DesktopApprovalRequest) {
  const selectedCandidates = ref<string[]>([]);
  const selectedProfileFields = ref<string[]>([]);
  const profileValues = ref<Record<string, string>>({});

  watch(current, (request, before) => {
    // The same card is read again when a run ends: what the user has changed on it stays.
    if (request.id === before?.id) return;
    const { items = [], profileFields = [] } = request.preview;
    selectedCandidates.value = items.flatMap(({ id, warning, selectedByDefault }) =>
      id && !warning && (tickedJobs.get(id) ?? selectedByDefault !== false) ? [id] : []);
    selectedProfileFields.value = profileFields.filter((field) => field.selectedByDefault).map(({ field }) => field);
    profileValues.value = Object.fromEntries(profileFields.map(({ field, proposedValue }) => [field, proposedValue]));
  }, { immediate: true });

  watch(selectedCandidates, (ticked) => {
    const { actionType, preview } = current();
    if (actionType !== "jd.save") return;
    for (const { id } of preview.items ?? []) if (id) tickedJobs.set(id, ticked.includes(id));
  });

  return { selectedCandidates, selectedProfileFields, profileValues };
}
