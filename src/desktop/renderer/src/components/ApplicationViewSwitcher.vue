<script setup lang="ts">
import { CalendarDays, LayoutGrid } from "@lucide/vue";

import type { TrackerViewMode } from "../tracker/application-board";
import SegmentPillNav from "./SegmentPillNav.vue";

defineProps<{ modelValue: TrackerViewMode }>();
defineEmits<{ "update:modelValue": [value: TrackerViewMode] }>();

const items = [
  { key: "board", label: "看板", icon: LayoutGrid },
  { key: "calendar", label: "日历", icon: CalendarDays },
] as const;
</script>

<template>
  <SegmentPillNav
    :model-value="modelValue"
    :items="items"
    layout-id="tracker-view-pill"
    :aria-label="$t('「投递与面试」视图')"
    @update:model-value="$emit('update:modelValue', $event as TrackerViewMode)"
  />
</template>
