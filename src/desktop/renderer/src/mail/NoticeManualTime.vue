<script setup lang="ts">
import { computed } from "vue";

import type { NoticeManualKind, NoticeManualView } from "@desktop/types";
import DialogSelect from "../components/DialogSelect.vue";
import { translate } from "../i18n/locale";

const props = defineProps<{ manual: NoticeManualView; as: string; at: string; disabled: boolean }>();
defineEmits<{ time: [field: "as" | "at", value: string] }>();

const LABELS: Record<NoticeManualKind, string> = {
  interview: "面试时间", test: "笔试或测评的开始时间", due: "截止时间（笔试、测评或回复）",
  booking: "到链接里选时间（记成待办）",
};
const options = computed(() => props.manual.kinds.map((kind) => ({ value: kind, label: translate(LABELS[kind]) })));
</script>

<template>
  <div class="loop-two-column" data-testid="notice-manual">
    <label v-if="options.length > 1"><span>{{ $t('要记的是') }}</span>
      <DialogSelect :model-value="as || manual.as" :options="options" :disabled="disabled" :aria-label="$t('要记的是')"
        @update:model-value="$emit('time', 'as', $event)" /></label>
    <label v-if="(as || manual.as) !== 'booking'"><span>{{ options.length > 1 ? $t('日期和时间') : options[0]!.label }}</span>
      <input :value="at" type="datetime-local" max="9999-12-31T23:59" :disabled="disabled" data-testid="notice-manual-time"
        @input="$emit('time', 'at', ($event.target as HTMLInputElement).value)"></label>
  </div>
</template>

<style scoped>
label { display: grid; gap: 6px; color: var(--text-soft); font-size: .8125rem; }
</style>
