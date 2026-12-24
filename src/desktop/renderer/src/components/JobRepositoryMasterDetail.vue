<script setup lang="ts">
import { ref } from "vue";
import type {
  ApplicationCreateInput,
  DeliveryResumeFile,
  JobRepositoryJd,
  JobRepositoryResume,
  ResumeLibraryEntry,
} from "@desktop/types";
import { jdTrackerTarget, resumeTrackerTarget } from "../job-assets/job-repository-tracker-target";
import type { RepositoryView } from "../job-assets/job-repository-filter";
import { resumeSubject, type ResumeSubject } from "../job-assets/use-resume-maintenance";
import type { TrackerAssetTarget } from "../tracker/tracker-navigation";
import type { JobPicking } from "../job-assets/use-job-picking";
import JobPickBar from "./JobPickBar.vue";
import TuckedJobsNote from "./TuckedJobsNote.vue";
import JobRepositoryAssetList from "./JobRepositoryAssetList.vue";
import JobRepositoryJdDetail from "./JobRepositoryJdDetail.vue";
import JobRepositoryResumeDetail from "./JobRepositoryResumeDetail.vue";
import DeliveryResumeFileDetail from "./DeliveryResumeFileDetail.vue";

defineProps<{
  view: RepositoryView;
  jds: readonly JobRepositoryJd[];
  resumes: readonly JobRepositoryResume[];
  allResumes: readonly JobRepositoryResume[];
  deliveryFiles: readonly DeliveryResumeFile[];
  selectedJd: JobRepositoryJd | undefined;
  selectedResume: JobRepositoryResume | undefined;
  selectedDelivery: DeliveryResumeFile | undefined;
  selectedListId: string | undefined;
  deliveryBusy: boolean;
  noApply?: boolean | undefined;
  listKey?: string | undefined;
  /** Given where jobs can be ticked to apply for them one after another. */
  picking?: JobPicking | undefined;
  reasons?: ReadonlyMap<string, string> | undefined;
  /** Applied-for jobs without a description, and whether the list shows just those. */
  tucked?: number | undefined;
  tuckedOpen?: boolean | undefined;
}>();
const list = ref<InstanceType<typeof JobRepositoryAssetList>>();
const emit = defineEmits<{
  selectJd: [id: string];
  selectResume: [id: string];
  selectDeliveryFile: [id: string];
  apply: [jdId: string];
  applyPicked: [];
  showTucked: [open: boolean];
  agent: [action: "generate" | "match", jdId: string, title: string, company?: string | null];
  record: [initial: Partial<ApplicationCreateInput>, asset: TrackerAssetTarget];
  tracker: [asset: TrackerAssetTarget];
  open: [entry: ResumeLibraryEntry];
  resumeLoop: [resume: JobRepositoryResume];
  delivery: [file: DeliveryResumeFile];
  renameDelivery: [title: string, note: string];
  removeDelivery: [];
  back: [];
  resumeFromJd: [entryId: string];
  jdFromResume: [jdId: string];
  editJd: [jd: JobRepositoryJd];
  archiveJd: [jd: JobRepositoryJd, archived: boolean];
  deleteJd: [jd: JobRepositoryJd];
  renameResume: [resume: ResumeSubject];
  copyResume: [resume: ResumeSubject];
  archiveResume: [resume: ResumeSubject, archived: boolean];
  deleteResume: [resume: ResumeSubject];
}>();

function recordJd(jd: JobRepositoryJd): void {
  emit("record", {
    jdId: jd.id,
    companyName: jd.company ?? "",
    roleName: jd.targetRole ?? "",
  }, jdTrackerTarget(jd));
}

function recordResume(resume: JobRepositoryResume): void {
  const asset = resumeTrackerTarget(resume);
  if (!asset) return;
  emit("record", {
    resumeId: asset.id,
    jdId: resume.primaryJd.state === "linked" ? resume.primaryJd.id : null,
  }, asset);
}

function trackResume(resume: JobRepositoryResume): void {
  const asset = resumeTrackerTarget(resume);
  if (asset) emit("tracker", asset);
}
</script>

<template>
  <div class="repository-layout">
    <aside class="repository-list-pane app-scrollbar" @scroll.passive="list?.scrolled($event)">
      <JobPickBar v-if="picking" :picking="picking.on.value" :count="picking.chosen.value.length"
        @start="picking.start" @stop="picking.stop" @select-all="picking.selectAll" @apply="emit('applyPicked')" />
      <TuckedJobsNote v-if="tucked || tuckedOpen" :count="tucked ?? 0" :open="tuckedOpen ?? false"
        @show="emit('showTucked', $event)" />
      <JobRepositoryAssetList
        ref="list"
        :list-key="listKey"
        :picked="picking?.picked.value"
        :reasons="reasons"
        @pick="picking?.toggle($event)"
        :view="view"
        :jds="jds"
        :resumes="resumes"
        :delivery-resume-files="deliveryFiles"
        :selected-id="selectedListId"
        @select-jd="emit('selectJd', $event)"
        @select-resume="emit('selectResume', $event)"
        @select-delivery-file="emit('selectDeliveryFile', $event)"
      />
    </aside>
    <section class="repository-detail-pane">
      <JobRepositoryJdDetail
        v-if="view === 'jobs' && selectedJd"
        :jd="selectedJd"
        :resumes="allResumes"
        :no-apply="noApply"
        @back="emit('back')"
        @apply="emit('apply', selectedJd.id)"
        @generate="emit('agent', 'generate', selectedJd.id, selectedJd.title, selectedJd.company)"
        @match="emit('agent', 'match', selectedJd.id, selectedJd.title, selectedJd.company)"
        @record="recordJd(selectedJd)"
        @tracker="emit('tracker', jdTrackerTarget(selectedJd))"
        @resume="emit('resumeFromJd', $event)"
        @edit="emit('editJd', selectedJd)"
        @archive="emit('archiveJd', selectedJd, $event)"
        @delete="emit('deleteJd', selectedJd)"
      />
      <JobRepositoryResumeDetail
        v-else-if="view === 'resumes' && selectedResume"
        :resume="selectedResume"
        @back="emit('back')"
        @open="emit('open', $event)"
        @record="recordResume(selectedResume)"
        @tracker="trackResume(selectedResume)"
        @automate="emit('resumeLoop', selectedResume)"
        @jd="emit('jdFromResume', $event)"
        @rename="emit('renameResume', resumeSubject(selectedResume))"
        @copy="emit('copyResume', resumeSubject(selectedResume))"
        @archive="emit('archiveResume', resumeSubject(selectedResume), $event)"
        @delete="emit('deleteResume', resumeSubject(selectedResume))"
      />
      <DeliveryResumeFileDetail
        v-else-if="view === 'resumes' && selectedDelivery"
        :key="selectedDelivery.id"
        :file="selectedDelivery"
        :busy="deliveryBusy"
        @back="emit('back')"
        @use="emit('delivery', selectedDelivery)"
        @rename="(title, note) => emit('renameDelivery', title, note)"
        @delete="emit('removeDelivery')"
      />
    </section>
  </div>
</template>
