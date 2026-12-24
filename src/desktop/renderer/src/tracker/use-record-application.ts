import { computed, ref, shallowRef, watch } from "vue";

import type {
  ApplicationCreateInput,
  ApplicationOffer,
  ApplicationRecord,
  ApplicationUpdateInput,
  ApplicationWriteProposal,
} from "@desktop/types";
import { applicationFormOf, toUpdateInput } from "./application-form";
import type { TrackerAssetTarget } from "./tracker-navigation";
import type { useApplicationTracker } from "./use-application-tracker";

type Initial = Partial<ApplicationCreateInput>;

/**
 * Saving what the user typed about an application. The save button is the confirmation;
 * a second question comes only when the same job already has an application.
 */
export function useRecordApplication(
  tracker: ReturnType<typeof useApplicationTracker>,
  requested: () => Initial | undefined,
  asset: () => TrackerAssetTarget | undefined,
) {
  const createOpen = ref(Boolean(requested()));
  /** What the button that opened the form already knows, such as the job on a card. */
  const prefill = shallowRef<Initial>();
  const createProposal = ref<ApplicationWriteProposal>();
  const correctionProposal = ref<ApplicationWriteProposal>();
  const offerTarget = shallowRef<ApplicationRecord>();

  const createInitial = computed<Initial | undefined>(() => {
    if (prefill.value) return prefill.value;
    if (requested()) return requested();
    const only = asset();
    if (!only) return undefined;
    return only.kind === "jd" ? { jdId: only.id } : { resumeId: only.id };
  });
  // A job or resume saved elsewhere since the tracker was opened belongs in the form too.
  watch(createOpen, (open) => { if (open) void tracker.loadReferences(); });

  function openCreate(initial?: Initial): void {
    prefill.value = initial;
    createProposal.value = undefined;
    createOpen.value = true;
  }

  async function saveNew(input: ApplicationCreateInput): Promise<void> {
    try {
      const proposal = await tracker.prepareCreate(input);
      if (proposal.duplicate) createProposal.value = proposal;
      else await confirmNew(proposal.id);
    } catch { /* the form stays open with the error */ }
  }

  async function confirmNew(proposalId: string): Promise<void> {
    try {
      tracker.selected.value = await tracker.executeProposal(proposalId);
      createProposal.value = undefined;
      createOpen.value = false;
      // The job may have been created with it.
      void tracker.loadReferences();
    } catch { /* the form stays open with the error */ }
  }

  async function saveSelected(changes: ApplicationUpdateInput): Promise<void> {
    const current = tracker.selected.value;
    if (!current) return;
    try {
      const merged = await tracker.reconcile(current, changes);
      const proposal = await tracker.prepareUpdate(current.id, merged);
      if (proposal.duplicate) correctionProposal.value = proposal;
      else await confirmCorrection(proposal.id);
    } catch { /* the editor stays open with the error */ }
  }

  async function confirmCorrection(proposalId: string): Promise<void> {
    try {
      tracker.selected.value = await tracker.executeProposal(proposalId);
      correctionProposal.value = undefined;
    } catch { /* the question stays open with the error */ }
  }

  /** Null removes the offer; everything else about the application stays as it is stored. */
  async function saveOffer(offer: ApplicationOffer | null): Promise<void> {
    const target = offerTarget.value;
    if (!target) return;
    try {
      const kept = await tracker.reconcile(target, toUpdateInput(applicationFormOf(target)));
      await tracker.update(target.id, { ...kept, offer });
      offerTarget.value = undefined;
    } catch { /* the form stays open with the error */ }
  }

  return {
    confirmCorrection, confirmNew, correctionProposal, createInitial, createOpen, createProposal,
    offerTarget, openCreate, saveNew, saveOffer, saveSelected,
  };
}
