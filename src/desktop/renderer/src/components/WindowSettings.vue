<script setup lang="ts">
import { onMounted, ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";

const props = defineProps<{ api: DesktopApi }>();
const alwaysOnTop = ref(false);
const closeToTray = ref(true);
const error = ref<string>();

onMounted(() => void props.api.window.desktopPrefs().then((prefs) => {
  alwaysOnTop.value = prefs.alwaysOnTop;
  closeToTray.value = prefs.closeToTray;
}).catch(() => undefined));

async function change(event: Event, save: (checked: boolean) => Promise<{ alwaysOnTop: boolean; closeToTray: boolean }>): Promise<void> {
  const box = event.target as HTMLInputElement;
  error.value = undefined;
  try {
    const prefs = await save(box.checked);
    alwaysOnTop.value = prefs.alwaysOnTop;
    closeToTray.value = prefs.closeToTray;
  } catch (cause: unknown) {
    box.checked = !box.checked;
    error.value = ipcErrorText(cause, "设置没有保存，请重试");
  }
}
</script>

<template>
  <label class="settings-toggle">
    <input type="checkbox" :checked="alwaysOnTop" @change="change($event, api.window.setAlwaysOnTop)">
    <span>
      <strong>{{ $t('窗口置顶') }}</strong>
      <small>{{ $t('填表时让主窗口保持在最前，方便对照简历和经历。') }}</small>
    </span>
  </label>
  <label v-if="api.platform !== 'darwin'" class="settings-toggle">
    <input type="checkbox" :checked="closeToTray" @change="change($event, api.window.setCloseToTray)">
    <span>
      <strong>{{ $t('关闭窗口后留在系统托盘') }}</strong>
      <small>{{ $t('提醒和正在运行的任务会继续。关闭这一项后，点窗口的关闭按钮会退出 Coolto。') }}</small>
    </span>
  </label>
  <p v-if="error" class="form-error" role="alert">{{ error }}</p>
</template>
