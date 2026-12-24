<script setup lang="ts">
import { computed } from "vue";

import type { TodayDeadline, TodayJob } from "../../../../tracker/today-agenda.js";
import TodaySection from "./TodaySection.vue";
import { dayLabel, jobName } from "./today-text";

const SHOWN = 5;
const props = defineProps<{
  deadlines: TodayDeadline[];
  jobs: TodayJob[];
  now: number;
  /** Why each job stands where it does. */
  reasons?: ReadonlyMap<string, string> | undefined;
}>();
defineEmits<{ apply: [jdId: string]; applyMany: [jdIds: string[]]; open: [applicationId: string]; all: [] }>();

/** Those about to close are not applied for either, and are the first to go. */
const due = computed(() => props.deadlines.flatMap((item) => "job" in item ? [item.job.id] : []));
const queue = computed(() => [...due.value, ...props.jobs.map(({ id }) => id)]);
</script>

<template>
  <TodaySection v-if="deadlines.length" :title="$t('快到截止日期')" :count="deadlines.length">
    <template v-if="!jobs.length && due.length > 1" #action>
      <button type="button" class="small-secondary-button" @click="$emit('applyMany', queue)">{{ $tf('连续投递 {count} 个', { count: queue.length }) }}</button>
    </template>
    <li v-for="item in deadlines" :key="'job' in item ? item.job.id : item.application.id" class="today-row">
      <template v-if="'job' in item">
        <div class="today-copy"><strong>{{ item.job.title }}</strong>
          <p><b>{{ $tf('{day}截止投递', { day: dayLabel(item.at, now) }) }}</b><span v-if="item.job.company">{{ item.job.company }}</span></p></div>
        <div class="today-actions">
          <button type="button" class="small-secondary-button" @click="$emit('apply', item.job.id)">{{ $t('去投递') }}</button></div>
      </template>
      <template v-else>
        <div class="today-copy"><strong>{{ jobName(item.application) }}</strong>
          <p><b>{{ $tf('Offer {day}前要答复', { day: dayLabel(item.at, now) }) }}</b></p></div>
        <div class="today-actions">
          <button type="button" class="small-secondary-button" @click="$emit('open', item.application.id)">{{ $t('查看 Offer') }}</button></div>
      </template>
    </li>
  </TodaySection>
  <TodaySection v-if="jobs.length" :title="$t('还没投的岗位')" :count="jobs.length">
    <template v-if="queue.length > 1" #action>
      <button type="button" class="small-secondary-button" @click="$emit('applyMany', queue)">
        {{ $tf(due.length ? '连续投递 {count} 个（含快截止的）' : '连续投递 {count} 个', { count: queue.length }) }}
      </button>
    </template>
    <li v-for="job in jobs.slice(0, SHOWN)" :key="job.id" class="today-row">
      <div class="today-copy"><strong>{{ job.title }}</strong>
        <p><span v-if="job.company">{{ job.company }}</span>
          <span>{{ reasons?.get(job.id) ?? $tf('{day}存下', { day: dayLabel(Date.parse(job.createdAt), now) }) }}</span></p></div>
      <div class="today-actions">
        <button type="button" class="small-secondary-button" @click="$emit('apply', job.id)">{{ $t('去投递') }}</button></div>
    </li>
    <template #more>
      <div v-if="jobs.length > SHOWN" class="today-more">
        <button type="button" class="today-text-button" @click="$emit('all')">{{ $tf('查看全部 {count} 个', { count: jobs.length }) }}</button>
      </div>
    </template>
  </TodaySection>
</template>
