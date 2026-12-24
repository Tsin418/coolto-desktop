<script setup lang="ts">
import { Download, FileUp } from "@lucide/vue";
import { computed } from "vue";

import { translate } from "../i18n/locale";
import { APPLICATION_BOARD_COLUMNS, type TrackerViewMode } from "../tracker/application-board";
import { APPLICATION_ORDERS, type ApplicationOrder } from "../tracker/application-order";
import ApplicationViewSwitcher from "./ApplicationViewSwitcher.vue";
import DialogSelect from "./DialogSelect.vue";

const view = defineModel<TrackerViewMode>("view", { required: true });
const order = defineModel<ApplicationOrder>("order", { required: true });
defineProps<{ selecting?: boolean; importing?: boolean; empty?: boolean }>();
defineEmits<{ select: []; import: []; export: [] }>();
const LABELS: Record<ApplicationOrder, string> = { updated: "最近更新", applied: "按投递日期", company: "按公司" };
const options = computed(() => APPLICATION_ORDERS.map((value) => ({ value, label: translate(LABELS[value]) })));
</script>

<template>
  <div class="tracker-view-toolbar">
    <ApplicationViewSwitcher v-model="view" />
    <div v-if="view !== 'calendar'" class="tracker-order">
      <span aria-hidden="true">{{ $t('排序') }}</span>
      <DialogSelect :model-value="order" :options="options" :aria-label="$t('排序')"
        @update:model-value="order = $event as ApplicationOrder" />
    </div>
    <button v-if="view === 'board'" class="tracker-select-button" type="button" :aria-pressed="Boolean(selecting)"
      :title="$t('选择多条投递一起标为无回应')" @click="$emit('select')">{{ $t('多选') }}</button>
    <!-- A card on the board names its status; in the calendar only the color tells it. -->
    <div v-else class="tracker-stage-legend" role="group" :aria-label="$t('阶段颜色说明')">
      <span v-for="column in APPLICATION_BOARD_COLUMNS" :key="column.key" :class="`stage-${column.key}`">
        <i aria-hidden="true" />{{ $t(column.title) }}
      </span>
    </div>
    <div class="tracker-sheet-actions">
      <button class="tracker-select-button icon-label" type="button" :disabled="importing" data-testid="sheet-open" @click="$emit('import')">
        <FileUp :size="14" aria-hidden="true" />{{ $t('从表格导入') }}
      </button>
      <button class="tracker-select-button icon-label" type="button" :disabled="empty" :title="$t('导出成表格文件，Excel 可以直接打开')"
        data-testid="sheet-export" @click="$emit('export')">
        <Download :size="14" aria-hidden="true" />{{ $t('导出') }}
      </button>
    </div>
  </div>
</template>
