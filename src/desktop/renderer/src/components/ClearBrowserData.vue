<script setup lang="ts">
import { Globe } from "@lucide/vue";
import { ref } from "vue";

import type { LocalClearResultView } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { useClearConfirmation } from "../composables/use-clear-confirmation";

const props = defineProps<{ clear: () => Promise<LocalClearResultView["status"]> }>();
const { confirming, cancel, confirmed } = useClearConfirmation();
const clearing = ref(false);
const result = ref<LocalClearResultView["status"]>();
const error = ref<string>();

async function clearBrowser(press: MouseEvent): Promise<void> {
  result.value = undefined;
  error.value = undefined;
  if (!confirmed(press)) return;
  clearing.value = true;
  try {
    result.value = await props.clear();
  } catch (cause: unknown) {
    error.value = ipcErrorText(cause, "清除浏览器数据失败");
  } finally {
    confirming.value = false;
    clearing.value = false;
  }
}
</script>

<template>
  <div class="clear-local-data">
    <p v-if="!confirming" class="settings-section-desc">
      {{ $t('只清除内置浏览器的登录状态、Cookie 和缓存，之后要在招聘网站和网页邮箱重新登录。经历、岗位、简历、投递、对话和已下载的文件都会保留。') }}
    </p>
    <p v-else class="settings-clear-warning" role="alert">
      {{ $t('确认清除浏览器数据？内置浏览器会关闭，网页里还没提交的内容会丢失，招聘网站需要重新登录。') }}
    </p>
    <div class="settings-section-actions">
      <button v-if="confirming" ref="cancel" class="secondary-button" type="button" :disabled="clearing" @click="confirming = false">{{ $t('取消') }}</button>
      <button class="secondary-button" type="button" :disabled="clearing" @click="clearBrowser">
        <Globe :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ clearing ? $t('正在清除…') : confirming ? $t('再次确认清除') : $t('清除浏览器数据') }}</span>
      </button>
    </div>
    <p v-if="result === 'cleared'" class="settings-clear-success" role="status">{{ $t('浏览器数据已清除。') }}</p>
    <p v-if="result === 'partial_failure'" class="form-error" role="alert">{{ $t('浏览器数据没有全部清除，请重试。') }}</p>
    <p v-if="result === 'blocked'" class="form-error" role="alert">{{ $t('Agent 或浏览器操作正在运行，请完成或停止后再清除。') }}</p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </div>
</template>
