<script setup lang="ts">
import { computed } from "vue";

import type { InterviewRound } from "@desktop/types";
import { forgetCalendarFile, staleCalendarFile } from "../tracker/calendar-export";

const props = defineProps<{ item: InterviewRound }>();
/** Adds the event again: the file keeps its ID, so most calendars update the one they have. */
defineEmits<{ again: [] }>();

const stale = computed(() => staleCalendarFile(props.item));
</script>

<template>
  <p v-if="stale" class="calendar-stale" role="status">
    <span>{{ stale === 'moved' ? $t('时间或地点改过了，日历里可能还是旧的') : $t('这场已取消，请在日历应用里删掉它') }}</span>
    <button v-if="stale === 'moved'" type="button" @click="$emit('again')">{{ $t('重新加入日历') }}</button>
    <button type="button" @click="forgetCalendarFile(item.id)">{{ $t('知道了') }}</button>
  </p>
</template>

<style scoped>
.calendar-stale { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin: 4px 0 0;
  color: var(--warning); font-size: 12px; }
.calendar-stale button { padding: 0; border: 0; background: none; color: var(--text); font: inherit;
  text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
</style>
