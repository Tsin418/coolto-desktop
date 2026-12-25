<script setup lang="ts">
import { nextTick, useTemplateRef, watch } from "vue";

import type { NoticeRoundOption, NoticeRoundPick } from "@desktop/types";
import { translate } from "../i18n/locale";
import { announce } from "../lib/announce";
import { INTERVIEW_TYPE_LABELS } from "../tracker/tracker-child-labels";
import { noticeTime } from "./notice-time";

/** Which interview a notice is about, where only the user can tell. */
const props = defineProps<{ pick: NoticeRoundPick; value: string; disabled: boolean }>();
defineEmits<{ pick: [value: string] }>();

const ASKS = {
  same_round: "记录里已经有面试，时间和这条通知不一样。是它改了时间，还是另外一场？",
  unsure: "认不出说的是哪一场面试，请选一下。",
  gone: "刚才选的那场面试已经删掉或结束了，请重新选一下。",
  old_time: "通知写的原来时间和记录的对不上。请对照原文选一下是哪一场。",
} as const;

const group = useTemplateRef<HTMLElement>("group");
// After pressing "保存" the user is told, and sees, why nothing was saved.
watch(() => props.pick.why, async (why) => {
  if (why !== "gone") return;
  announce(translate(ASKS.gone));
  await nextTick();
  group.value?.scrollIntoView?.({ block: "nearest" });
}, { immediate: true });

function title(option: NoticeRoundOption, canceled: boolean): string {
  if (option.value === "new") return "另外一场面试";
  return canceled ? "取消这一场" : "这一场改了时间";
}
</script>

<template>
  <fieldset ref="group" class="notice-pick" :disabled="disabled">
    <legend>{{ $t(ASKS[pick.why]) }}</legend>
    <p v-if="pick.older">{{ $t('这封邮件到达之后，记录的面试改过。它可能已经过时，请对照一下再选。') }}</p>
    <label v-for="option in pick.options" :key="option.value" :class="{ chosen: option.value === value }">
      <input type="radio" name="notice-round" :value="option.value" :checked="option.value === value"
        data-testid="notice-round" @change="$emit('pick', option.value)">
      <span>
        <strong>{{ $t(title(option, pick.canceled)) }}</strong>
        <span v-if="option.value !== 'new'">{{ option.companyName }} ·
          {{ $tf('第 {round} 轮', { round: option.round! }) }} · {{ INTERVIEW_TYPE_LABELS[option.interviewType!] }}</span>
        <span v-if="option.value === 'new'">{{ $t('原来记的保持不变，再加一场') }} <b>{{ noticeTime(option.to!) }}</b></span>
        <span v-else-if="option.from">{{ $t('原来') }}
          <s v-if="option.to || pick.canceled">{{ noticeTime(option.from) }}</s><template v-else>{{ noticeTime(option.from) }}</template>
          <template v-if="option.to"> → {{ $t('改为') }} <b>{{ noticeTime(option.to) }}</b></template></span>
        <span v-else>{{ $t('原来没有记时间') }}
          <template v-if="option.to"> → {{ $t('改为') }} <b>{{ noticeTime(option.to) }}</b></template></span>
      </span>
    </label>
  </fieldset>
</template>

<style scoped>
.notice-pick { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0; }
.notice-pick legend { margin-bottom: 8px; padding: 0; color: var(--text); font-weight: 600; font-size: .8125rem; }
.notice-pick p { margin: 0; color: var(--warning); font-size: .8125rem; }
.notice-result .notice-pick label { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px;
  border-radius: 10px; background: var(--surface); cursor: pointer; }
.notice-result .notice-pick label.chosen { background: var(--surface-hover, var(--surface)); }
.notice-pick input { flex: none; margin: 3px 0 0; accent-color: var(--text); }
.notice-pick label > span { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.notice-pick label strong, .notice-pick b { color: var(--text); }
.notice-pick b { font-weight: 700; }
</style>
