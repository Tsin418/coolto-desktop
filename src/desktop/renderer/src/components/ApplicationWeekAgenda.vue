<script setup lang="ts">
import { Bell, CalendarClock, Flag, ChevronLeft, ChevronRight, ExternalLink, TriangleAlert, Video } from "@lucide/vue";
import { computed, ref } from "vue";

import type { ApplicationRecord, InterviewRound, Reminder } from "@desktop/types";
import { taskName } from "../../../../tracker/deadlines";
import { meetingAccess } from "../../../../tracker/meeting-link";
import { desktopApi } from "../lib/desktop-api";
import { shortDate } from "../lib/short-date";
import { useInterviewClashes } from "../tracker/interview-clash-warnings";
import { clockTime, dayName } from "../tracker/schedule-time";
import { trackerNow } from "../tracker/tracker-clock";
import { INTERVIEW_TYPE_LABELS, linksToMeeting } from "../tracker/tracker-child-labels";
import { weekAgenda, weekAnchor } from "../tracker/week-agenda";

const props = defineProps<{ applications: ApplicationRecord[]; interviews: InterviewRound[]; reminders: Reminder[] }>();
defineEmits<{ open: [application: ApplicationRecord] }>();

const offset = ref(0);
const clashesOf = useInterviewClashes();
const start = computed(() => weekAnchor(trackerNow.value, offset.value));
const agenda = computed(() => weekAgenda(start.value, props.applications, props.interviews, props.reminders, trackerNow.value));
const range = computed(() => {
  const last = new Date(start.value);
  last.setDate(last.getDate() + 6);
  return `${shortDate(start.value.toISOString())} – ${shortDate(last.toISOString())}`;
});
</script>

<template>
  <section class="tracker-week" :aria-label="$t('一周日程')">
    <header class="calendar-toolbar">
      <div>
        <strong role="heading" aria-level="2">{{ offset ? $t('一周日程') : $t('本周日程') }}</strong>
        <span aria-live="polite">{{ range }}</span>
      </div>
      <nav :aria-label="$t('切换一周')">
        <button type="button" :aria-label="$t('上一周')" :title="$t('上一周')" @click="offset -= 1"><ChevronLeft :size="15" aria-hidden="true" /></button>
        <button v-if="offset" type="button" @click="offset = 0">{{ $t('本周') }}</button>
        <button type="button" :aria-label="$t('下一周')" :title="$t('下一周')" @click="offset += 1"><ChevronRight :size="15" aria-hidden="true" /></button>
      </nav>
    </header>
    <div class="tracker-week-list app-scrollbar">
      <p v-if="!agenda.length" class="tracker-child-empty">{{ $t('这一周没有面试和提醒。') }}</p>
      <section v-for="day in agenda" :key="day.dateKey">
        <h3>{{ dayName(day.items[0]!.at, trackerNow) }}</h3>
        <article v-for="item in day.items" :key="item.id" :class="{ past: item.end < trackerNow }">
          <button class="tracker-week-open" type="button" @click="$emit('open', item.application)">
            <time :datetime="item.at">{{ item.deadline?.kind === 'offer' ? $t('当天') : clockTime(item.at) }}</time>
            <component :is="item.interview ? CalendarClock : item.deadline ? Flag : Bell" :size="14" aria-hidden="true" />
            <span>
              <strong>{{ item.reminder ? item.reminder.title : item.deadline ? item.deadline.reminder
                ? $tf('截止：{task}', { task: taskName(item.deadline.reminder) }) : $t('Offer 最晚答复')
                : item.application.companyName }}</strong>
              <small>{{ item.interview
                ? `${$tf('第 {round} 轮', { round: item.interview.roundNumber })} · ${INTERVIEW_TYPE_LABELS[item.interview.interviewType]} · ${item.application.roleName}`
                : `${item.application.companyName} · ${item.application.roleName}` }}</small>
            </span>
          </button>
          <button v-if="item.interview && item.end >= trackerNow && meetingAccess(item.interview.locationOrLink).url"
            class="tracker-week-join" type="button"
            @click="desktopApi.shell.openExternal(meetingAccess(item.interview.locationOrLink).url!)">
            <component :is="linksToMeeting(item.interview.interviewType) ? Video : ExternalLink" :size="13" aria-hidden="true" />
            {{ linksToMeeting(item.interview.interviewType) ? $t('进入会议') : $t('打开链接') }}
          </button>
          <p v-for="clash in item.interview && item.end >= trackerNow ? clashesOf(item.interview) : []" :key="clash" class="interview-clash">
            <TriangleAlert :size="12" aria-hidden="true" />{{ clash }}
          </p>
        </article>
      </section>
    </div>
  </section>
</template>
