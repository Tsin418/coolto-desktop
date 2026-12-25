<script setup lang="ts">
import { onBeforeUnmount, watch } from "vue";

import TodayDoneBar from "../today/TodayDoneBar.vue";
import { DONE_SHOWN_MS } from "../today/use-today-actions";
import { useNoticeUndo } from "./use-notice-undo";

/** The 撤销 of a saved notice on the page behind its dialog, in the look and time of the page of today. */
defineProps<{ chat: boolean }>();
defineEmits<{ open: [applicationId: string] }>();
const { bar, error, dialogs, takeBack, dismiss } = useNoticeUndo();

let timer: ReturnType<typeof setTimeout> | undefined;
watch([bar, dialogs, error], () => {
  clearTimeout(timer);
  if (!bar.value || bar.value.stays || dialogs.value || error.value) return;
  timer = setTimeout(dismiss, DONE_SHOWN_MS);
  (timer as unknown as { unref?(): void }).unref?.();
}, { immediate: true });
onBeforeUnmount(() => clearTimeout(timer));
</script>

<template>
  <TodayDoneBar v-if="!dialogs" class="notice-undo" :class="{ 'in-chat': chat }" :done="bar" :error="error"
    :next-label="$t('打开这条投递')" @next="$emit('open', $event); dismiss()" @undo="takeBack" @dismiss="dismiss" />
</template>

<style>
/* In the middle of the page like the bar of the page of today, not over the sidebar. */
.main-workspace:has(> .notice-undo) { position: relative; }
/* Above the message box of a chat, and clear of what the page shows at its bottom itself. */
.main-workspace > .notice-undo.in-chat { inset: 60px 0 auto; }
.main-workspace:has(.today-view .today-done, .tracker-view .today-done, .tracker-action-bar) > .notice-undo:not(.in-chat) { bottom: 76px; }
/* Beside the open details of an application, whose own buttons are at their foot. */
.main-workspace:has(.tracker-detail-panel) > .notice-undo:not(.in-chat) { z-index: 26; margin-left: 20px; max-width: max(260px, calc(100% - 470px)); }
.notice-undo p { white-space: normal; }
</style>
