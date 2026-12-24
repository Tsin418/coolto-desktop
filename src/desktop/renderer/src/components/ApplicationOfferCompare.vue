<script setup lang="ts">
import { computed, shallowRef } from "vue";

import type { ApplicationOffer, ApplicationRecord, InterviewRound } from "@desktop/types";
import { emptyOffer } from "../../../../tracker/offer";
import { offerWrapUp } from "../../../../tracker/offer-wrap-up.js";
import { useEscapeLayer } from "../composables/use-escape-layer";
import TodayDoneBar from "../today/TodayDoneBar.vue";
import TodayWrapUp from "../today/TodayWrapUp.vue";
import { useTodayActions } from "../today/use-today-actions";
import { dayText, OFFER_DECISION_LABELS, replyByLabel, monthlyLabel, PAY_RULE, salaryLabel, totalLabel, yearlyLabel } from "../tracker/offer-labels";

const props = defineProps<{
  applications: ApplicationRecord[];
  /** Everything else that is still running, to be closed after one offer is accepted. */
  all: readonly ApplicationRecord[];
  interviews: readonly InterviewRound[];
  reload: () => Promise<void>;
}>();
const emit = defineEmits<{ close: []; edit: [application: ApplicationRecord]; open: [applicationId: string] }>();
const actions = useTodayActions(() => props.reload());
/** The pressed button is gone; the keyboard stays with the question, on the harmless answer. */
const vFocus = { mounted: (element: HTMLElement) => element.focus?.() };
/** The offer whose "accept" was pressed once; the second press saves it. */
const asked = shallowRef<string>();
const now = Date.now();
const wrapUp = computed(() => offerWrapUp(props.all, props.interviews, now));
const accepted = computed(() => props.applications.some((item) => item.offer?.decision === "accepted"));
/** The second press of a double click lands where the first one was: it is no answer to the question. */
function accept(application: ApplicationRecord, event: Partial<MouseEvent>): void {
  if ((event.detail ?? 0) > 1) return;
  asked.value = undefined;
  void actions.acceptOffer(application);
}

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
                <div class="offer-compare-buttons">
                  <button class="secondary-button" type="button" :aria-label="`${application.offer ? $t('修改') : $t('填写')} · ${application.companyName}`"
                    @click="emit('edit', application)">{{ application.offer ? $t('修改') : $t('填写') }}</button>
                  <template v-if="!accepted && (application.offer?.decision ?? 'pending') === 'pending'">
                    <template v-if="asked === application.id">
                      <button class="primary-button" type="button" :disabled="actions.busy.value.has(application.id)"
                        @click="accept(application, $event)">{{ $t('确认接受') }}</button>
                      <button v-focus class="secondary-button" type="button" @click="asked = undefined">{{ $t('取消') }}</button>
                    </template>
                    <button v-else class="secondary-button" type="button" :aria-label="`${$t('接受')} · ${application.companyName}`"
                      @click="asked = application.id">{{ $t('接受') }}</button>
                  </template>
                </div>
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
      <div v-if="wrapUp" class="offer-compare-wrap app-scrollbar">
        <TodayWrapUp :wrap-up="wrapUp" :busy="actions.busy.value" :now="now" @open="emit('open', $event)"
          @close="(offers, rounds) => actions.wrapUp(offers, rounds)" />
      </div>
      <TodayDoneBar :done="actions.done.value" :error="actions.error.value" next-label=""
        @undo="actions.undo()" @dismiss="actions.dismiss()" />
      <div class="dialog-actions"><button class="secondary-button" type="button" @click="emit('close')">{{ $t('关闭') }}</button></div>
    </section>
  </div>
</template>
