<script setup lang="ts">
import { computed, shallowRef } from "vue";

import type { ApplicationRecord } from "@desktop/types";
import type { OfferWrapUp } from "../../../../tracker/offer-wrap-up.js";
import { openReply } from "../reply/open-reply";
import TodaySection from "./TodaySection.vue";
import { jobName, roundLabel, timeLabel } from "./today-text";

/** After one offer is accepted: what else still expects an answer or a visit. */
const props = defineProps<{ wrapUp: OfferWrapUp; busy: ReadonlySet<string>; now: number }>();
const emit = defineEmits<{ open: [applicationId: string]; close: [offers: ApplicationRecord[], interviews: OfferWrapUp["interviews"]] }>();

/** A busy search leaves a dozen of these; they must not push today's interviews off the page. */
const SHOWN = 3;
const all = shallowRef(false);
const count = computed(() => props.wrapUp.offers.length + props.wrapUp.interviews.length);
const offers = computed(() => all.value ? props.wrapUp.offers : props.wrapUp.offers.slice(0, SHOWN));
const interviews = computed(() => all.value ? props.wrapUp.interviews
  : props.wrapUp.interviews.slice(0, SHOWN - offers.value.length));

/** Rows that were folded away are shown first and confirmed, never closed unseen. */
const asked = shallowRef(false);
function toggle(): void {
  all.value = !all.value;
  asked.value = false;
}
function closeAll(event: MouseEvent): void {
  if (count.value > SHOWN && !all.value) {
    all.value = true;
    asked.value = true;
    return;
  }
  // The second click of a double click comes before anyone has read the list.
  if (asked.value && event.detail > 1) return;
  asked.value = false;
  emit("close", props.wrapUp.offers, props.wrapUp.interviews);
}
</script>

<template>
  <TodaySection :title="$tf('已接受 {company} 的 Offer，这些还没收尾', { company: wrapUp.accepted.companyName })" :count="count"
    anchor="today-wrapUp">
    <template v-if="count > 1" #action>
      <button type="button" class="small-secondary-button" :disabled="busy.size > 0" @click="closeAll"
        @keydown.enter="$event.repeat && $event.preventDefault()">{{
          asked ? $tf('确认收尾 {count} 项', { count }) : $tf('全部收尾 {count} 项', { count }) }}</button>
    </template>
    <template #top>
      <p class="sr-only" role="status">{{ asked ? $tf('名单已全部列出，共 {count} 项，再按一次按钮才会收尾', { count }) : '' }}</p>
    </template>
    <li v-for="item in offers" :key="item.id" class="today-row">
      <div class="today-copy">
        <button type="button" class="today-name" @click="$emit('open', item.id)">{{ jobName(item) }}</button>
        <p><span>{{ $t('另一个 Offer 还没答复') }}</span></p>
      </div>
      <div class="today-actions">
        <button type="button" class="today-text-button" @click="openReply({ applicationId: item.id, kind: 'decline' })">
          {{ $t('写婉拒回复') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busy.has(item.id)"
          @click="$emit('close', [item], [])">{{ $t('记为已婉拒') }}</button>
      </div>
    </li>
    <li v-for="item in interviews" :key="item.interview.id" class="today-row">
      <div class="today-copy">
        <button type="button" class="today-name" @click="$emit('open', item.application.id)">{{ jobName(item.application) }}</button>
        <p><span>{{ timeLabel(item.start, now) }}</span><span>{{ roundLabel(item.interview) }}</span></p>
      </div>
      <div class="today-actions">
        <button type="button" class="today-text-button"
          @click="openReply({ applicationId: item.application.id, interviewId: item.interview.id, kind: 'withdraw' })">
          {{ $t('写退出说明') }}</button>
        <button type="button" class="small-secondary-button" :disabled="busy.has(item.interview.id)"
          @click="$emit('close', [], [item])">{{ $t('取消这场面试') }}</button>
      </div>
    </li>
    <template #more>
      <div v-if="count > SHOWN" class="today-more">
        <button type="button" class="today-text-button" :aria-expanded="all" @click="toggle">
          {{ all ? $t('收起') : $tf('再看 {count} 个', { count: count - SHOWN }) }}</button>
      </div>
    </template>
  </TodaySection>
</template>
