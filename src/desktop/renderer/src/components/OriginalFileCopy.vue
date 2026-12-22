<script setup lang="ts">
import { Download, ExternalLink, FolderOpen } from "@lucide/vue";
import { ref } from "vue";

import type { OriginalFileReference } from "@desktop/types/original-files";
import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";

// Spelled out: the template compiler cannot follow an imported type here.
const props = defineProps<{ kind: OriginalFileReference["kind"]; id: string }>();
const busy = ref(false);
const saved = ref<string>();
const error = ref<string>();

async function run(work: (file: OriginalFileReference) => Promise<void>): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = undefined;
  try {
    await work({ kind: props.kind, id: props.id });
  } catch (cause) {
    error.value = ipcErrorText(cause);
  } finally {
    busy.value = false;
  }
}

function saveCopy(): Promise<void> {
  return run(async (file) => {
    const copy = await desktopApi.originalFiles.saveCopy(file);
    if (copy) saved.value = copy.filename;
  });
}
</script>

<template>
  <div class="original-file-copy">
    <p>{{ $t('原件加密保存在 Coolto 里，其他程序不能直接打开。要查看或发送，请另存一份。') }}</p>
    <div class="original-file-copy-actions">
      <button class="secondary-button icon-label" type="button" :disabled="busy" @click="saveCopy">
        <Download :size="14" aria-hidden="true" />{{ $t('另存一份…') }}
      </button>
      <template v-if="saved">
        <button class="secondary-button icon-label" type="button" :disabled="busy" @click="run(desktopApi.originalFiles.openCopy)">
          <ExternalLink :size="14" aria-hidden="true" />{{ $t('打开') }}
        </button>
        <button class="secondary-button icon-label" type="button" :disabled="busy" @click="run(desktopApi.originalFiles.showCopy)">
          <FolderOpen :size="14" aria-hidden="true" />{{ $t('在文件夹中显示') }}
        </button>
      </template>
    </div>
    <p v-if="error" class="original-file-copy-error" role="alert">{{ error }}</p>
    <p v-else-if="saved" role="status">{{ $tf('已另存为“{name}”', { name: saved }) }}</p>
  </div>
</template>
