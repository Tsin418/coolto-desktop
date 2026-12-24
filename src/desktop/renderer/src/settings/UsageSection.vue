<script setup lang="ts">
import { Calendar, CalendarDays, CalendarRange, RefreshCw } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";

import type { AiUsagePrice, AiUsageRow, AiUsageView, DesktopApi } from "@desktop/types";
import SegmentPillNav from "../components/SegmentPillNav.vue";
import { ipcErrorText } from "../app/ipc-error-text";
import { localeCode } from "../i18n/locale";
import { providerName } from "./ai-provider-presets";
import UsagePrices from "./UsagePrices.vue";
import { cacheShare, count, estimate, money, priceOf } from "./usage-numbers";

/** What the model requests of this computer used. Counts only; nothing of what was said. */
const props = defineProps<{ api: DesktopApi }>();
type Period = "today" | "week" | "month";
const periods = [
  { key: "today", label: "今天", icon: Calendar },
  { key: "week", label: "最近 7 天", icon: CalendarRange },
  { key: "month", label: "本月", icon: CalendarDays },
];
const period = ref<string>("today");
const view = ref<AiUsageView>();
const error = ref<string>();
const rows = computed<AiUsageRow[]>(() => view.value?.[period.value as Period] ?? []);
const prices = computed(() => view.value?.prices ?? []);
const priced = computed(() => rows.value.some((row) => priceOf(prices.value, row)));
const amountOf = (row: AiUsageRow) => {
  const amount = estimate(row, priceOf(prices.value, row));
  return amount === undefined ? "—" : money(amount, localeCode());
};
const total = computed(() => {
  const amounts = rows.value.map((row) => estimate(row, priceOf(prices.value, row)));
  return { amount: amounts.reduce<number>((sum, value) => sum + (value ?? 0), 0),
    partial: amounts.some((value) => value === undefined) };
});
const num = (value: number) => count(value, localeCode());
const host = (server: string) => providerName(`${/^(?:localhost|127\.|\[::1\])/u.test(server) ? "http" : "https"}://${server}`);

async function load(work: () => Promise<AiUsageView>): Promise<void> {
  error.value = undefined;
  try {
    view.value = await work();
  } catch (caught: unknown) {
    error.value = ipcErrorText(caught);
  }
}
const refresh = () => load(() => props.api.aiProvider.usage());
const save = (price: AiUsagePrice) => load(() => props.api.aiProvider.setUsagePrice(price));
onMounted(refresh);
</script>

<template>
  <section class="ai-usage" aria-labelledby="ai-usage-title" data-testid="ai-usage">
    <header>
      <h3 id="ai-usage-title">{{ $t('用量') }}</h3>
      <button class="icon-button" type="button" :aria-label="$t('刷新用量')" :title="$t('刷新用量')" @click="refresh">
        <RefreshCw :size="14" aria-hidden="true" />
      </button>
    </header>
    <p class="settings-pane-lead">{{ $t('这台电脑上所有的模型请求，只记次数和字数单位（token），不记内容。') }}</p>
    <SegmentPillNav v-model="period" :items="periods" layout-id="ai-usage-period" :aria-label="$t('时间范围')" />
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <p v-else-if="view && !rows.length" class="ai-usage-empty">{{ $t('这段时间还没有模型请求。') }}</p>
    <div v-else-if="rows.length" class="ai-usage-table app-scrollbar">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ $t('模型') }}</th>
            <th scope="col">{{ $t('请求') }}</th>
            <th scope="col">{{ $t('输入') }}</th>
            <th scope="col">{{ $t('输出') }}</th>
            <th scope="col">{{ $t('命中缓存') }}</th>
            <th v-if="priced" scope="col">{{ $t('估算金额') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="`${row.server} ${row.model}`">
            <th scope="row">{{ row.model }}<small>{{ $t(host(row.server)) }}</small></th>
            <td>
              {{ num(row.requests) }}
              <small v-if="row.unreported">{{ $tf('{count} 次没有返回用量', { count: num(row.unreported) }) }}</small>
              <small v-if="row.failed">{{ $tf('{count} 次失败', { count: num(row.failed) }) }}</small>
            </td>
            <template v-if="row.requests > row.unreported + row.failed">
              <td>{{ num(row.input) }}</td>
              <td>{{ num(row.output) }}</td>
              <td>{{ cacheShare(row) }}</td>
            </template>
            <td v-else colspan="3">{{ row.unreported ? $t('服务商没有返回') : '—' }}</td>
            <td v-if="priced">{{ amountOf(row) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="priced" class="ai-usage-total">
      {{ $tf('估算合计 {amount}', { amount: money(total.amount, localeCode()) }) }}
      <span>{{ total.partial ? $t('单价没填全的模型没有算进去。以服务商账单为准。') : $t('按你填的单价估算，以服务商账单为准。') }}</span>
    </p>
    <UsagePrices v-if="view?.month.length" :rows="view.month" :prices="prices" @save="save" />
  </section>
</template>
