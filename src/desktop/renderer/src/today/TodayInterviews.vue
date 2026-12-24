<script setup lang="ts">
import { Bell, BellOff, Copy, Video } from "@lucide/vue";

import type { InterviewRound } from "@desktop/types";
import type { TodayInterview } from "../../../../tracker/today-agenda.js";
import { translateFormat } from "../i18n/locale";
import { interviewTimeLabel } from "../tracker/tracker-child-summary";
import { meetingLink, meetingNumber } from "./meeting-link";
import TodaySection from "./TodaySection.vue";
import { clockLabel, dayLabel, jobName, roundLabel, timeLabel, untilLabel } from "./today-text";

defineProps<{ items: TodayInterview[]; muted: ReadonlySet<string>; busyId?: string | undefined; now: number }>();
defineEmits<{
  open: [applicationId: string, interviewId: string];
  prepare: [applicationId: string, interviewId: string];
  join: [url: string];
  copy: [text: string];
  mute: [interview: InterviewRound, muted: boolean];
}>();

function place(interview: InterviewRound): string {
  const link = meetingLink(interview.locationOrLink);
  // Where a link leads is worth seeing before it is pressed; the rest of it is not.
  return link ? new URL(link).hostname : interview.locationOrLink ?? "";
}
const clash = (item: TodayInterview, now: number) => item.clash &&
  translateFormat("和{company}的面试（{time}）撞上了", {
    company: item.clash.application.companyName, time: timeLabel(item.clash.start, now),
  });
</script>

<template>
  <TodaySection v-if="items.length" :title="$t('接下来 7 天的面试')" :count="items.length">
    <li v-for="item in items" :key="item.interview.id" class="today-row today-interview">
      <div class="today-when" :title="interviewTimeLabel(item.interview)">
        <strong>{{ clockLabel(item.start) }}</strong><span>{{ dayLabel(item.start, now) }}</span>
      </div>
      <div class="today-copy">
        <button type="button" class="today-name" @click="$emit('open', item.application.id, item.interview.id)">
          {{ jobName(item.application) }}</button>
        <p>
          <b v-if="untilLabel(item.start, item.end, now)">{{ untilLabel(item.start, item.end, now) }}</b>
          <span>{{ roundLabel(item.interview) }}</span>
          <span v-if="item.interview.interviewer">{{ item.interview.interviewer }}</span>
          <span v-if="place(item.interview)">{{ place(item.interview) }}</span>
        </p>
        <p v-if="item.clash" class="today-warning">{{ clash(item, now) }}</p>
      </div>
      <div class="today-actions">
        <button v-if="meetingLink(item.interview.locationOrLink)" type="button" class="small-secondary-button"
          :title="meetingLink(item.interview.locationOrLink)" @click="$emit('join', meetingLink(item.interview.locationOrLink)!)">
          <Video :size="14" aria-hidden="true" />{{ $t('进入会议') }}</button>
        <button v-else-if="meetingNumber(item.interview.locationOrLink)" type="button" class="small-secondary-button"
          @click="$emit('copy', meetingNumber(item.interview.locationOrLink)!)">
          <Copy :size="14" aria-hidden="true" />{{ $t('复制会议号') }}</button>
        <button type="button" class="small-secondary-button"
          @click="$emit('prepare', item.application.id, item.interview.id)">{{ $t('准备面试') }}</button>
        <button type="button" class="today-icon" :disabled="busyId === item.interview.id"
          :aria-pressed="!muted.has(item.interview.id)" :aria-label="$t('面试前提醒我')"
          :title="$t(muted.has(item.interview.id) ? '提醒已关，点一下打开' : '面试前 1 天和 1 小时提醒，点一下关掉')"
          @click="$emit('mute', item.interview, !muted.has(item.interview.id))">
          <component :is="muted.has(item.interview.id) ? BellOff : Bell" :size="16" aria-hidden="true" /></button>
      </div>
    </li>
  </TodaySection>
</template>
