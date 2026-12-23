<script setup lang="ts">
import type { MaterialView } from "@desktop/types/material";
import { translate } from "../i18n/locale";
import { vRoving } from "../lib/roving-list";
import { materialTypeLabel } from "./material-labels";

defineProps<{
  materials: readonly MaterialView[];
  selectedId?: string | undefined;
}>();
defineEmits<{ select: [materialId: string] }>();

function statusLabel(status: MaterialView["status"]): string {
  return translate({
    unclassified: "未归类",
    queued: "等待 OCR",
    processing: "处理中",
    needs_confirmation: "待确认",
    ready: "已整理",
    failed: "处理失败",
    expired: "OCR 已过期",
  }[status]);
}
</script>

<template>
  <div v-roving="'.material-row'" class="material-list-pane app-scrollbar" role="group" :aria-label="$t('材料列表')">
    <button
      v-for="material in materials"
      :key="material.materialId"
      class="material-row"
      :class="{ active: selectedId === material.materialId }"
      type="button"
      :aria-current="selectedId === material.materialId ? 'true' : undefined"
      @click="$emit('select', material.materialId)"
    >
      <span class="material-row-main">
        <strong>{{ material.title }}</strong>
        <small>{{ material.originalFilename || materialTypeLabel(material.mediaKind) }}</small>
      </span>
      <span class="material-row-side">
        <span class="material-status">{{ statusLabel(material.status) }}</span>
        <small v-if="material.relatedExperienceIds.length">
          {{ $tf('关联 {count} 条经历', { count: material.relatedExperienceIds.length }) }}
        </small>
      </span>
    </button>
  </div>
</template>
