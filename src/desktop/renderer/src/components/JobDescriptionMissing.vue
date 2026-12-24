<script setup lang="ts">
import { FilePen } from "@lucide/vue";

import { useJdMaintenance } from "../job-assets/use-jd-maintenance";
import { desktopApi } from "../lib/desktop-api";
import JobRepositoryJdDialog from "./JobRepositoryJdDialog.vue";

/** Said before matching or writing is asked for: both read the description, and this job has none. */
const props = defineProps<{ jdId: string }>();
const emit = defineEmits<{ saved: [] }>();

const jobs = useJdMaintenance({ load: async () => undefined, show: () => emit("saved"), setError: () => undefined });
const { editing, proposal, busy, error } = jobs;

async function edit(): Promise<void> {
  const jd = (await desktopApi.jobAssets.get()).jds.find(({ id }) => id === props.jdId);
  if (jd) jobs.openEdit(jd);
}
</script>

<template>
  <div class="job-description-missing" data-testid="job-description-missing">
    <span>{{ $t('还没有岗位描述，补上后才能匹配经历、写岗位简历。') }}</span>
    <button class="small-secondary-button icon-label" type="button" @click="edit">
      <FilePen :size="13" :stroke-width="1.8" aria-hidden="true" />{{ $t('补上岗位描述') }}
    </button>
    <Teleport to="body">
      <JobRepositoryJdDialog
        v-if="editing" :jd="editing.jd" :proposal="proposal" :busy="busy" :error="error"
        @close="jobs.close" @save="jobs.save" @confirm="jobs.confirm" @back="jobs.back" @existing="jobs.openExisting"
      />
    </Teleport>
  </div>
</template>
