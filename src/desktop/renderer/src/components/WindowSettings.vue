<script setup lang="ts">
import { onMounted, ref } from "vue";

import type { DesktopApi, DesktopShellPrefs } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";

const props = defineProps<{ api: DesktopApi }>();
const alwaysOnTop = ref(false);
const closeToTray = ref(true);
const hideNames = ref(false);
/** Undefined where starting with the computer is not offered. */
const openAtLogin = ref<boolean>();
const error = ref<string>();

function show(prefs: DesktopShellPrefs): void {
  alwaysOnTop.value = prefs.alwaysOnTop;
  closeToTray.value = prefs.closeToTray;
  hideNames.value = prefs.hideNoticeNames === true;
  openAtLogin.value = prefs.openAtLogin;
}

onMounted(() => void props.api.window.desktopPrefs().then(show).catch(() => undefined));

async function change(event: Event, save: (checked: boolean) => Promise<DesktopShellPrefs>): Promise<void> {
  const box = event.target as HTMLInputElement;
  error.value = undefined;
  try {
    show(await save(box.checked));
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
  <label class="settings-toggle">
    <input type="checkbox" :checked="hideNames" data-testid="hide-notice-names"
      @change="change($event, api.window.setHideNoticeNames)">
    <span>
      <strong>{{ $t('通知里不显示公司和岗位') }}</strong>
      <small>{{ $t('系统通知只写时间和“有一个日程”，在公司或投屏时别人看不出是求职。') }}</small>
    </span>
  </label>
  <label v-if="openAtLogin !== undefined" class="settings-toggle">
    <input type="checkbox" :checked="openAtLogin" data-testid="open-at-login"
      @change="change($event, api.window.setOpenAtLogin)">
    <span>
      <strong>{{ $t('开机后自动在后台打开') }}</strong>
      <small>{{ $t('Coolto 开着时才会提醒。打开这一项，开机后不用自己启动也能收到。') }}</small>
    </span>
  </label>
  <p v-if="error" class="form-error" role="alert">{{ error }}</p>
</template>
