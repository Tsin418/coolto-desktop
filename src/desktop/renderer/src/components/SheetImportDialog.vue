<script setup lang="ts">
/** Brings in the applications a user has kept in a spreadsheet. Everything is read on this computer. */
import { FileUp } from "@lucide/vue";
import { ref, useTemplateRef } from "vue";

import type { ApplicationRecord } from "@desktop/types";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { startSheetImport } from "../tracker/use-sheet-batch";
import { useSheetPreview } from "../tracker/use-sheet-preview";
import SheetImportPreview from "./SheetImportPreview.vue";
import SheetRecentImports from "./SheetRecentImports.vue";

const props = defineProps<{ applications: readonly ApplicationRecord[] }>();
const emit = defineEmits<{ close: [] }>();
const preview = useSheetPreview(() => props.applications);
const { chosen, error, gaps, loaded } = preview;
const text = ref("");
const picker = useTemplateRef<HTMLInputElement>("picker");
useEscapeLayer(() => true, () => emit("close"), { dialog: true });

/** A pasted table goes straight to the preview; one that is typed waits for the button. */
function pasted(event: ClipboardEvent): void {
  const clipboard = event.clipboardData?.getData("text/plain") ?? "";
  if (text.value.trim() || !clipboard.includes("\n")) return;
  event.preventDefault();
  text.value = clipboard;
  preview.paste(clipboard);
}
async function choose(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const [file] = input.files ?? [];
  if (file) await preview.open(file);
  input.value = "";
}
function confirm(): void {
  void startSheetImport(chosen.value.map((row) => row.record));
  emit("close");
}
</script>

<template>
  <div class="dialog-backdrop">
    <section class="dialog-card sheet-dialog" :class="{ previewing: loaded }" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <h2 id="sheet-title">{{ $t('从表格导入') }}</h2>
      <template v-if="!loaded">
        <p>{{ $t('在 Excel、WPS、飞书表格或 Notion 里选中投递记录（最好带表头），复制后粘贴到下面。') }}</p>
        <textarea v-model="text" class="sheet-paste" rows="10" autofocus spellcheck="false" :aria-label="$t('粘贴表格内容')"
          :placeholder="$t('公司　岗位　投递日期　状态　……')" data-testid="sheet-paste" @paste="pasted" />
        <input ref="picker" class="sr-only" type="file" accept=".csv,.tsv,.txt,.xlsx" tabindex="-1" aria-hidden="true" data-testid="sheet-file" @change="choose" />
        <SheetRecentImports @undo="emit('close')" />
      </template>
      <SheetImportPreview v-else :preview="preview" />
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div v-if="loaded && gaps.length" class="sheet-gaps" role="status" data-testid="sheet-gaps">
        <p v-for="gap in gaps" :key="gap">{{ gap }}</p>
      </div>
      <div class="dialog-actions">
        <button v-if="!loaded" class="secondary-button icon-label sheet-pick" type="button" @click="picker?.click()">
          <FileUp :size="14" aria-hidden="true" />{{ $t('选文件（.csv 或 .xlsx）') }}
        </button>
        <button v-else class="secondary-button sheet-pick" type="button" @click="preview.back()">{{ $t('重新粘贴') }}</button>
        <button class="secondary-button" type="button" @click="emit('close')">{{ $t('取消') }}</button>
        <button v-if="!loaded" class="primary-button" type="button" :disabled="!text.trim()" @click="preview.paste(text)">{{ $t('下一步') }}</button>
        <button v-else class="primary-button" type="button" :disabled="!chosen.length" data-testid="sheet-import" @click="confirm">
          {{ $tf('导入 {count} 条', { count: chosen.length }) }}
        </button>
      </div>
    </section>
  </div>
</template>
