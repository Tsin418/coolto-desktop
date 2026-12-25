<script setup lang="ts">
import { BellRing } from "@lucide/vue";
import { onMounted, shallowRef } from "vue";

import type { InterviewRound } from "@desktop/types";
import { translate } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { rememberCalendarFile } from "../tracker/calendar-export";
import { dismissReminderHint, interviewToHintAt } from "../tracker/reminder-hint";
import { useTrackerLiveRefresh } from "../tracker/use-tracker-live-refresh";
import { ipcErrorText } from "./ipc-error-text";

/** With the first interview saved: reminders need Coolto running, and the calendar does not. */
const emit = defineEmits<{ open: [applicationId: string, interviewId: string] }>();
const interview = shallowRef<InterviewRound>();
/** A calendar entry needs an end; a notice often names none. */
const lengthMissing = shallowRef(false);
const saved = shallowRef(false);
const failure = shallowRef<string>();

async function look(): Promise<void> {
  if (saved.value) return;
  const overview = await desktopApi.tracker.overview().catch(() => undefined);
  if (!overview) return;
  interview.value = interviewToHintAt(overview.interviews, Date.now());
  lengthMissing.value &&= !interview.value?.durationMinutes;
}
useTrackerLiveRefresh(look);
onMounted(look);

async function toCalendar(): Promise<void> {
  const item = interview.value!;
  failure.value = undefined;
  if (!item.durationMinutes) {
    lengthMissing.value = true;
    return;
  }
  try {
    const { outcome } = await desktopApi.calendar.saveInterviewFile({ applicationId: item.applicationId, interviewId: item.id });
    if (outcome !== "saved") return;
    rememberCalendarFile(item);
    dismissReminderHint();
    saved.value = true;
  } catch (cause: unknown) {
    failure.value = ipcErrorText(cause, translate("日历文件没有保存，请重试"));
  }
}
function fill(): void {
  const { applicationId, id } = interview.value!;
  close();
  emit("open", applicationId, id);
}
function close(): void {
  dismissReminderHint();
  interview.value = undefined;
}
</script>

<template>
  <section v-if="interview" class="profile-sync-banner shell-notice reminder-hint" role="status" data-testid="reminder-hint">
    <BellRing class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="profile-sync-banner-title">{{ failure ?? (saved ? $t('日历文件已保存。')
      : lengthMissing ? $t('先填上面试时长，才能存到日历。') : $t('面试记下了。Coolto 开着时才会提醒。')) }}</span>
    <button v-if="lengthMissing" class="profile-sync-banner-link" type="button" data-testid="reminder-hint-fill" @click="fill">{{ $t('去填') }}</button>
    <button v-else-if="!saved" class="profile-sync-banner-link" type="button" data-testid="reminder-hint-calendar" @click="toCalendar">{{ $t('存到日历') }}</button>
    <button class="profile-sync-banner-link" type="button" data-testid="reminder-hint-close" @click="close">{{ $t('知道了') }}</button>
  </section>
</template>
