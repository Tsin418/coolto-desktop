<script setup lang="ts">
import { nextTick, shallowRef, useTemplateRef } from "vue";

import type { TodayResult } from "../../../../tracker/today-agenda.js";
import TodaySection from "./TodaySection.vue";
import { jobName, roundLabel, timeLabel } from "./today-text";
import type { InterviewOutcome } from "./use-today-actions";

const props = defineProps<{
  items: TodayResult[]; busyId?: string | undefined; now: number;
  /** Answers whether the text was saved; the field stays open with it otherwise. */
  save: (item: TodayResult, content: string) => Promise<boolean>;
}>();
defineEmits<{ open: [applicationId: string, interviewId: string]; finish: [item: TodayResult, outcome: InterviewOutcome] }>();

const writing = shallowRef<string>();
const content = shallowRef("");
const field = useTemplateRef<HTMLTextAreaElement[]>("field");

async function write(item: TodayResult): Promise<void> {
  if (writing.value !== item.interview.id) content.value = "";
  writing.value = item.interview.id;
  await nextTick();
  field.value?.[0]?.focus();
}
async function save(item: TodayResult): Promise<void> {
  if (content.value.trim() && await props.save(item, content.value.trim())) writing.value = undefined;
}
</script>

<template>
  <TodaySection v-if="items.length" :title="$t('面试结束，还没记结果')" :count="items.length" anchor="today-results">
    <li v-for="item in items" :key="item.interview.id" class="today-row">
      <div class="today-copy">
        <button type="button" class="today-name" @click="$emit('open', item.application.id, item.interview.id)">
          {{ jobName(item.application) }}</button>
        <p><span>{{ roundLabel(item.interview) }}</span>
          <span>{{ timeLabel(Date.parse(item.interview.scheduledAt!), now) }}</span>
          <span v-if="item.reviewed">{{ $t('已写复盘') }}</span></p>
      </div>
      <div class="today-actions">
        <button type="button" class="small-secondary-button" :disabled="busyId === item.interview.id"
          @click="$emit('finish', item, 'advanced')">{{ $t('进入下一轮') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busyId === item.interview.id"
          @click="$emit('finish', item, 'rejected')">{{ $t('没通过') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busyId === item.interview.id"
          @click="$emit('finish', item, 'waiting')">{{ $t('还在等') }}</button>
        <button type="button" class="today-text-button" :aria-expanded="writing === item.interview.id"
          @click="write(item)">{{ $t(item.reviewed ? '再写一条复盘' : '写复盘') }}</button>
      </div>
      <form v-if="writing === item.interview.id" class="today-review" @submit.prevent="save(item)"
        @keydown.esc.stop="writing = undefined">
        <textarea ref="field" v-model="content" rows="4" maxlength="20000" :aria-label="$t('面试复盘')"
          :placeholder="$t('问了什么、哪里答得不好、下次注意什么')" @keydown.ctrl.enter="save(item)" />
        <div class="today-actions">
          <button type="submit" class="small-primary-button"
            :disabled="!content.trim() || busyId === item.interview.id">{{ $t('保存复盘') }}</button>
          <button type="button" class="small-secondary-button" @click="writing = undefined">{{ $t('取消') }}</button>
        </div>
      </form>
    </li>
  </TodaySection>
</template>
