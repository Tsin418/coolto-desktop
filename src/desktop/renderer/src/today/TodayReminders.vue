<script setup lang="ts">
import type { Reminder } from "@desktop/types";
import type { TodayReminder } from "../../../../tracker/today-agenda.js";
import { translate } from "../i18n/locale";
import TodaySection from "./TodaySection.vue";
import { jobName, timeLabel } from "./today-text";

const props = defineProps<{ items: TodayReminder[]; busyId?: string | undefined; now: number }>();
const emit = defineEmits<{ open: [applicationId: string]; finish: [reminder: Reminder]; snooze: [reminder: Reminder, until: number, label: string] }>();

const HOUR = 3_600_000;
const MORNING = 9;

function later(reminder: Reminder): void {
  emit("snooze", reminder, Math.max(props.now, Date.parse(reminder.remindAt)) + HOUR, translate("1 小时后"));
}
function tomorrow(reminder: Reminder): void {
  const day = new Date(props.now);
  const at = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, MORNING).getTime();
  emit("snooze", reminder, at, timeLabel(at, props.now));
}
</script>

<template>
  <TodaySection v-if="items.length" :title="$t('提醒')" :count="items.length" anchor="today-reminders">
    <li v-for="item in items" :key="item.reminder.id" class="today-row">
      <div class="today-copy">
        <strong>{{ item.reminder.title }}</strong>
        <p><b v-if="item.late">{{ $t('已到时间') }}</b><span>{{ timeLabel(item.due, now) }}</span>
          <button type="button" class="today-name" @click="emit('open', item.application.id)">{{ jobName(item.application) }}</button></p>
      </div>
      <div class="today-actions">
        <button type="button" class="small-secondary-button" :disabled="busyId === item.reminder.id"
          @click="emit('finish', item.reminder)">{{ $t('完成') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busyId === item.reminder.id"
          @click="later(item.reminder)">{{ $t('推迟 1 小时') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busyId === item.reminder.id"
          @click="tomorrow(item.reminder)">{{ $t('明天再说') }}</button>
      </div>
    </li>
  </TodaySection>
</template>
