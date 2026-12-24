<script setup lang="ts">
import type { useJdMaintenance } from "../job-assets/use-jd-maintenance";
import type { useResumeMaintenance } from "../job-assets/use-resume-maintenance";
import JobRepositoryJdDeleteDialog from "./JobRepositoryJdDeleteDialog.vue";
import JobRepositoryJdDialog from "./JobRepositoryJdDialog.vue";
import ResumeMaintenanceDialog from "./ResumeMaintenanceDialog.vue";

defineProps<{
  jobs: ReturnType<typeof useJdMaintenance>;
  resumes: ReturnType<typeof useResumeMaintenance>;
}>();
</script>

<template>
  <JobRepositoryJdDialog
    v-if="jobs.editing.value"
    :key="jobs.editing.value.parts?.length ?? 0"
    :jd="jobs.editing.value.jd"
    :parts="jobs.editing.value.parts"
    :proposal="jobs.proposal.value"
    :busy="jobs.busy.value"
    :error="jobs.error.value"
    @close="jobs.close"
    @save="jobs.save"
    @confirm="jobs.confirm"
    @back="jobs.back"
    @existing="jobs.openExisting"
    @listed="jobs.reload"
  />
  <JobRepositoryJdDeleteDialog
    v-if="jobs.deleting.value"
    :jd="jobs.deleting.value"
    :busy="jobs.busy.value"
    :error="jobs.error.value"
    @close="jobs.close"
    @confirm="jobs.remove"
    @archive="jobs.setArchived(jobs.deleting.value!, true)"
  />
  <ResumeMaintenanceDialog
    v-if="resumes.dialog.value"
    v-bind="resumes.dialog.value"
    :busy="resumes.busy.value"
    :error="resumes.error.value"
    @close="resumes.close"
    @rename="resumes.rename"
    @delete="resumes.remove"
    @archive="resumes.setArchived(resumes.dialog.value!.subject, true)"
  />
</template>
