<script setup lang="ts">
import { Bell, BellOff, Copy, MessageSquareReply, Video } from "@lucide/vue";
import { computed } from "vue";

import type { InterviewRound } from "@desktop/types";
import { meetingAccess } from "../../../../tracker/meeting-link.js";
import type { TodayAgenda, TodayInterview } from "../../../../tracker/today-agenda.js";
import { translateFormat } from "../i18n/locale";
import { openReply } from "../reply/open-reply";
import { staleCalendarFile } from "../tracker/calendar-export";
import { interviewTimeLabel } from "../tracker/tracker-child-summary";
import TodayLater from "./TodayLater.vue";
import TodaySection from "./TodaySection.vue";
import { clockLabel, dayLabel, jobName, roundLabel, timeLabel, untilLabel } from "./today-text";

const props = defineProps<{
  items: TodayInterview[]; later?: TodayAgenda["later"] | undefined; muted: ReadonlySet<string>; busy: ReadonlySet<string>; now: number;
  /** No model is connected: there is nobody to prepare with. */
  byHand?: boolean;
}>();
defineEmits<{
  open: [applicationId: string, interviewId: string];
  prepare: [applicationId: string, interviewId: string];
  join: [url: string];
  copy: [text: string];
  mute: [interview: InterviewRound, muted: boolean];
}>();

const LINK = /https?:\/\/[^\s<>"'，。；、）)】\]]+/giu;
/** Where a link leads is worth seeing before it is pressed; the rest of it is not. */
function siteOf(link: string): string {
  try { return new URL(link).hostname; } catch { return link; }
}
const rows = computed(() => props.items.map((item) => {
  const place = item.interview.locationOrLink ?? "";
  const { url, code } = meetingAccess(place);
  // Somewhere to go to: the address is what gets typed into a map.
  const address = item.interview.interviewType === "onsite" && !url && !code ? place.trim() : "";
  return { ...item, url, code, address, place: place.replace(LINK, siteOf) };
}));
const clash = (item: TodayInterview, now: number) => item.clash &&
  translateFormat(item.clash.overlaps ? "和{company}的面试时间重叠（{time}）" : "和{company}的面试间隔不到 30 分钟（{time}）", {
    company: item.clash.application.companyName, time: timeLabel(item.clash.start, now),
  });
</script>

<template>
  <TodaySection v-if="items.length" :title="$t('接下来 7 天的面试')" :count="items.length">
    <li v-for="item in rows" :key="item.interview.id" class="today-row today-interview">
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
          <span v-if="item.place" class="today-place" :title="item.interview.locationOrLink ?? ''">{{ item.place }}</span>
        </p>
        <p v-if="item.clash" class="today-warning">{{ clash(item, now) }}</p>
        <p v-if="staleCalendarFile(item.interview)" class="today-warning">{{ $t('时间或地点改过了，日历里可能还是旧的') }}</p>
      </div>
      <div class="today-actions">
        <button v-if="item.url" type="button" class="small-secondary-button" :title="item.url"
          @click="$emit('join', item.url)"><Video :size="14" aria-hidden="true" />{{ $t('进入会议') }}</button>
        <button v-else-if="item.code" type="button" class="small-secondary-button" @click="$emit('copy', item.code)">
          <Copy :size="14" aria-hidden="true" />{{ $tf('复制会议号 {code}', { code: item.code }) }}</button>
        <button v-else-if="item.address" type="button" class="small-secondary-button" @click="$emit('copy', item.address)">
          <Copy :size="14" aria-hidden="true" />{{ $t('复制地址') }}</button>
        <button v-if="!byHand" type="button" class="small-secondary-button"
          @click="$emit('prepare', item.application.id, item.interview.id)">
          {{ item.interview.interviewType === 'assessment' ? $t('准备笔试') : $t('准备面试') }}</button>
        <button type="button" class="small-secondary-button" data-testid="today-reply"
          @click="openReply({ applicationId: item.application.id, interviewId: item.interview.id })">
          <MessageSquareReply :size="14" aria-hidden="true" />{{ $t('写回复') }}</button>
        <button type="button" class="today-icon" :disabled="busy.has(item.interview.id)"
          :aria-pressed="!muted.has(item.interview.id)" :aria-label="$t('面试前提醒我')"
          :title="$t(muted.has(item.interview.id) ? '提醒已关，点一下打开' : '面试前 1 天和 1 小时提醒，点一下关掉')"
          @click="$emit('mute', item.interview, !muted.has(item.interview.id))">
          <component :is="muted.has(item.interview.id) ? BellOff : Bell" :size="16" aria-hidden="true" /></button>
      </div>
    </li>
    <template v-if="later" #more>
      <TodayLater :later="later" :now="now" @open="(id, interview) => $emit('open', id, interview)" />
    </template>
  </TodaySection>
  <TodayLater v-else-if="later" :later="later" :now="now" @open="(id, interview) => $emit('open', id, interview)" />
</template>
