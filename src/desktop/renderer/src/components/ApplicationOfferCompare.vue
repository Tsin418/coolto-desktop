<script setup lang="ts">
import { computed } from "vue";

import type { ApplicationOffer, ApplicationRecord } from "@desktop/types";
import { emptyOffer } from "../../../../tracker/offer";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { dayText, OFFER_DECISION_LABELS, replyByLabel, monthlyLabel, PAY_RULE, salaryLabel, totalLabel, yearlyLabel } from "../tracker/offer-labels";

const props = defineProps<{ applications: ApplicationRecord[] }>();
const emit = defineEmits<{ close: []; edit: [application: ApplicationRecord] }>();

const ROWS: ReadonlyArray<{ label: string; of: (offer: ApplicationOffer) => string }> = [
  { label: "税前薪资", of: salaryLabel },
  { label: "一年税前合计", of: yearlyLabel },
  { label: "总包（一年）", of: (offer) => totalLabel(offer) },
  { label: "签字费和奖金", of: (offer) => offer.bonus ?? "" },
  { label: "城市", of: (offer) => offer.city ?? "" },
  { label: "最晚答复", of: (offer) => replyByLabel(offer) },
  { label: "入职日期", of: (offer) => dayText(offer.startDate) },
  { label: "决定", of: (offer) => OFFER_DECISION_LABELS[offer.decision] },
  { label: "备注", of: (offer) => offer.note ?? "" },
];
const offers = computed(() => props.applications.map((application) =>
  ({ application, offer: application.offer ?? emptyOffer() })));
const mixed = computed(() => new Set(offers.value.filter(({ offer }) => offer.salary !== null || offer.totalPackage !== null)
  .map(({ offer }) => offer.currency)).size > 1);

/** Only worth its row when an offer is quoted by the day or the hour. */
const byTime = computed(() => offers.value.some(({ offer }) =>
  offer.salary !== null && (offer.salaryPeriod === "day" || offer.salaryPeriod === "hour")));
const rows = computed(() => byTime.value
  ? [ROWS[0]!, { label: "折合每月", of: monthlyLabel }, ...ROWS.slice(1)] : ROWS);

useEscapeLayer(() => true, () => emit("close"), { dialog: true });
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="emit('close')">
    <section class="dialog-card offer-compare" role="dialog" aria-modal="true" aria-labelledby="offer-compare-title">
      <h2 id="offer-compare-title">{{ $t('对比 Offer') }}</h2>
      <div class="offer-compare-table app-scrollbar">
        <table>
          <thead>
            <tr>
              <td />
              <th v-for="{ application } in offers" :key="application.id" scope="col">
                {{ application.companyName }}<span>{{ application.roleName }}</span>
                <button class="secondary-button" type="button" :aria-label="`${application.offer ? $t('修改') : $t('填写')} · ${application.companyName}`"
                  @click="emit('edit', application)">{{ application.offer ? $t('修改') : $t('填写') }}</button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.label">
              <th scope="row">{{ $t(row.label) }}</th>
              <td v-for="{ application, offer } in offers" :key="application.id">{{ row.of(offer) || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="byTime" class="tracker-child-hint">{{ $t(PAY_RULE) }}</p>
      <p v-if="mixed" class="tracker-child-hint">{{ $t('币种不同，没有换算。') }}</p>
      <div class="dialog-actions"><button class="secondary-button" type="button" @click="emit('close')">{{ $t('关闭') }}</button></div>
    </section>
  </div>
</template>
