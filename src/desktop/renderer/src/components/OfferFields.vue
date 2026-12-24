<script setup lang="ts">
import { computed } from "vue";

import { yearlySalary } from "../../../../tracker/offer";
import { joinSentences, translate } from "../i18n/locale";
import { OFFER_CURRENCY_LABELS, OFFER_DECISION_LABELS, monthlyLabel, PAY_RULE, yearlyLabel } from "../tracker/offer-labels";
import { offerOf, type OfferForm } from "../tracker/offer-form";
import DialogSelect from "./DialogSelect.vue";
import { recordToSelectOptions } from "./dialog-select-options";

/** The terms of an offer, one field each; in the offer form and under a pasted notice alike. */
const form = defineModel<OfferForm>({ required: true });
const currencies = recordToSelectOptions(OFFER_CURRENCY_LABELS);
const decisions = recordToSelectOptions(OFFER_DECISION_LABELS);
const periods = [
  { value: "month", label: translate("每月") }, { value: "year", label: translate("每年") },
  { value: "day", label: translate("每天（日薪）") }, { value: "hour", label: translate("每小时（时薪）") },
];
const byTime = computed(() => offer.value?.salaryPeriod === "day" || offer.value?.salaryPeriod === "hour");
const offer = computed(() => offerOf(form.value));
</script>

<template>
  <div class="tracker-child-grid">
    <label><span>{{ $t('税前薪资') }}</span><input v-model="form.salary" type="number" min="1" max="1000000000" step="any" /></label>
    <label><span>{{ $t('币种') }}</span><DialogSelect v-model="form.currency" :options="currencies" /></label>
    <label><span>{{ $t('薪资怎么算') }}</span><DialogSelect v-model="form.salaryPeriod" :options="periods" :placeholder="$t('选一下')" /></label>
    <label v-if="form.salaryPeriod === 'month'"><span>{{ $t('一年发几个月') }}</span><input v-model="form.salaryMonths" type="number" min="1" max="60" step="0.5" placeholder="12" /></label>
    <p v-if="offer?.salaryPeriod === 'month' && yearlySalary(offer)" class="wide tracker-child-hint">
      {{ $tf('一年税前 {amount}，不含奖金', { amount: yearlyLabel(offer) }) }}
    </p>
    <p v-if="byTime && offer?.salary" class="wide tracker-child-hint">
      {{ joinSentences($tf('约合每月 {amount}。', { amount: monthlyLabel(offer) }), $t(PAY_RULE)) }}
    </p>
    <label><span>{{ $t('总包（一年）') }}</span><input v-model="form.totalPackage" type="number" min="1" max="1000000000" step="any" /></label>
    <label><span>{{ $t('城市') }}</span><input v-model="form.city" maxlength="200" /></label>
    <label class="wide"><span>{{ $t('签字费和奖金') }}</span><input v-model="form.bonus" maxlength="500" /></label>
    <label><span>{{ $t('最晚答复') }}</span><input v-model="form.replyBy" type="date" max="9999-12-31" /></label>
    <label><span>{{ $t('入职日期') }}</span><input v-model="form.startDate" type="date" max="9999-12-31" /></label>
    <label class="wide"><span>{{ $t('决定') }}</span><DialogSelect v-model="form.decision" :options="decisions" /></label>
    <label class="wide"><span>{{ $t('备注') }}</span><textarea v-model="form.note" rows="3" maxlength="20000" :placeholder="$t('股票、试用期、团队等')" /></label>
  </div>
</template>
