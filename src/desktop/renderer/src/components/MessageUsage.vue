<script setup lang="ts">
import { Gauge } from "@lucide/vue";
import { computed, ref } from "vue";
import type { TurnUsage } from "@desktop/types";

import { localeCode, translate, translateFormat } from "../i18n/locale";
import { cacheShare, count } from "../settings/usage-numbers";

const props = defineProps<{ usage: TurnUsage }>();
const open = ref(false);
const text = computed(() => {
  const { requests, input, output, cacheRead } = props.usage;
  if (!input && !output) return translate("服务商没有返回这次的用量");
  const num = (value: number) => count(value, localeCode());
  return translateFormat("输入 {input} · 输出 {output} · 命中缓存 {share} · 请求 {requests} 次", {
    input: num(input), output: num(output), share: cacheShare({ input, cacheRead }), requests: num(requests),
  });
});
</script>

<template>
  <button type="button" class="copy-button" :title="$t('这次用了多少')" :aria-label="$t('这次用了多少')" :aria-expanded="open" @click="open = !open">
    <Gauge :size="12" :stroke-width="1.8" aria-hidden="true" />
  </button>
  <span v-if="open" class="message-usage" role="status">{{ text }}</span>
</template>
