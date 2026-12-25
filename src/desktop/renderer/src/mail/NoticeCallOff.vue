<script setup lang="ts">
import type { NoticeCallOff } from "@desktop/types";
import { INTERVIEW_TYPE_LABELS } from "../tracker/tracker-child-labels";
import { noticeTime } from "./notice-time";

/** The notice calls an interview off and arranges another: the old one goes unless the user unticks it. */
defineProps<{ off: NoticeCallOff; disabled: boolean }>();
defineEmits<{ cancel: [value: string] }>();
</script>

<template>
  <label v-if="off.why === 'only'" class="notice-off">
    <input type="checkbox" :checked="off.value !== 'none'" :disabled="disabled" data-testid="notice-call-off"
      @change="$emit('cancel', ($event.target as HTMLInputElement).checked ? off.options[0]!.id : 'none')">
    <span><strong>{{ $t('同时把原来的面试标为取消') }}</strong>
      <span>{{ $tf('第 {round} 轮', { round: off.options[0]!.round }) }} · {{ INTERVIEW_TYPE_LABELS[off.options[0]!.interviewType] }}
        <template v-if="off.options[0]!.at"> · {{ noticeTime(off.options[0]!.at) }}</template></span></span>
  </label>
  <fieldset v-else class="notice-off-pick" :disabled="disabled">
    <legend>{{ $t(off.why === 'unsure' ? '对方取消了哪一场面试？' : '取消通知写的时间和记录的对不上。取消的是哪一场？') }}</legend>
    <label v-for="option in off.options" :key="option.id" class="notice-off">
      <input type="radio" name="notice-off" :checked="off.value === option.id" data-testid="notice-call-off"
        @change="$emit('cancel', option.id)">
      <span>{{ $tf('第 {round} 轮', { round: option.round }) }} · {{ INTERVIEW_TYPE_LABELS[option.interviewType] }}
        <template v-if="option.at"> · {{ noticeTime(option.at) }}</template></span>
    </label>
    <label class="notice-off">
      <input type="radio" name="notice-off" :checked="off.value === 'none'" data-testid="notice-call-off-none"
        @change="$emit('cancel', 'none')">
      <span>{{ $t('都不取消') }}</span>
    </label>
  </fieldset>
</template>

<style scoped>
.notice-off-pick { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0; }
.notice-off-pick legend { margin-bottom: 8px; padding: 0; color: var(--text); font-weight: 600; font-size: .8125rem; }
.notice-result label.notice-off { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px;
  border-radius: 10px; background: var(--surface); color: var(--text-soft); cursor: pointer; }
.notice-off input { flex: none; margin: 3px 0 0; accent-color: var(--text); }
.notice-off > span { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.notice-off strong { color: var(--text); }
</style>
