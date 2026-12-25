<script setup lang="ts">
/** How far an import is, what came of it, and the way to take it back. */
import { computed, watch } from "vue";

import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { sheetExported } from "../tracker/sheet-export";
import { sheetBatch, sheetChanges, stopSheetBatch, undoSheetImport } from "../tracker/use-sheet-batch";

const emit = defineEmits<{ changed: [] }>();
watch(sheetChanges, () => emit("changed"));

const running = computed(() => sheetBatch.value?.phase === "saving" || sheetBatch.value?.phase === "undoing"
  ? sheetBatch.value : undefined);
const ended = computed(() => {
  const batch = sheetBatch.value;
  if (batch?.phase === "saved") {
    const { created, failed } = batch.outcome;
    const skipped = batch.total - created.length - failed.length;
    const parts = [translateFormat("已导入 {count} 条", { count: created.length })];
    if (skipped) parts.push(translateFormat("停下了，还有 {count} 条没有导入", { count: skipped }));
    const [first] = failed;
    if (first) {
      parts.push(translateFormat("{count} 条没存成：{label}（{reason}）", {
        count: failed.length, label: first.label, reason: ipcErrorText(first.reason, translate("保存投递记录失败")),
      }));
    }
    return { parts, undo: created.length > 0, failed: failed.length > 0 };
  }
  if (batch?.phase === "undone") {
    const { removed, gone, kept, failed, jobsKept } = batch.outcome;
    const parts = [translateFormat("已撤销 {count} 条", { count: removed })];
    if (kept.length) parts.push(translateFormat("{count} 条导入后改过，留着没删：{label}", { count: kept.length, label: kept[0]!.label }));
    if (gone) parts.push(translateFormat("{count} 条之前已经删掉", { count: gone }));
    const rest = batch.total - removed - gone - kept.length;
    if (rest) parts.push(translateFormat("{count} 条没有撤销", { count: rest }));
    if (jobsKept) parts.push(translateFormat("留下了 {count} 个岗位：你给它们写过话术", { count: jobsKept }));
    return { parts, undo: false, failed: failed.length > 0 };
  }
  return undefined;
});
</script>

<template>
  <div v-if="running" class="sheet-bar" data-testid="sheet-batch">
    <span role="status">{{ running.phase === 'saving' ? $tf('正在导入 {done} / {total}', { done: running.done, total: running.total }) : $tf('正在撤销 {done} / {total}', { done: running.done, total: running.total }) }}</span>
    <progress :value="running.done" :max="running.total" />
    <button class="secondary-button" type="button" :disabled="running.stopping" @click="stopSheetBatch">
      {{ running.stopping ? $t('正在停下…') : $t('停下') }}
    </button>
  </div>
  <div v-else-if="ended" class="sheet-bar" :class="{ failed: ended.failed }" data-testid="sheet-batch">
    <span role="status">{{ ended.parts.join(' · ') }}</span>
    <button v-if="ended.undo" class="secondary-button" type="button" data-testid="sheet-undo" @click="undoSheetImport()">{{ $t('撤销这批') }}</button>
    <button class="secondary-button" type="button" @click="sheetBatch = undefined">{{ $t('知道了') }}</button>
  </div>
  <div v-if="sheetExported" class="sheet-bar" :class="{ failed: sheetExported.failed }">
    <span role="status">{{ sheetExported.text }}</span>
    <button class="secondary-button" type="button" @click="sheetExported = undefined">{{ $t('知道了') }}</button>
  </div>
</template>
