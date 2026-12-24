<script setup lang="ts">
/** The imports that can still be taken back, also after a restart. Found where importing starts. */
import { nextTick, shallowRef, useTemplateRef, watch } from "vue";

import type { SheetImportBatch } from "@desktop/types";
import { localeCode } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { sheetBusy, sheetChanges, undoSheetImport } from "../tracker/use-sheet-batch";

const emit = defineEmits<{ undo: [] }>();
const batches = shallowRef<SheetImportBatch[]>([]);
/** The one that waits for a second click. */
const asked = shallowRef<string>();
const list = useTemplateRef<HTMLElement>("list");

// An import can come to its end while this is open. Without the list there is nothing to offer;
// importing works all the same.
watch(sheetChanges, async () => {
  batches.value = await desktopApi.applications.importBatches.list().catch(() => []);
}, { immediate: true });

const when = (iso: string): string => new Date(iso).toLocaleString(localeCode(), { dateStyle: "medium", timeStyle: "short", hourCycle: "h23" });

/** The buttons change places, so the focus is moved along with the question. */
async function ask(id: string | undefined, from = asked.value): Promise<void> {
  asked.value = id;
  await nextTick();
  list.value?.querySelector<HTMLElement>(`[data-batch="${id ?? from}"] button`)?.focus();
}

function confirm(batch: SheetImportBatch): void {
  void undoSheetImport(batch);
  emit("undo");
}
</script>

<template>
  <section v-if="batches.length" ref="list" class="sheet-recent" aria-labelledby="sheet-recent-title" data-testid="sheet-recent">
    <h3 id="sheet-recent-title">{{ $t('最近导入的') }}</h3>
    <ul class="app-scrollbar">
      <li v-for="batch in batches" :key="batch.id" :data-batch="batch.id">
        <span>{{ $tf('{when} · {count} 条', { when: when(batch.createdAt), count: batch.items.length }) }}
          <small>{{ asked === batch.id ? $t('这些记录会删掉，导入后改过的会留着') : batch.items[0]?.label }}</small></span>
        <template v-if="asked === batch.id">
          <button class="small-primary-button" type="button" data-testid="sheet-recent-confirm" @click="confirm(batch)">{{ $t('确认撤销') }}</button>
          <button class="small-secondary-button" type="button" @click="ask(undefined)">{{ $t('不撤销') }}</button>
        </template>
        <button v-else class="small-secondary-button" type="button" :disabled="sheetBusy()" data-testid="sheet-recent-undo"
          @click="ask(batch.id)">{{ $t('撤销这批') }}</button>
      </li>
    </ul>
  </section>
</template>
