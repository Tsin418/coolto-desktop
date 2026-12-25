<script setup lang="ts">
import { Bell, BellOff } from "@lucide/vue";
import { computed } from "vue";

import type { Reminder } from "@desktop/types";
import { taskName } from "../../../../tracker/deadlines.js";
import type { TodayDeadline, TodayJob } from "../../../../tracker/today-agenda.js";
import { openReply } from "../reply/open-reply";
import AddCompanyButton from "../components/AddCompanyButton.vue";
import TodaySection from "./TodaySection.vue";
import { clockLabel, dayLabel, jobName } from "./today-text";

/** What closes within a week. It stands above the long lists: missing one of these cannot be made up. */
const props = defineProps<{
  deadlines: TodayDeadline[];
  /** Saved jobs not about to close; without any, the queue starts from here. */
  jobs: TodayJob[];
  now: number;
  muted: ReadonlySet<string>;
  busy: ReadonlySet<string>;
}>();
defineEmits<{
  apply: [jdId: string]; applyMany: [jdIds: string[]]; open: [applicationId: string];
  finish: [reminder: Reminder]; mute: [key: string, muted: boolean];
}>();

const due = computed(() => props.deadlines.flatMap((item) => "job" in item ? [item.job.id] : []));
</script>

<template>
  <TodaySection v-if="deadlines.length" :title="$t('快到截止日期')" :count="deadlines.length">
    <template v-if="!jobs.length && due.length > 1" #action>
      <button type="button" class="small-secondary-button" @click="$emit('applyMany', due)">{{ $tf('连续投递 {count} 个', { count: due.length }) }}</button>
    </template>
    <li v-for="item in deadlines" :key="'job' in item ? item.job.id : item.deadline.key" class="today-row">
      <template v-if="'job' in item">
        <div class="today-copy"><strong>{{ item.job.title }}</strong>
          <p><b>{{ $tf('{day}截止投递', { day: dayLabel(item.at, now) }) }}</b><span v-if="item.job.company">{{ item.job.company }}</span><span v-else-if="item.job.hint">{{ item.job.hint }}</span></p></div>
        <div class="today-actions">
          <AddCompanyButton v-if="!item.job.company" :jd-id="item.job.id" :title="item.job.title" />
          <button type="button" class="small-secondary-button" @click="$emit('apply', item.job.id)">{{ $t('去投递') }}</button></div>
      </template>
      <template v-else>
        <div class="today-copy">
          <strong>{{ item.deadline.reminder ? taskName(item.deadline.reminder) : jobName(item.application) }}</strong>
          <p v-if="item.deadline.reminder">
            <b>{{ $tf('{day}截止', { day: `${dayLabel(item.at, now)} ${clockLabel(item.at)}` }) }}</b>
            <button type="button" class="today-name" @click="$emit('open', item.application.id)">{{ jobName(item.application) }}</button></p>
          <p v-else><b>{{ $tf('Offer {day}前要答复', { day: dayLabel(item.at, now) }) }}</b></p>
        </div>
        <div class="today-actions">
          <button v-if="item.application.status === 'offer'" type="button" class="small-secondary-button" data-testid="deadline-reply"
            @click="openReply({ applicationId: item.application.id })">{{ $t('写回复') }}</button>
          <button v-if="item.deadline.reminder" type="button" class="small-secondary-button"
            :disabled="busy.has(item.deadline.reminder.id)" @click="$emit('finish', item.deadline.reminder)">{{ $t('完成') }}</button>
          <button v-else type="button" class="small-secondary-button" @click="$emit('open', item.application.id)">{{ $t('查看 Offer') }}</button>
          <button type="button" class="today-icon" :disabled="busy.has(item.deadline.key)"
            :aria-pressed="!muted.has(item.deadline.key)" :aria-label="$t('截止前提醒我')"
            :title="$t(muted.has(item.deadline.key) ? '提醒已关，点一下打开' : '截止前 1 天和当天早上提醒，点一下关掉')"
            @click="$emit('mute', item.deadline.key, !muted.has(item.deadline.key))">
            <component :is="muted.has(item.deadline.key) ? BellOff : Bell" :size="16" aria-hidden="true" /></button>
        </div>
      </template>
    </li>
  </TodaySection>
</template>
