<script setup lang="ts">
import { computed } from "vue";

import AddCompanyButton from "../components/AddCompanyButton.vue";
import type { TodayDeadline, TodayJob } from "../../../../tracker/today-agenda.js";
import TodaySection from "./TodaySection.vue";
import { dayLabel } from "./today-text";

const SHOWN = 5;
const props = defineProps<{
  deadlines: TodayDeadline[];
  jobs: TodayJob[];
  now: number;
  /** Why each job stands where it does. */
  reasons?: ReadonlyMap<string, string> | undefined;
}>();
defineEmits<{ apply: [jdId: string]; applyMany: [jdIds: string[]]; all: [] }>();

/** Those about to close are not applied for either, and are the first to go. */
const due = computed(() => props.deadlines.flatMap((item) => "job" in item ? [item.job.id] : []));
const queue = computed(() => [...due.value, ...props.jobs.map(({ id }) => id)]);
</script>

<template>
  <TodaySection v-if="jobs.length" :title="$t('还没投的岗位')" :count="jobs.length">
    <template v-if="queue.length > 1" #action>
      <button type="button" class="small-secondary-button" @click="$emit('applyMany', queue)">
        {{ $tf(due.length ? '连续投递 {count} 个（含快截止的）' : '连续投递 {count} 个', { count: queue.length }) }}
      </button>
    </template>
    <li v-for="job in jobs.slice(0, SHOWN)" :key="job.id" class="today-row">
      <div class="today-copy"><strong>{{ job.title }}</strong>
        <p><span v-if="job.company">{{ job.company }}</span>
          <span v-else-if="job.hint">{{ job.hint }}</span>
          <span>{{ reasons?.get(job.id) ?? $tf('{day}存下', { day: dayLabel(Date.parse(job.createdAt), now) }) }}</span></p></div>
      <div class="today-actions">
        <AddCompanyButton v-if="!job.company" :jd-id="job.id" :title="job.title" />
        <button type="button" class="small-secondary-button" @click="$emit('apply', job.id)">{{ $t('去投递') }}</button></div>
    </li>
    <template #more>
      <div v-if="jobs.length > SHOWN" class="today-more">
        <button type="button" class="today-text-button" @click="$emit('all')">{{ $tf('查看全部 {count} 个', { count: jobs.length }) }}</button>
      </div>
    </template>
  </TodaySection>
</template>
