<script setup lang="ts">
import { X } from "@lucide/vue";

import type { TodayDone } from "./use-today-actions";

/** What was just done or did not work, with the way back. The page of today and the details share it. */
defineProps<{ done?: TodayDone | undefined; error?: string | undefined; nextLabel: string }>();
defineEmits<{ next: [applicationId: string]; wait: [applicationId: string, round: string]; undo: []; dismiss: [] }>();
</script>

<template>
  <div v-if="error || done" class="today-done" :role="error ? 'alert' : undefined">
    <p :class="{ 'today-failed': error }">{{ error ?? done?.text }}</p>
    <button v-if="!error && done?.next" type="button" class="today-text-button"
      @click="$emit('next', done.next)">{{ nextLabel }}</button>
    <button v-if="!error && done?.offer && done.round" type="button" class="today-text-button"
      @click="$emit('wait', done.offer, done.round)">{{ $t('等 Offer，7 天后提醒我') }}</button>
    <button v-if="done?.undo" type="button" class="today-text-button" @click="$emit('undo')">{{ $t('撤销') }}</button>
    <button type="button" class="today-icon" :aria-label="$t('关闭')" :title="$t('关闭')" @click="$emit('dismiss')">
      <X :size="15" aria-hidden="true" /></button>
  </div>
</template>
