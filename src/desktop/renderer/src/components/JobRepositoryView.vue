<script setup lang="ts">
import { computed, onMounted, shallowRef, watch } from "vue";

import type {
  ApplicationCreateInput,
  DeliveryResumeFile,
  JobRepositoryResume,
  ResumeLibraryEntry,
} from "@desktop/types";
import { useJobRepository } from "../job-assets/use-job-repository";
import { useRepositoryNavigation } from "../job-assets/use-repository-navigation";
import { takeAddJobRequest } from "../job-assets/add-job-request";
import { useJdMaintenance } from "../job-assets/use-jd-maintenance";
import { useJobPicking } from "../job-assets/use-job-picking";
import { NO_DIRECTION } from "../apply/apply-priority";
import { readDirection } from "../apply/read-direction";
import { useResumeMaintenance, type ResumeChange } from "../job-assets/use-resume-maintenance";
import type { JobRepositoryNavigationState } from "../job-assets/job-repository-navigation";
import type { TrackerAssetTarget } from "../tracker/tracker-navigation";
import JobRepositoryDialogs from "./JobRepositoryDialogs.vue";
import JobRepositoryEmptyState from "./JobRepositoryEmptyState.vue";
import JobRepositoryHeader from "./JobRepositoryHeader.vue";
import JobRepositoryMasterDetail from "./JobRepositoryMasterDetail.vue";
import { deliveryResumeFileEntryId, useDeliveryResumeFiles } from
  "../job-assets/use-delivery-resume-files";

const props = defineProps<{ navigation: JobRepositoryNavigationState; noApply?: boolean }>();
const emit = defineEmits<{
  open: [entry: ResumeLibraryEntry];
  navigate: [state: JobRepositoryNavigationState];
  /** Opens the panel that gets this job applied for. */
  apply: [jdId: string];
  /** Applies for several jobs one after another. */
  applyMany: [jdIds: string[]];
  /** A job names a resume, or a resume its job; the other list is on another page. */
  showAsset: [kind: "jd" | "resume", id: string];
  agent: [action: "generate" | "match", jdId: string, title: string, company?: string | null];
  record: [initial: Partial<ApplicationCreateInput>, asset: TrackerAssetTarget];
  tracker: [asset: TrackerAssetTarget];
  delivery: [file: DeliveryResumeFile];
  resumeLoop: [resume: JobRepositoryResume];
  openChat: [];
  resumesChanged: [change: ResumeChange];
}>();

const repository = useJobRepository();
const { snapshot } = repository;
const direction = shallowRef(NO_DIRECTION);
onMounted(async () => { if (props.navigation.view === "jobs") direction.value = await readDirection(); });
const {
  clearFilters, detailOpen, jds, jobFilter, query, resumeFilter, resumes, selectJd, selectResume,
  selectedJdId, selectedResumeId, showJd, showResume, sort, tucked, view, reasons,
} = useRepositoryNavigation(props.navigation, snapshot, (state) => emit("navigate", state), direction);
const picking = useJobPicking(computed(() => snapshot.value.jds), jds);
function applyPicked(): void {
  const ids = picking.chosen.value;
  picking.stop();
  emit("applyMany", ids);
}

const setError = (value: string | undefined): void => { repository.error.value = value; };
const deliveryFiles = useDeliveryResumeFiles({
  snapshot, selectedEntryId: selectedResumeId, query, resumeFilter,
  hasRegularResumeResults: () => resumes.value.length > 0,
  load: repository.load,
  setError,
  closeDetail: () => { detailOpen.value = false; },
  openDetail: () => { detailOpen.value = true; },
});
const selectedJd = computed(() => jds.value.find((jd) => jd.id === selectedJdId.value) ?? jds.value[0]);
const selectedResume = computed(() => deliveryFiles.selected.value
  ? undefined : resumes.value.find(
    (resume) => resume.entry.entryId === selectedResumeId.value,
  ) ?? resumes.value[0],
);
const selectedListId = computed(() =>
  view === "jobs"
    ? selectedJd.value?.id
    : deliveryFiles.selected.value
      ? deliveryResumeFileEntryId(deliveryFiles.selected.value.id)
      : selectedResume.value?.entry.entryId,
);
const catalogEmpty = computed(() =>
  view === "jobs"
    ? !snapshot.value.jds.length
    : !snapshot.value.resumes.length && !snapshot.value.deliveryResumeFiles.length,
);
const listHasItems = computed(() =>
  view === "jobs"
    ? jds.value.length > 0
    : resumes.value.length > 0 || deliveryFiles.filtered.value.length > 0,
);
const allArchived = computed(() => !query.value && (view === "jobs" ? !jobFilter.value : !resumeFilter.value));
const hasConflicts = computed(() => view === "jobs"
  ? snapshot.value.jds.some((jd) => jd.syncStatus === "conflict")
  : snapshot.value.resumes.some((resume) => resume.entry.syncStatus === "conflict"));
const jobs = useJdMaintenance({ load: repository.load, show: showJd, setError });
if (view === "jobs" && takeAddJobRequest()) jobs.openCreate();
const maintenance = useResumeMaintenance(async (change) => {
  await repository.load();
  if (change.kind === "deleted") detailOpen.value = false;
  const restored = change.kind === "archived" && resumeFilter.value === "archived";
  if (change.entryId && (change.kind === "copied" || restored)) showResume(change.entryId);
  emit("resumesChanged", change);
});
watch(() => maintenance.error.value, (message) => { if (!maintenance.dialog.value) setError(message); });

function selectDeliveryFile(id: string): void { deliveryFiles.select(id); detailOpen.value = true; }
/** The tab beside this one asks for it too. */
defineExpose({ addJob: jobs.openCreate });
</script>

<template>
  <div class="job-repository-view" :class="{ 'detail-open': detailOpen }">
    <JobRepositoryHeader
      :view="view"
      v-model:query="query"
      v-model:job-filter="jobFilter"
      v-model:resume-filter="resumeFilter"
      v-model:sort="sort"
      :has-conflicts="hasConflicts"
      :loading="repository.loading.value"
      :delivery-file-count="snapshot.deliveryResumeFiles.filter((f) => f.slot !== null).length"
      @refresh="repository.load()"
      @import-delivery="deliveryFiles.importFile"
      @add-job="jobs.openCreate"
      @clear-filters="clearFilters"
    />
    <div v-if="repository.error.value" class="tracker-error-banner" role="alert">
      <span>{{ repository.error.value }}</span>
      <button type="button" @click="repository.load()">{{ $t('重试') }}</button>
    </div>
    <div v-if="repository.loading.value && catalogEmpty" class="repository-page-state">
      {{ $t('正在读取求职资产…') }}
    </div>
    <JobRepositoryEmptyState
      v-else-if="catalogEmpty"
      :variant="view"
      @open-chat="$emit('openChat')"
      @add-job="jobs.openCreate"
      @import-delivery="deliveryFiles.importFile"
    />
    <JobRepositoryEmptyState
      v-else-if="!listHasItems"
      :variant="allArchived ? 'archived' : 'filter'"
      :view="view"
      @show-archived="view === 'jobs' ? jobFilter = 'archived' : resumeFilter = 'archived'"
      @clear-filters="clearFilters"
    />
    <JobRepositoryMasterDetail
      v-else
      :view="view"
      :no-apply="noApply"
      :list-key="[query, jobFilter, sort].join('\n')"
      :jds="jds"
      :resumes="resumes"
      :all-resumes="snapshot.resumes"
      :delivery-files="deliveryFiles.filtered.value"
      :selected-jd="selectedJd"
      :selected-resume="selectedResume"
      :selected-delivery="deliveryFiles.selected.value"
      :selected-list-id="selectedListId"
      :delivery-busy="deliveryFiles.busy.value"
      :picking="view === 'jobs' && !noApply ? picking : undefined"
      :reasons="reasons"
      :tucked="view === 'jobs' && !query.trim() ? tucked : 0"
      :tucked-open="jobFilter === 'applied_without_text'"
      @show-tucked="jobFilter = $event ? 'applied_without_text' : ''"
      @apply-picked="applyPicked"
      @select-jd="selectJd"
      @select-resume="selectResume"
      @select-delivery-file="selectDeliveryFile"
      @back="detailOpen = false"
      @apply="$emit('apply', $event)"
      @agent="(action, id, title, company) => $emit('agent', action, id, title, company)"
      @record="(initial, asset) => $emit('record', initial, asset)"
      @tracker="(asset) => $emit('tracker', asset)"
      @open="(entry) => $emit('open', entry)"
      @resume-loop="(resume) => $emit('resumeLoop', resume)"
      @delivery="(file) => $emit('delivery', file)"
      @rename-delivery="deliveryFiles.rename"
      @remove-delivery="deliveryFiles.remove"
      @resume-from-jd="$emit('showAsset', 'resume', $event)"
      @jd-from-resume="$emit('showAsset', 'jd', $event)"
      @edit-jd="jobs.openEdit"
      @archive-jd="jobs.setArchived"
      @delete-jd="jobs.openDelete"
      @rename-resume="maintenance.openRename"
      @copy-resume="maintenance.copy"
      @archive-resume="maintenance.setArchived"
      @delete-resume="maintenance.openDelete"
    />
    <JobRepositoryDialogs :jobs="jobs" :resumes="maintenance" />
  </div>
</template>
