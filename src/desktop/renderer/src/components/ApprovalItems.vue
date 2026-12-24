<script setup lang="ts">
import { TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import type { DesktopApprovalRequest } from "@desktop/types";
import { approvalFieldValue, approvalItemTitle } from "../app/approval-field-value";
import { translateSentences } from "../i18n/host-sentences";

/** What a card would write; an item with an id is ticked on its own. */
const props = defineProps<{ items: NonNullable<DesktopApprovalRequest["preview"]["items"]> }>();
const ticked = defineModel<string[]>({ required: true });

const choices = computed(() => props.items.flatMap((item) => item.id && !item.warning ? [item.id] : []));
const all = computed(() => choices.value.every((id) => ticked.value.includes(id)));

function toggleAll(): void {
  ticked.value = all.value ? [] : [...choices.value];
}
</script>

<template>
  <label v-if="choices.length > 1" class="approval-select-all">
    <input
      type="checkbox"
      data-testid="approval-select-all"
      :checked="all"
      :indeterminate="!all && ticked.length > 0"
      @change="toggleAll"
    >
    <span>{{ $t('全选') }}</span>
    <small>{{ $tf('已选 {count} / {total}', { count: ticked.length, total: choices.length }) }}</small>
  </label>
  <div v-for="item in items" :key="item.id ?? item.title" class="approval-item">
    <label v-if="item.id" class="approval-item-title">
      <input v-model="ticked" type="checkbox" :value="item.id" :disabled="Boolean(item.warning)">
      <strong>{{ item.title }}</strong>
    </label>
    <strong v-else>{{ approvalItemTitle(item.title) }}</strong>
    <p v-if="item.description">{{ $t(item.description) }}</p>
    <div v-if="item.fields?.length" class="approval-item-fields">
      <span v-for="field in item.fields" :key="field.label">
        <small>{{ $t(field.label) }}</small>
        {{ approvalFieldValue(field) }}
      </span>
    </div>
    <p v-if="item.warning" class="approval-warning icon-label">
      <TriangleAlert :size="14" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ translateSentences(item.warning) }}</span>
    </p>
  </div>
</template>
