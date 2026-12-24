<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, onBeforeUnmount, watch } from "vue";

import type { useBatchSelection } from "../tracker/use-batch-selection";
import type { useStatusChange } from "../tracker/use-status-change";

/** One bar at the foot of the board: the cards chosen now, or the change made just before. */
const props = defineProps<{
  selection: ReturnType<typeof useBatchSelection>;
  change: ReturnType<typeof useStatusChange>;
  busy?: boolean;
  /** A delete made just before. */
  removed?: { id: string; label: string } | undefined;
}>();
const emit = defineEmits<{ undoDelete: []; dismissRemoved: [] }>();

const VISIBLE_MS = 12_000;
const selecting = computed(() => Boolean(props.selection.ids.value));
const done = computed(() => props.change.done.value);
const quietLeft = computed(() => props.selection.quiet.value
  .filter((item) => !props.selection.ids.value?.has(item.id)).length);

let timer: ReturnType<typeof setTimeout> | undefined;
// 更正状态 in the menu of a card does the same once the bar is gone.
watch(done, (value) => {
  clearTimeout(timer);
  if (value) timer = setTimeout(() => { props.change.done.value = undefined; }, VISIBLE_MS);
});
let removedTimer: ReturnType<typeof setTimeout> | undefined;
watch(() => props.removed, (value) => {
  clearTimeout(removedTimer);
  if (value) removedTimer = setTimeout(() => emit("dismissRemoved"), VISIBLE_MS);
});
onBeforeUnmount(() => { clearTimeout(timer); clearTimeout(removedTimer); });

async function giveUp(): Promise<void> {
  await props.change.changeMany(props.selection.chosen.value, "no_response");
  props.selection.stop();
}
</script>

<template>
  <div v-if="selecting" class="tracker-action-bar" role="group" :aria-label="$t('批量操作')">
    <span role="status">{{ $tf('已选 {count} 条', { count: selection.chosen.value.length }) }}</span>
    <button v-if="quietLeft" class="secondary-button" type="button" :disabled="busy" @click="selection.chooseQuiet">
      {{ $tf('选中 30 天没有进展的 {count} 条', { count: quietLeft }) }}
    </button>
    <button class="primary-button" type="button" :disabled="busy || !selection.chosen.value.length" @click="giveUp">
      {{ busy ? $t('正在保存…') : $t('标为无回应') }}
    </button>
    <button class="secondary-button" type="button" :disabled="busy" @click="selection.stop">{{ $t('取消') }}</button>
  </div>
  <div v-else-if="removed" class="tracker-action-bar">
    <span role="status">{{ removed.label }}</span>
    <button class="secondary-button" type="button" :disabled="busy" @click="$emit('undoDelete')">{{ $t('撤销') }}</button>
    <button class="tracker-action-close" type="button" :aria-label="$t('关闭')" :title="$t('关闭')"
      @click="$emit('dismissRemoved')"><X :size="14" aria-hidden="true" /></button>
  </div>
  <div v-else-if="done" class="tracker-action-bar">
    <span role="status">{{ done.label }}</span>
    <button class="secondary-button" type="button" :disabled="busy" @click="change.undo">{{ $t('撤销') }}</button>
    <button class="tracker-action-close" type="button" :aria-label="$t('关闭')" :title="$t('关闭')"
      @click="change.done.value = undefined"><X :size="14" aria-hidden="true" /></button>
  </div>
</template>
