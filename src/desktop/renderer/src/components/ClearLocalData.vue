<script setup lang="ts">
import { Trash2 } from "@lucide/vue";
import { ref } from "vue";

import type { LocalClearResultView } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { reloadPage } from "../app/reload-page";
import { waitForWork } from "../app/running-work";
import { useClearConfirmation } from "../composables/use-clear-confirmation";

const props = defineProps<{ clear: () => Promise<LocalClearResultView> }>();
const { confirming, cancel, confirmed } = useClearConfirmation();
const clearing = ref(false);
const result = ref<LocalClearResultView["status"]>();
const error = ref<string>();

async function clearDevice(press: MouseEvent): Promise<void> {
  result.value = undefined;
  error.value = waitForWork();
  if (error.value || !confirmed(press)) return;
  clearing.value = true;
  try {
    result.value = (await props.clear()).status;
    if (result.value === "cleared") window.setTimeout(reloadPage, 900);
  } catch (cause: unknown) {
    error.value = ipcErrorText(cause, "清除本机数据失败");
    result.value = "partial_failure";
  } finally {
    confirming.value = false;
    clearing.value = false;
  }
}
</script>

<template>
  <div class="clear-local-data">
    <p v-if="!confirming" class="settings-section-desc">
      {{ $t('清除本机数据会删除这台电脑上的经历、岗位、简历、投递、材料、对话、草稿、任务、连接和浏览器状态，以及已保存的 API Key。“下载”文件夹中的文件不受影响。') }}
    </p>
    <p v-else class="settings-clear-warning" role="alert">
      {{ $t('确认清除本机数据？这台电脑上的求职数据、对话、连接和已保存的 API Key 都会被删除，且无法撤销。') }}
    </p>
    <div class="settings-section-actions">
      <button v-if="confirming" ref="cancel" class="secondary-button" type="button" :disabled="clearing" @click="confirming = false">{{ $t('取消') }}</button>
      <button class="secondary-button danger-text" type="button" :disabled="clearing" @click="clearDevice">
        <Trash2 :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ clearing ? $t('正在清除…') : confirming ? $t('再次确认清除') : $t('清除本机数据') }}</span>
      </button>
    </div>
    <p v-if="result === 'cleared'" class="settings-clear-success" role="status">{{ $t('本地数据已清除，正在重新加载…') }}</p>
    <p v-if="result === 'partial_failure'" class="form-error" role="alert">{{ $t('本机部分数据未能清除，请重试。') }}</p>
    <p v-if="result === 'blocked'" class="form-error" role="alert">{{ $t('助手或浏览器操作正在运行，请完成或停止后再清除。') }}</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </div>
</template>
