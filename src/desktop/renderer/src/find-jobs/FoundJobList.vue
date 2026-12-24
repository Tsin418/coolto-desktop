<script setup lang="ts">
import { computed } from "vue";

import type { FoundJobView } from "@desktop/types";
import { vRoving } from "../lib/roving-list";
import FoundJobRow from "./FoundJobRow.vue";

const props = defineProps<{
  jobs: readonly FoundJobView[];
  selectedId: string | undefined;
  picked: ReadonlySet<string>;
  label: string;
  /** Under the heading of the company its name would only repeat. */
  hideCompany?: boolean;
}>();
defineEmits<{ open: [job: FoundJobView]; pick: [id: string, on: boolean] }>();

/** Long lists open quickly in steps; the first ones are the best matches. */
const STEP = 60;
const shown = defineModel<number>("shown", { default: 60 });
const rows = computed(() => props.jobs.slice(0, shown.value));
</script>

<template>
  <ul v-roving="'.found-job-open'" class="found-job-list" :aria-label="label">
    <FoundJobRow v-for="job in rows" :key="job.id" :job="job" :active="job.id === selectedId" :picked="picked.has(job.id)"
      :hide-company="hideCompany" @open="$emit('open', job)" @pick="$emit('pick', job.id, $event)" />
  </ul>
  <button v-if="jobs.length > shown" class="secondary-button found-job-more" type="button" @click="shown += STEP">
    {{ $tf('再显示 {count} 个', { count: Math.min(STEP, jobs.length - shown) }) }}
  </button>
</template>
