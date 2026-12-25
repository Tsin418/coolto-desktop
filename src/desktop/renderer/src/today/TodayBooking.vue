<script setup lang="ts">
import { ExternalLink } from "@lucide/vue";
import { ref } from "vue";

import type { InterviewRound, Reminder } from "@desktop/types";
import { interviewClashes } from "../../../../tracker/interview-clash.js";
import type { TodayReminder } from "../../../../tracker/today-agenda.js";
import { translateFormat } from "../i18n/locale";
import TodaySection from "./TodaySection.vue";
import { jobName, timeLabel } from "./today-text";

/** Interview times the user books on a page of the employer. The page opens only after a look at its address. */
const props = defineProps<{
  items: TodayReminder[]; interviews: readonly InterviewRound[]; busy: ReadonlySet<string>; now: number;
}>();
const emit = defineEmits<{
  open: [applicationId: string]; finish: [reminder: Reminder]; openLink: [url: string];
  book: [item: TodayReminder, at: string];
}>();

/** The row whose address is being asked about, or whose time is being filled in. */
const step = ref<{ id: string; as: "link" | "time" }>();
const at = ref("");

function start(id: string, as: "link" | "time"): void {
  step.value = { id, as };
  at.value = "";
}
function go(link: string): void {
  step.value = undefined;
  emit("openLink", link);
}
function siteOf(link: string): string {
  try { return new URL(link).hostname; } catch { return link; }
}
function clash(item: TodayReminder): string {
  if (!at.value) return "";
  const [found] = interviewClashes({
    scheduledAt: new Date(at.value).toISOString(), applicationId: item.application.id,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }, props.interviews);
  return found?.interview.scheduledAt
    ? translateFormat("和已记的面试时间很近（{time}）", { time: timeLabel(Date.parse(found.interview.scheduledAt), props.now) })
    : "";
}
function save(item: TodayReminder): void {
  if (!at.value) return;
  emit("book", item, at.value);
  // Taken back, the row returns closed.
  step.value = undefined;
}
</script>

<template>
  <TodaySection v-if="items.length" :title="$t('等你选面试时间')" :count="items.length" anchor="today-booking">
    <li v-for="item in items" :key="item.reminder.id" class="today-row" data-testid="today-booking">
      <div class="today-copy">
        <strong><button type="button" class="today-name" @click="emit('open', item.application.id)">
          {{ jobName(item.application) }}</button></strong>
        <p><b v-if="item.reminder.dueAt">{{ $tf('{time} 前约好', { time: timeLabel(item.due, now) }) }}</b>
          <span :title="item.reminder.link ?? ''">{{ siteOf(item.reminder.link!) }}</span></p>
      </div>
      <div class="today-actions">
        <button type="button" class="small-secondary-button" data-testid="booking-open" @click="start(item.reminder.id, 'link')">
          <ExternalLink :size="14" aria-hidden="true" />{{ $t('打开链接') }}</button>
        <button type="button" class="small-secondary-button" data-testid="booking-time" @click="start(item.reminder.id, 'time')">
          {{ $t('约好了，填时间') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busy.has(item.reminder.id)"
          @click="emit('finish', item.reminder)">{{ $t('完成') }}</button>
      </div>
      <div v-if="step?.id === item.reminder.id && step.as === 'link'" class="today-booking-more" role="group">
        <p>{{ $tf('打开 {site}？', { site: siteOf(item.reminder.link!) }) }}<span>{{ item.reminder.link }}</span></p>
        <button type="button" class="small-primary-button" data-testid="booking-go" @click="go(item.reminder.link!)">{{ $t('打开') }}</button>
        <button type="button" class="small-secondary-button" @click="step = undefined">{{ $t('取消') }}</button>
      </div>
      <form v-else-if="step?.id === item.reminder.id" class="today-booking-more" @submit.prevent="save(item)">
        <label>{{ $t('面试时间') }}
          <input v-model="at" type="datetime-local" max="9999-12-31T23:59" data-testid="booking-at"></label>
        <button type="submit" class="small-primary-button" data-testid="booking-save"
          :disabled="!at || busy.has(item.reminder.id)">{{ $t('存成面试') }}</button>
        <button type="button" class="small-secondary-button" @click="step = undefined">{{ $t('取消') }}</button>
        <p v-if="clash(item)" role="status">{{ clash(item) }}</p>
      </form>
    </li>
  </TodaySection>
</template>

<style scoped>
.today-booking-more { flex: 1 0 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; font-size: 12.5px; }
.today-booking-more p { flex: 1 0 100%; margin: 0; overflow-wrap: anywhere; }
.today-booking-more p span { display: block; color: var(--muted); font-size: 12px; }
.today-booking-more label { display: inline-flex; align-items: center; gap: 8px; }
</style>
