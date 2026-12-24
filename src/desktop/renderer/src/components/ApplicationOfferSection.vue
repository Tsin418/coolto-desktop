<script setup lang="ts">
import { Bell, BellOff, MessageSquareReply, Pencil } from "@lucide/vue";
import { computed } from "vue";

import type { ApplicationOffer } from "@desktop/types";
import { offerKey } from "../../../../tracker/deadlines";
import { openReply } from "../reply/open-reply";
import { useInterviewReminderSwitch } from "../tracker/interview-reminder-switch";
import { trackerNow } from "../tracker/tracker-clock";
import { dayText, OFFER_DECISION_LABELS, replyByLabel, monthlyLabel, salaryLabel, totalLabel, yearlyLabel } from "../tracker/offer-labels";

const props = defineProps<{
  offer: ApplicationOffer | null | undefined;
  applicationId: string;
  /** The status still waits for the answer, so there is something to remind of. */
  open?: boolean;
}>();
defineEmits<{ edit: [] }>();

const reminder = useInterviewReminderSwitch();
const key = computed(() => offerKey(props.applicationId));
const silent = computed(() => reminder.muted.value.has(key.value));
const reminds = computed(() => props.open && props.offer?.decision === "pending" && Boolean(props.offer.replyBy) &&
  props.offer.replyBy! >= new Date(trackerNow.value).toLocaleDateString("sv-SE"));

const rows = computed(() => {
  const { offer } = props;
  if (!offer) return [];
  return [
    { label: "税前薪资", value: salaryLabel(offer) },
    { label: "折合每月", value: offer.salaryPeriod === "day" || offer.salaryPeriod === "hour" ? monthlyLabel(offer) : "" },
    { label: "一年税前合计", value: offer.salaryPeriod === "year" ? "" : yearlyLabel(offer) },
    { label: "总包（一年）", value: totalLabel(offer) },
    { label: "签字费和奖金", value: offer.bonus ?? "" },
    { label: "城市", value: offer.city ?? "" },
    { label: "最晚答复", value: replyByLabel(offer, trackerNow.value) },
    { label: "入职日期", value: dayText(offer.startDate) },
    { label: "决定", value: OFFER_DECISION_LABELS[offer.decision] },
    { label: "备注", value: offer.note ?? "" },
  ].filter((row) => row.value);
});
</script>

<template>
  <section class="offer-section" :aria-label="$t('Offer 内容')">
    <header>
      <strong>Offer</strong>
      <button v-if="open" type="button" class="offer-reply" data-testid="offer-reply" @click="openReply({ applicationId })">
        <MessageSquareReply :size="13" aria-hidden="true" />{{ $t('写回复') }}</button>
      <button type="button" @click="$emit('edit')"><Pencil :size="13" aria-hidden="true" />{{ offer ? $t('修改') : $t('填写') }}</button>
    </header>
    <dl v-if="rows.length" class="tracker-detail-list">
      <div v-for="row in rows" :key="row.label"><dt>{{ $t(row.label) }}</dt><dd>{{ row.value }}</dd></div>
    </dl>
    <button v-if="reminds" type="button" class="offer-remind" :aria-pressed="!silent" :disabled="reminder.saving.value"
      @click="reminder.toggle(key)">
      <component :is="silent ? BellOff : Bell" :size="13" aria-hidden="true" />
      {{ silent ? $t('答复提醒已关，点一下打开') : $t('截止前 1 天和当天早上提醒') }}</button>
    <p v-if="reminder.failure.value" class="tracker-dialog-error" role="alert">{{ reminder.failure.value }}</p>
    <p v-if="!rows.length" class="tracker-child-hint">{{ $t('记下薪资、城市和答复期限，有两个以上时可以并排对比。') }}</p>
  </section>
</template>
