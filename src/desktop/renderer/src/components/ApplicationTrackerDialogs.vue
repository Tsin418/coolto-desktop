<script setup lang="ts">
import { computed } from "vue";

import type { useApplicationTrackerPage } from "../tracker/use-application-tracker-page";
import type { useTrackerOverview } from "../tracker/use-tracker-overview";
import type { useTrackerSyncRecovery } from "../tracker/use-tracker-sync-recovery";
import ApplicationCorrectionDialog from "./ApplicationCorrectionDialog.vue";
import ApplicationCreateDialog from "./ApplicationCreateDialog.vue";
import ApplicationDeleteDialog from "./ApplicationDeleteDialog.vue";
import ApplicationOfferCompare from "./ApplicationOfferCompare.vue";
import ApplicationOfferDialog from "./ApplicationOfferDialog.vue";
import ApplicationStatusDialog from "./ApplicationStatusDialog.vue";
import ApplicationTransitionDialog from "./ApplicationTransitionDialog.vue";
import TrackerSyncIssuesDialog from "./TrackerSyncIssuesDialog.vue";

/** Every dialog the tracker opens over the board. */
const props = defineProps<{
  page: ReturnType<typeof useApplicationTrackerPage>;
  overview: ReturnType<typeof useTrackerOverview>;
  recovery: ReturnType<typeof useTrackerSyncRecovery>;
}>();
const comparing = defineModel<boolean>("comparing", { required: true });

const {
  confirmCorrection, confirmDelete, confirmNew, confirmTransition, correctionProposal,
  createInitial, createOpen, createProposal, deleteJob, deleteTarget, filtered, linkedInterviews, offerTarget,
  saveNew, saveOffer, statusChange, tracker, transitionApplication, transitionTarget,
} = props.page;
const offers = computed(() => filtered.value.filter((item) => item.status === "offer"));
async function reloadOffers(): Promise<void> {
  await Promise.all([tracker.refresh(), props.overview.load()]);
}
function openFromCompare(id: string): void {
  comparing.value = false;
  tracker.selected.value = tracker.applications.value.find((item) => item.id === id);
}
</script>

<template>
  <Transition name="overlay-fade">
    <ApplicationCreateDialog
      v-if="createOpen"
      :references="tracker.references.value"
      :initial="createInitial"
      :proposal="createProposal"
      :busy="tracker.busy.value"
      :error="tracker.error.value"
      @close="createOpen = false; createProposal = undefined"
      @back="createProposal = undefined"
      @references-changed="tracker.loadReferences"
      @save="saveNew"
      @confirm="confirmNew"
    />
  </Transition>
  <Transition name="overlay-fade">
    <ApplicationCorrectionDialog
      v-if="correctionProposal"
      :proposal="correctionProposal"
      :busy="tracker.busy.value"
      :error="tracker.error.value"
      @close="correctionProposal = undefined"
      @confirm="confirmCorrection"
    />
  </Transition>
  <Transition name="overlay-fade">
    <ApplicationTransitionDialog
      v-if="transitionApplication && transitionTarget"
      :application="transitionApplication"
      :target="transitionTarget"
      :busy="tracker.busy.value"
      :error="tracker.error.value"
      @close="transitionApplication = undefined; transitionTarget = undefined"
      @confirm="confirmTransition"
    />
  </Transition>
  <Transition name="overlay-fade">
    <ApplicationStatusDialog
      v-if="statusChange.request.value"
      :request="statusChange.request.value"
      :busy="tracker.busy.value"
      :error="tracker.error.value"
      @close="statusChange.request.value = undefined"
      @confirm="statusChange.confirm"
    />
  </Transition>
  <Transition name="overlay-fade">
    <ApplicationOfferCompare
      v-if="comparing && !offerTarget"
      :applications="offers"
      :all="tracker.applications.value"
      :interviews="overview.snapshot.value.interviews"
      :reload="reloadOffers"
      @close="comparing = false"
      @open="openFromCompare"
      @edit="offerTarget = $event"
    />
  </Transition>
  <Transition name="overlay-fade">
    <ApplicationOfferDialog
      v-if="offerTarget"
      :key="offerTarget.id"
      :application="offerTarget"
      :busy="tracker.busy.value"
      :error="tracker.error.value"
      @close="offerTarget = undefined"
      @save="saveOffer"
    />
  </Transition>
  <Transition name="overlay-fade">
    <ApplicationDeleteDialog
      v-if="deleteTarget"
      :application="deleteTarget"
      :busy="tracker.busy.value"
      :error="tracker.error.value"
      :child-counts="overview.countsOf(deleteTarget.id)"
      :linked-events="linkedInterviews.length"
      :job="deleteJob"
      @close="deleteTarget = undefined"
      @confirm="confirmDelete"
    />
  </Transition>
  <Transition name="overlay-fade">
    <TrackerSyncIssuesDialog
      v-if="recovery.open.value"
      :issues="recovery.issues.value"
      :proposal="recovery.proposal.value"
      :busy="recovery.busy.value"
      :error="recovery.error.value"
      @close="recovery.open.value = false"
      @back="recovery.proposal.value = undefined"
      @prepare="recovery.prepare"
      @confirm="recovery.execute"
    />
  </Transition>
</template>
