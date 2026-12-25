<script setup lang="ts">
import type { TodayAgenda } from "../../../../tracker/today-agenda.js";
import { jobName, roundLabel, timeLabel } from "./today-text";

defineProps<{ later: NonNullable<TodayAgenda["later"]>; now: number }>();
defineEmits<{ open: [applicationId: string, interviewId: string] }>();
</script>

<template>
  <p class="today-later">
    <span>{{ $t('更晚的面试') }}</span>
    <button type="button" class="today-name" @click="$emit('open', later.application.id, later.interview.id)">
      {{ [timeLabel(later.start, now), jobName(later.application), roundLabel(later.interview)].join(' · ') }}</button>
  </p>
</template>
