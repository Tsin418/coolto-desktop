<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";

import type { AgentTaskLeadView, DesktopApi } from "@desktop/types";
import TaskLeadRow from "./TaskLeadRow.vue";
import { useTaskLeads } from "./use-task-leads";

const props = defineProps<{
  api: DesktopApi; taskId: string; leads: AgentTaskLeadView[]; refresh: () => Promise<void>;
}>();
const emit = defineEmits<{ openPage: [url: string]; openJob: [jdId: string]; apply: [jdId: string] }>();

/** A company can list a thousand jobs, so they come in steps; the best matches are first. */
const FIRST = 10;
const STEP = 50;
const limit = shallowRef(FIRST);
const actions = useTaskLeads(props.api, { taskId: () => props.taskId, changed: props.refresh });
watch(() => props.taskId, () => { limit.value = FIRST; actions.clear(); });

const wanted = computed(() => props.leads.filter((lead) => !lead.dismissed));
const dismissed = computed(() => props.leads.filter((lead) => lead.dismissed));
/** "None fits" is only true once somebody looked. */
const scored = computed(() => wanted.value.some((lead) => lead.score !== null));
const matched = computed(() => wanted.value.filter((lead) => lead.shortlisted).length);
const shown = computed(() => wanted.value.slice(0, limit.value));
const more = computed(() => Math.min(STEP, wanted.value.length - shown.value.length));

/** Applying starts from a saved job, so an unsaved one is saved on the way. */
async function apply(lead: AgentTaskLeadView): Promise<void> {
  const jdId = await actions.save(lead.id);
  if (jdId) emit("apply", jdId);
}

/** Saving again finds the saved job, or makes a new one when the user has deleted it since. */
async function openJob(lead: AgentTaskLeadView): Promise<void> {
  const jdId = await actions.save(lead.id);
  if (jdId) emit("openJob", jdId);
}
</script>

<template>
  <section class="task-leads" :aria-label="$t('找到的岗位')">
    <header>
      <h2>{{ $t('找到的岗位') }}</h2>
      <span>{{ scored ? $tf('{count} 个，{matched} 个合适', { count: wanted.length, matched }) : $tf('{count} 个岗位', { count: wanted.length }) }}</span>
    </header>
    <p v-if="actions.error.value" class="form-error" role="alert">{{ actions.error.value }}</p>
    <p v-else-if="actions.notice.value" class="lead-notice" role="status">{{ $t(actions.notice.value) }}</p>
    <ul>
      <TaskLeadRow v-for="lead in shown" :key="lead.id" :lead="lead" :busy="actions.busyId.value === lead.id"
        @open-page="emit('openPage', lead.targetUrl)" @save="actions.save(lead.id)" @open-job="openJob(lead)"
        @apply="apply(lead)" @dismiss="actions.dismiss(lead.id, true)" />
    </ul>
    <button v-if="more > 0" class="small-secondary-button" type="button" @click="limit += STEP">
      {{ $tf('再显示 {count} 个', { count: more }) }}</button>
    <details v-if="dismissed.length">
      <summary>{{ $tf('不感兴趣的 {count} 个', { count: dismissed.length }) }}</summary>
      <ul>
        <TaskLeadRow v-for="lead in dismissed" :key="lead.id" :lead="lead" :busy="actions.busyId.value === lead.id"
          @open-page="emit('openPage', lead.targetUrl)" @restore="actions.dismiss(lead.id, false)" />
      </ul>
    </details>
  </section>
</template>

<style scoped>
.task-leads { display: grid; gap: 8px; justify-items: start; }
.task-leads > * { min-width: 0; }
.task-leads header { display: flex; justify-content: space-between; align-items: baseline; width: 100%; }
.task-leads h2 { margin: 0; font-size: 14px; } .task-leads header span { color: var(--muted); font-size: 12px; }
.task-leads ul { display: grid; width: 100%; margin: 0; padding: 0; list-style: none; }
.lead-notice { margin: 0; color: var(--text-soft); font-size: 13px; }
.task-leads details { width: 100%; }
.task-leads summary { width: fit-content; color: var(--text-soft); font-size: 13px; cursor: pointer; }
.task-leads summary:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; border-radius: 4px; }
</style>
