<script setup lang="ts">
import { ChevronLeft, ChevronRight } from "@lucide/vue";
import { computed, ref } from "vue";

import type { ApplicationRecord, InterviewRound, Reminder } from "@desktop/types";
import { deadlines, localDay, taskName, type Deadline } from "../../../../tracker/deadlines";
import { localeCode, translate, translateFormat } from "../i18n/locale";
import { dateFormat } from "../lib/date-format";
import { vRoving } from "../lib/roving-list";
import { applicationStage } from "../tracker/application-board";
import {
  buildApplicationCalendar,
  calendarReminders,
  calendarInterviews,
  CALENDAR_WEEKDAYS,
  initialCalendarAnchor,
  shiftCalendarMonth,
} from "../tracker/application-calendar";
import { STATUS_LABELS } from "../tracker/application-labels";
import { clockTime } from "../tracker/schedule-time";
import { trackerNow } from "../tracker/tracker-clock";
import ApplicationWeekAgenda from "./ApplicationWeekAgenda.vue";

const props = defineProps<{ applications: ApplicationRecord[]; interviews: InterviewRound[]; reminders: Reminder[] }>();
defineEmits<{ open: [application: ApplicationRecord] }>();

/** An interview without a time is not drawn; it only must not upset the order. */
const NO_TIME = "1970-01-01T00:00:00.000Z";
const shownInterviews = computed(() => calendarInterviews(props.applications, props.interviews, trackerNow.value)
  .sort((left, right) => Date.parse(left.scheduledAt ?? NO_TIME) - Date.parse(right.scheduledAt ?? NO_TIME)));
const shownReminders = computed(() => calendarReminders(props.applications, props.reminders)
  .sort((left, right) => Date.parse(left.remindAt) - Date.parse(right.remindAt)));
const shownDeadlines = computed(() => deadlines(props.applications, props.reminders));
const deadlineLabel = (item: Deadline): string => item.reminder
  ? translateFormat("截止：{task}", { task: taskName(item.reminder) }) : translate("Offer 最晚答复");
const anchor = ref(initialCalendarAnchor(props.applications, new Date(), [
  ...shownInterviews.value.map((item) => item.scheduledAt),
  ...shownReminders.value.map((item) => item.remindAt),
  ...shownDeadlines.value.map((item) => new Date(item.at).toISOString()),
]));
const calendar = computed(() => buildApplicationCalendar(anchor.value, props.applications));
// Grouped once: each of the 42 days searching all of them again made a busy month slow to open.
const interviewsOn = computed(() => byDay(shownInterviews.value, (item) => item.scheduledAt));
const remindersOn = computed(() => byDay(shownReminders.value, (item) => item.remindAt));
const applicationsById = computed(() => new Map(props.applications.map((item) => [item.id, item])));
function byDay<T>(items: readonly T[], at: (item: T) => string | null): Map<string, T[]> {
  const days = new Map<string, T[]>();
  for (const item of items) {
    const value = at(item);
    if (!value) continue;
    const key = dateKey(value);
    const day = days.get(key);
    if (day) day.push(item); else days.set(key, [item]);
  }
  return days;
}

function shift(offset: number): void {
  anchor.value = shiftCalendarMonth(anchor.value, offset);
}

function today(): void {
  anchor.value = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
}

function dateKey(value: string): string {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}
function application(id: string): ApplicationRecord | undefined {
  return applicationsById.value.get(id);
}
/** Company and role: two interviews on one day are often the same round. */
function subject(applicationId: string): string[] {
  const found = application(applicationId);
  return found ? [found.companyName, found.roleName] : [];
}
/** "12月8日星期二": the weekday stands in a row of its own, far from the day. */
function dayName(key: string): string {
  return dateFormat(localeCode(), { month: "long", day: "numeric", weekday: "long" }).format(new Date(`${key}T00:00:00`));
}
</script>

<template>
  <div class="tracker-schedule-view">
  <section class="tracker-calendar" :aria-label="$t('投递日历')">
    <header class="calendar-toolbar">
      <div>
        <strong role="heading" aria-level="2" aria-live="polite">{{ calendar.label }}</strong>
        <span>{{ $t('投递、面试与单次提醒') }}</span>
      </div>
      <nav :aria-label="$t('切换月份')">
        <button type="button" :aria-label="$t('上个月')" :title="$t('上个月')" @click="shift(-1)">
          <ChevronLeft :size="15" aria-hidden="true" />
        </button>
        <button type="button" @click="today">{{ $t('今天') }}</button>
        <button type="button" :aria-label="$t('下个月')" :title="$t('下个月')" @click="shift(1)">
          <ChevronRight :size="15" aria-hidden="true" />
        </button>
      </nav>
    </header>
    <div class="calendar-grid calendar-weekdays" aria-hidden="true">
      <span v-for="weekday in CALENDAR_WEEKDAYS" :key="weekday">{{ $t(weekday) }}</span>
    </div>
    <div v-roving="'.calendar-events > button'" class="calendar-grid calendar-days app-scrollbar">
      <div
        v-for="day in calendar.days"
        :key="day.dateKey"
        class="calendar-day"
        :class="{ outside: !day.inMonth, today: day.isToday }"
        role="group"
        :aria-label="dayName(day.dateKey)"
        :aria-current="day.isToday ? 'date' : undefined"
      >
        <time :datetime="day.dateKey">{{ day.dayNumber }}</time>
        <div class="calendar-events">
          <button
            v-for="application in day.applications"
            :key="application.id"
            type="button"
            :class="`stage-${applicationStage(application.status)}`"
            :title="[application.companyName, application.roleName, $t('投递日'), STATUS_LABELS[application.status]].join(' · ')"
            @click="$emit('open', application)"
          >
            <i aria-hidden="true" />
            <span>{{ application.companyName }}</span>
            <small>{{ $t('投递日') }}</small>
          </button>
          <button
            v-for="item in interviewsOn.get(day.dateKey) ?? []"
            :key="item.id"
            type="button"
            class="calendar-child-event interview"
            :title="[...subject(item.applicationId), $tf('第 {round} 轮面试', { round: item.roundNumber }), clockTime(item.scheduledAt!)].join(' · ')"
            @click="application(item.applicationId) && $emit('open', application(item.applicationId)!)"
          ><i aria-hidden="true" /><span>{{ subject(item.applicationId)[0] }} · {{ $tf('第 {round} 轮面试', { round: item.roundNumber }) }}</span><small>{{ clockTime(item.scheduledAt!) }}</small></button>
          <button
            v-for="item in remindersOn.get(day.dateKey) ?? []"
            :key="item.id"
            type="button"
            class="calendar-child-event reminder"
            :title="[item.title, ...subject(item.applicationId), clockTime(item.remindAt)].join(' · ')"
            @click="application(item.applicationId) && $emit('open', application(item.applicationId)!)"
          ><i aria-hidden="true" /><span>{{ item.title }}</span><small>{{ clockTime(item.remindAt) }}</small></button>
          <button
            v-for="item in shownDeadlines.filter(value => localDay(value.at) === day.dateKey)"
            :key="item.key"
            type="button"
            class="calendar-child-event reminder"
            :title="[deadlineLabel(item), ...subject(item.applicationId)].join(' · ')"
            @click="application(item.applicationId) && $emit('open', application(item.applicationId)!)"
          ><i aria-hidden="true" /><span>{{ deadlineLabel(item) }}</span><small>{{ subject(item.applicationId)[0] }}</small></button>
        </div>
      </div>
    </div>
  </section>
  <ApplicationWeekAgenda :applications="applications" :interviews="interviews" :reminders="reminders" @open="$emit('open', $event)" />
  </div>
</template>
