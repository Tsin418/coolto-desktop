<script setup lang="ts">
import type { AiUsagePrice, AiUsageRow } from "@desktop/types";

import { parsePrice, priceOf } from "./usage-numbers";

/** Services charge differently and change their prices, so the app has no price list of its own. */
const props = defineProps<{ rows: AiUsageRow[]; prices: AiUsagePrice[] }>();
const emit = defineEmits<{ save: [price: AiUsagePrice] }>();

function change(row: AiUsageRow, field: "inputPrice" | "outputPrice", event: Event): void {
  const box = event.target as HTMLInputElement;
  const value = parsePrice(box.value);
  const { inputPrice, outputPrice } = priceOf(props.prices, row) ?? {};
  const next = { inputPrice, outputPrice, [field]: value };
  if (value === undefined) box.value = "";
  emit("save", {
    server: row.server, model: row.model,
    ...(next.inputPrice === undefined ? {} : { inputPrice: next.inputPrice }),
    ...(next.outputPrice === undefined ? {} : { outputPrice: next.outputPrice }),
  });
}
</script>

<template>
  <details class="ai-usage-prices">
    <summary>{{ $t('填单价，估算花了多少（可选）') }}</summary>
    <p class="settings-pane-lead">
      {{ $t('每百万 token 多少钱，看服务商的价格页。输入里命中缓存的部分一般更便宜，这里按同一个单价算，所以估算偏高。') }}
    </p>
    <div v-for="row in rows" :key="`${row.server} ${row.model}`" class="ai-usage-price">
      <span>{{ row.model }}</span>
      <label>
        <span>{{ $t('输入单价') }}</span>
        <input type="text" inputmode="decimal" autocomplete="off" :value="priceOf(prices, row)?.inputPrice ?? ''"
          :aria-label="$tf('{model} 的输入单价', { model: row.model })" @change="change(row, 'inputPrice', $event)">
      </label>
      <label>
        <span>{{ $t('输出单价') }}</span>
        <input type="text" inputmode="decimal" autocomplete="off" :value="priceOf(prices, row)?.outputPrice ?? ''"
          :aria-label="$tf('{model} 的输出单价', { model: row.model })" @change="change(row, 'outputPrice', $event)">
      </label>
    </div>
  </details>
</template>
