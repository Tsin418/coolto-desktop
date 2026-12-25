<script setup lang="ts">
import { SlidersHorizontal } from "@lucide/vue";
import { computed, shallowRef } from "vue";

import type { ApplicationRecord } from "@desktop/types";
import { arrivedTogether, DEFAULT_FOLLOW_UP_DAYS, STALE_DAYS, type FollowUpDays, type TodayFollowUp } from "../../../../tracker/today-follow-up.js";
import { openReply } from "../reply/open-reply";
import { followUpDays, setFollowUpDays } from "./follow-up-days";
import TodaySection from "./TodaySection.vue";
import { jobName } from "./today-text";

const SHOWN = 5;
const props = defineProps<{ items: TodayFollowUp[]; busy: ReadonlySet<string> }>();
const emit = defineEmits<{ open: [applicationId: string]; followed: [applications: ApplicationRecord[]]; giveUp: [applications: ApplicationRecord[]] }>();

/** Rows ticked to be noted as followed up together; only those still listed count. */
const ticked = shallowRef<ReadonlySet<string>>(new Set());
const chosen = computed(() => props.items.filter((item) => ticked.value.has(item.application.id)).map((item) => item.application));
const allTicked = computed(() => props.items.length > 0 && chosen.value.length === props.items.length);
function tick(id: string): void {
  const next = new Set(ticked.value);
  if (!next.delete(id)) next.add(id);
  ticked.value = next;
}
function tickAll(): void {
  ticked.value = new Set(allTicked.value ? [] : props.items.map((item) => item.application.id));
  // What is ticked has to be on the screen.
  if (ticked.value.size) all.value = unfolded.value = true;
}
function followChosen(): void {
  emit("followed", chosen.value);
  ticked.value = new Set();
}

const all = shallowRef(false);
const adjusting = shallowRef(false);
/** Those that came in one go stay behind one line until asked for. */
const split = computed(() => arrivedTogether(props.items));
const unfolded = shallowRef(false);
const listed = computed(() => unfolded.value ? [...split.value.apart, ...split.value.together] : split.value.apart);
const shown = computed(() => all.value ? listed.value : listed.value.slice(0, SHOWN));
/** A limit that hides every row must not hide the way to change it back. */
const changed = computed(() => LIMITS.some(([key]) => followUpDays.value[key] !== DEFAULT_FOLLOW_UP_DAYS[key]));
const stale = computed(() => props.items.filter((item) => item.stale).map((item) => item.application));

/** The days since the last news or the last follow-up, which need not be those since it was sent. */
const QUIET = ["已投递，{count} 天没有动静", "已联系，{count} 天没有动静", "面试阶段，{count} 天没有消息"] as const;
const LIMITS: ReadonlyArray<readonly [keyof FollowUpDays, string]> =
  [["applied", "投递后"], ["screening", "联系后"], ["interviewed", "面试后"]];

function change(key: keyof FollowUpDays, event: Event): void {
  const input = event.target as HTMLInputElement;
  setFollowUpDays({ [key]: Number(input.value) });
  input.value = String(followUpDays.value[key]);
}
</script>

<template>
  <TodaySection v-if="items.length || adjusting" :title="$t('该跟进的投递')" :count="items.length" anchor="today-followUps">
    <template #action>
      <button type="button" class="today-text-button" :aria-expanded="adjusting" @click="adjusting = !adjusting">
        <SlidersHorizontal :size="13" aria-hidden="true" />{{ $t('多久算没动静') }}</button>
    </template>
    <template v-if="adjusting" #top>
      <div class="today-limits">
        <label v-for="[key, text] in LIMITS" :key="key">{{ $t(text) }}
          <input type="number" min="1" max="90" :value="followUpDays[key]" @change="change(key, $event)">{{ $t('天没动静') }}</label>
      </div>
    </template>
    <li v-for="item in shown" :key="item.application.id" class="today-row">
      <input v-if="items.length > 1" type="checkbox" class="today-tick" :checked="ticked.has(item.application.id)"
        :aria-label="$tf('选中 {job}', { job: jobName(item.application) })" @change="tick(item.application.id)">
      <div class="today-copy">
        <button type="button" class="today-name" @click="$emit('open', item.application.id)">{{ jobName(item.application) }}</button>
        <p><span>{{ $tf(QUIET[item.stage], { count: item.days }) }}</span></p>
      </div>
      <div class="today-actions">
        <button type="button" class="small-secondary-button" data-testid="today-follow-up"
          @click="openReply({ applicationId: item.application.id, kind: 'follow_up' })">{{ $t('写一句跟进') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busy.has(item.application.id)"
          @click="$emit('followed', [item.application])">{{ $t('已跟进') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busy.has(item.application.id)"
          @click="$emit('giveUp', [item.application])">{{ $t('标为无回应') }}</button>
      </div>
    </li>
    <li v-if="split.together.length" class="today-row">
      <div class="today-copy">
        <p><span>{{ $tf('一次导入的 {count} 个旧投递还没有消息', { count: split.together.length }) }}</span></p>
      </div>
      <div class="today-actions">
        <button type="button" class="small-secondary-button" data-testid="today-imported" :aria-expanded="unfolded"
          @click="all = unfolded = !unfolded">{{ unfolded ? $t('收起') : $t('点开看看') }}</button>
      </div>
    </li>
    <template #more>
      <div v-if="items.length > 1" class="today-more">
        <button type="button" class="today-text-button" :aria-pressed="allTicked" @click="tickAll">
          {{ allTicked ? $t('取消全选') : $tf('全选 {count} 个', { count: items.length }) }}</button>
        <button v-if="chosen.length" type="button" class="small-primary-button" :disabled="busy.size > 0"
          @click="followChosen">{{ $tf('把选中的 {count} 个记为已跟进', { count: chosen.length }) }}</button>
        <button v-if="listed.length > SHOWN" type="button" class="today-text-button" @click="all = !all">
          {{ all ? $t('收起') : $tf('再看 {count} 个', { count: listed.length - SHOWN }) }}</button>
        <button v-if="stale.length > 1" type="button" class="today-text-button" :disabled="busy.size > 0"
          @click="$emit('giveUp', stale)">
          {{ $tf('把 {days} 天以上没动静的 {count} 个都标为无回应', { days: STALE_DAYS, count: stale.length }) }}</button>
      </div>
    </template>
  </TodaySection>
  <button v-else-if="changed" type="button" class="today-text-button today-limits-link" @click="adjusting = true">
    <SlidersHorizontal :size="13" aria-hidden="true" />{{ $t('多久算没动静') }}</button>
</template>
