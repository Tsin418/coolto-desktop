<script setup lang="ts">
import { computed, reactive } from "vue";

import type { ApplicationOffer, ApplicationRecord } from "@desktop/types";
import { emptyOffer, yearlySalary } from "../../../../tracker/offer";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { translate } from "../i18n/locale";
import { closeWhenUntouched } from "../tracker/close-when-untouched";
import { OFFER_CURRENCY_LABELS, OFFER_DECISION_LABELS, yearlyLabel } from "../tracker/offer-labels";
import DialogSelect from "./DialogSelect.vue";
import { recordToSelectOptions } from "./dialog-select-options";

const props = defineProps<{ application: ApplicationRecord; busy?: boolean; error?: string | undefined }>();
const emit = defineEmits<{ close: []; save: [offer: ApplicationOffer | null] }>();

const start = props.application.offer ?? emptyOffer();
const form = reactive({
  ...start, salary: start.salary?.toString() ?? "", salaryMonths: start.salaryMonths?.toString() ?? "",
  city: start.city ?? "", replyBy: start.replyBy ?? "", note: start.note ?? "",
});
const closeFromOutside = closeWhenUntouched(form, () => props.busy, () => emit("close"));
const currencies = recordToSelectOptions(OFFER_CURRENCY_LABELS);
const decisions = recordToSelectOptions(OFFER_DECISION_LABELS);
const periods = [{ value: "month", label: translate("每月") }, { value: "year", label: translate("每年") }];

const value = computed<ApplicationOffer>(() => ({
  salary: Number(form.salary) || null, salaryPeriod: form.salaryPeriod, currency: form.currency,
  salaryMonths: form.salaryPeriod === "month" ? Number(form.salaryMonths) || null : null,
  city: form.city.trim() || null, replyBy: form.replyBy || null, note: form.note.trim() || null,
  decision: form.decision,
}));

useEscapeLayer(() => true, () => { if (!props.busy) emit("close"); }, { dialog: true });
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="closeFromOutside">
    <form class="dialog-card tracker-child-editor" role="dialog" aria-modal="true" aria-labelledby="offer-title"
      @submit.prevent="emit('save', value)">
      <h2 id="offer-title">{{ $t('记录 Offer') }}</h2>
      <p class="tracker-dialog-subject">{{ application.companyName }} · {{ application.roleName }}</p>
      <div class="tracker-child-grid">
        <label><span>{{ $t('税前薪资') }}</span><input v-model="form.salary" type="number" min="1" max="1000000000" step="any" /></label>
        <label><span>{{ $t('币种') }}</span><DialogSelect v-model="form.currency" :options="currencies" /></label>
        <label><span>{{ $t('按月还是按年') }}</span><DialogSelect v-model="form.salaryPeriod" :options="periods" /></label>
        <label v-if="form.salaryPeriod === 'month'"><span>{{ $t('一年发几个月') }}</span><input v-model="form.salaryMonths" type="number" min="1" max="60" step="0.5" placeholder="12" /></label>
        <p v-if="form.salaryPeriod === 'month' && yearlySalary(value)" class="wide tracker-child-hint">
          {{ $tf('一年税前 {amount}，不含奖金', { amount: yearlyLabel(value) }) }}
        </p>
        <label><span>{{ $t('城市') }}</span><input v-model="form.city" maxlength="200" /></label>
        <label><span>{{ $t('最晚答复') }}</span><input v-model="form.replyBy" type="date" max="9999-12-31" /></label>
        <label class="wide"><span>{{ $t('决定') }}</span><DialogSelect v-model="form.decision" :options="decisions" /></label>
        <label class="wide"><span>{{ $t('备注') }}</span><textarea v-model="form.note" rows="3" maxlength="20000" :placeholder="$t('奖金、股票、试用期、团队等')" /></label>
      </div>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button v-if="application.offer" class="secondary-button offer-clear" type="button" :disabled="busy" @click="emit('save', null)">{{ $t('清空') }}</button>
        <button class="secondary-button" type="button" :disabled="busy" @click="emit('close')">{{ application.offer ? $t('取消') : $t('以后再填') }}</button>
        <button class="primary-button" type="submit" :disabled="busy">{{ busy ? $t('正在保存…') : $t('保存') }}</button>
      </div>
    </form>
  </div>
</template>
