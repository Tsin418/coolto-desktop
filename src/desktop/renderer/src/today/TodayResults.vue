<script lang="ts">
import { reactive } from "vue";

/** Reviews that are not saved yet, by interview: they stay when the field or the page is closed. */
const drafts = reactive(new Map<string, string>());
</script>

<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef } from "vue";

import type { TodayResult } from "../../../../tracker/today-agenda.js";
import { openReply } from "../reply/open-reply";
import type { CancelReason } from "../tracker/cancel-reasons";
import InterviewOutcomeButtons from "./InterviewOutcomeButtons.vue";
import TodaySection from "./TodaySection.vue";
import { jobName, roundLabel, timeLabel } from "./today-text";
import type { InterviewOutcome } from "./use-today-actions";

const props = defineProps<{
  items: TodayResult[]; busy: ReadonlySet<string>; now: number;
  /** Answers whether the text was saved; the field stays open with it otherwise. */
  save: (item: TodayResult, content: string) => Promise<boolean>;
}>();
defineEmits<{
  open: [applicationId: string, interviewId: string];
  finish: [item: TodayResult, outcome: InterviewOutcome];
  missed: [item: TodayResult, reason: CancelReason];
}>();

const writing = shallowRef<string>();
const content = computed({
  get: () => drafts.get(writing.value ?? "") ?? "",
  set: (text: string) => { if (writing.value) drafts.set(writing.value, text); },
});
const field = useTemplateRef<HTMLTextAreaElement[]>("field");

async function write(item: TodayResult): Promise<void> {
  writing.value = item.interview.id;
  await nextTick();
  field.value?.[0]?.focus();
}
async function save(item: TodayResult): Promise<void> {
  const text = content.value.trim();
  if (!text || !await props.save(item, text)) return;
  drafts.delete(item.interview.id);
  if (writing.value === item.interview.id) writing.value = undefined;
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
        <InterviewOutcomeButtons :busy="busy.has(item.interview.id)" @finish="$emit('finish', item, $event)"
          @missed="$emit('missed', item, $event)" />
        <button type="button" class="today-text-button" :aria-expanded="writing === item.interview.id"
          @click="write(item)">{{ $t(item.reviewed ? '再写一条复盘' : '写复盘') }}</button>
        <button v-if="item.interview.interviewType !== 'assessment'" type="button" class="today-text-button" data-testid="today-thanks"
          @click="openReply({ applicationId: item.application.id, interviewId: item.interview.id, kind: 'thanks' })">
          {{ $t('写感谢信') }}</button>
      </div>
      <form v-if="writing === item.interview.id" class="today-review" @submit.prevent="save(item)"
        @keydown.esc.stop="writing = undefined">
        <textarea ref="field" v-model="content" rows="4" maxlength="20000" :aria-label="$t('面试复盘')"
          :placeholder="$t('问了什么、哪里答得不好、下次注意什么')" @keydown.ctrl.enter="save(item)" />
        <div class="today-actions">
          <button type="submit" class="small-primary-button"
            :disabled="!content.trim() || busy.has(item.interview.id)">{{ $t('保存复盘') }}</button>
          <button type="button" class="small-secondary-button" @click="writing = undefined">{{ $t('取消') }}</button>
        </div>
      </form>
    </li>
  </TodaySection>
</template>
