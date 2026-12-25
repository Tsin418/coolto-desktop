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
const interview = shallowRef<InterviewRound>();
const saved = shallowRef(false);
const failure = shallowRef<string>();

async function look(): Promise<void> {
  if (saved.value) return;
  const overview = await desktopApi.tracker.overview().catch(() => undefined);
  if (overview) interview.value = interviewToHintAt(overview.interviews, Date.now());
}
useTrackerLiveRefresh(look);
onMounted(look);

async function toCalendar(): Promise<void> {
  const item = interview.value!;
  failure.value = undefined;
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
function close(): void {
  dismissReminderHint();
  interview.value = undefined;
}
</script>

<template>
  <section v-if="interview" class="profile-sync-banner shell-notice" role="status" data-testid="reminder-hint">
    <BellRing class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="profile-sync-banner-title">{{ failure ?? (saved ? $t('日历文件已保存。') : $t('面试记下了。Coolto 开着时才会提醒。')) }}</span>
    <button v-if="!saved" class="profile-sync-banner-link" type="button" data-testid="reminder-hint-calendar" @click="toCalendar">{{ $t('存到日历') }}</button>
    <button class="profile-sync-banner-link" type="button" data-testid="reminder-hint-close" @click="close">{{ $t('知道了') }}</button>
  </section>
</template>
