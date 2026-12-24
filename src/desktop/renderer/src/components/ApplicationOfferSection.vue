<script setup lang="ts">
import { Pencil } from "@lucide/vue";
import { computed } from "vue";

import type { ApplicationOffer } from "@desktop/types";
import { trackerNow } from "../tracker/tracker-clock";
import { OFFER_DECISION_LABELS, replyByLabel, salaryLabel, yearlyLabel } from "../tracker/offer-labels";

const props = defineProps<{ offer: ApplicationOffer | null | undefined }>();
defineEmits<{ edit: [] }>();

const rows = computed(() => {
  const { offer } = props;
  if (!offer) return [];
  return [
    { label: "税前薪资", value: salaryLabel(offer) },
    { label: "一年税前合计", value: offer.salaryPeriod === "month" ? yearlyLabel(offer) : "" },
    { label: "城市", value: offer.city ?? "" },
    { label: "最晚答复", value: replyByLabel(offer, trackerNow.value) },
    { label: "决定", value: OFFER_DECISION_LABELS[offer.decision] },
    { label: "备注", value: offer.note ?? "" },
  ].filter((row) => row.value);
});
</script>

<template>
  <section class="offer-section" :aria-label="$t('Offer 内容')">
    <header>
      <strong>Offer</strong>
      <button type="button" @click="$emit('edit')"><Pencil :size="13" aria-hidden="true" />{{ offer ? $t('修改') : $t('填写') }}</button>
    </header>
    <dl v-if="rows.length" class="tracker-detail-list">
      <div v-for="row in rows" :key="row.label"><dt>{{ $t(row.label) }}</dt><dd>{{ row.value }}</dd></div>
    </dl>
    <p v-else class="tracker-child-hint">{{ $t('记下薪资、城市和答复期限，有两个以上时可以并排对比。') }}</p>
  </section>
</template>
