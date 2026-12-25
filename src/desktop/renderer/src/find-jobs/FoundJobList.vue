<script setup lang="ts">
import { computed, ref } from "vue";

import type { FoundJobView } from "@desktop/types";
import { vRoving } from "../lib/roving-list";
import FoundJobRow from "./FoundJobRow.vue";
import { foldSameJobs } from "./same-jobs";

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
const groups = computed(() => foldSameJobs(props.jobs));
const rows = computed(() => groups.value.slice(0, shown.value));
/** Those whose other postings the user asked to see. */
const unfolded = ref(new Set<string>());
function unfold(id: string): void {
  const next = new Set(unfolded.value);
  if (!next.delete(id)) next.add(id);
  unfolded.value = next;
}
</script>

<template>
  <ul v-roving="'.found-job-row'" class="found-job-list" :aria-label="label">
    <template v-for="{ job, others } in rows" :key="job.id">
      <FoundJobRow :job="job" :active="job.id === selectedId" :picked="picked.has(job.id)"
        :hide-company="hideCompany" @open="$emit('open', job)" @pick="$emit('pick', job.id, $event)" />
      <li v-if="others.length" class="found-job-same">
        <button type="button" class="repository-link-action" :aria-expanded="unfolded.has(job.id)" @click="unfold(job.id)">
          {{ $tf('另有 {count} 条相同的', { count: others.length }) }}</button>
      </li>
      <template v-if="unfolded.has(job.id)">
        <FoundJobRow v-for="other in others" :key="other.id" :job="other" :active="other.id === selectedId" :picked="picked.has(other.id)"
          :hide-company="hideCompany" @open="$emit('open', other)" @pick="$emit('pick', other.id, $event)" />
      </template>
    </template>
  </ul>
  <button v-if="groups.length > shown" class="secondary-button found-job-more" type="button" @click="shown += STEP">
    {{ $tf('再显示 {count} 个', { count: Math.min(STEP, groups.length - shown) }) }}
  </button>
</template>
