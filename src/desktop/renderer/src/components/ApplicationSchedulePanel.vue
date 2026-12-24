<script setup lang="ts">
import { Bell, CalendarClock, Pencil, Plus, Trash2 } from "@lucide/vue";
import type { InterviewRound, Reminder } from "@desktop/types";
import { REMINDER_STATUS_LABELS } from "../tracker/tracker-child-labels";
import { dayTime } from "../tracker/schedule-time";
import TodayDoneBar from "../today/TodayDoneBar.vue";
import { useInterviewOutcomes } from "../tracker/interview-outcomes";
import InterviewItem from "./InterviewItem.vue";

defineProps<{ interviews: InterviewRound[]; reminders: Reminder[]; busy?: boolean; focusInterviewId?: string | undefined; calendarSupported?: boolean; calendarBusyId?: string | undefined; calendarMessage?: string | undefined; notice?: string | undefined }>();
const outcomes = useInterviewOutcomes();
defineEmits<{
  addInterview: []; editInterview: [value: InterviewRound];
  addReminder: []; editReminder: [value: Reminder];
  remove: [kind: "interview" | "reminder", id: string];
  syncInterview: [value: InterviewRound];
  calendarFile: [action: "open" | "save", value: InterviewRound];
}>();
</script>

<template>
  <div class="tracker-child-sections">
    <section class="tracker-child-section">
      <header><div><CalendarClock :size="16" aria-hidden="true" /><strong>{{ $t('面试') }}</strong><span>{{ interviews.length }}</span></div><button type="button" :disabled="busy" @click="$emit('addInterview')"><Plus :size="14" />{{ $t('安排面试') }}</button></header>
      <div v-if="interviews.length" class="tracker-child-list">
        <InterviewItem v-for="item in interviews" :key="item.id" :item="item" :busy="busy"
          :focused="item.id === focusInterviewId" :calendar-supported="calendarSupported" :calendar-busy-id="calendarBusyId"
          @edit="$emit('editInterview', item)" @remove="$emit('remove', 'interview', item.id)"
          @sync="$emit('syncInterview', item)" @file="$emit('calendarFile', $event, item)" />
      </div>
      <p v-else class="tracker-child-empty">{{ $t('尚未安排面试。') }}</p>
      <TodayDoneBar v-if="outcomes" :done="outcomes.done.value" :error="outcomes.error.value" :next-label="$t('记下一轮')"
        @next="outcomes.next($event)" @wait="outcomes.awaitOffer" @undo="outcomes.undo()" @dismiss="outcomes.dismiss()" />
      <p v-if="notice" class="tracker-child-empty" role="status">{{ notice }}</p>
      <p v-if="calendarMessage" class="tracker-child-empty" role="status">{{ $t(calendarMessage) }}</p>
    </section>
    <section class="tracker-child-section">
      <header><div><Bell :size="16" aria-hidden="true" /><strong>{{ $t('提醒') }}</strong><span>{{ reminders.length }}</span></div><button type="button" :disabled="busy" @click="$emit('addReminder')"><Plus :size="14" />{{ $t('添加提醒') }}</button></header>
      <div v-if="reminders.length" class="tracker-child-list">
        <article v-for="item in reminders" :key="item.id" class="tracker-child-item" :class="{ overdue: item.status === 'scheduled' && Date.parse(item.remindAt) < Date.now() }">
          <div><strong>{{ item.title }}</strong><span>{{ REMINDER_STATUS_LABELS[item.status] }} · {{ dayTime(item.remindAt) }}</span><small v-if="item.status === 'scheduled' && Date.parse(item.remindAt) < Date.now()">{{ $t('已错过') }}</small></div>
          <nav><button type="button" :aria-label="$t('修改提醒')" :title="$t('修改提醒')" @click="$emit('editReminder', item)"><Pencil :size="14" /></button><button type="button" :aria-label="$t('删除提醒')" :title="$t('删除提醒')" @click="$emit('remove', 'reminder', item.id)"><Trash2 :size="14" /></button></nav>
        </article>
      </div>
      <p v-else class="tracker-child-empty">{{ $t('尚未设置提醒。') }}</p>
    </section>
  </div>
</template>
