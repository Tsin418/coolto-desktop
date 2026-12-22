<script setup lang="ts">
import { CalendarDays, ExternalLink, LoaderCircle } from "@lucide/vue";
import { computed, onMounted, shallowRef } from "vue";

import type { CalendarStatusView, DesktopApi } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";

const props = defineProps<{ api: DesktopApi }>();
const status = shallowRef<CalendarStatusView>();
const busy = shallowRef(false);
const error = shallowRef<string>();
const systemCalendar = computed(() => props.api.platform === "darwin" && status.value?.supported !== false);

onMounted(() => { if (props.api.platform === "darwin") void load(); });

async function load(): Promise<void> {
  error.value = undefined;
  try { status.value = await props.api.calendar.status(); }
  catch (cause) { error.value = ipcErrorText(cause); }
}

async function enable(): Promise<void> {
  busy.value = true;
  error.value = undefined;
  try { status.value = await props.api.calendar.requestAccess("write_only"); }
  catch (cause) { error.value = ipcErrorText(cause); }
  finally { busy.value = false; }
}

async function openSettings(): Promise<void> {
  error.value = undefined;
  try { await props.api.calendar.openSystemSettings(); }
  catch (cause) { error.value = ipcErrorText(cause); }
}
</script>

<template>
  <section class="settings-section">
    <div class="settings-section-title icon-label">
      <CalendarDays :size="15" :stroke-width="1.8" aria-hidden="true" />
      <h3>{{ $t('面试与日历') }}</h3>
    </div>
    <p class="settings-section-desc">
      {{ $t('在投递的“日程”里，可以把面试存成日历文件（.ics），或直接用默认的日历应用打开。改期后重新打开同一场面试即可更新；有些日历会另存一份，需要删掉旧的。') }}
    </p>
    <p v-if="systemCalendar" class="settings-section-desc">
      {{ $t('先申请仅写入权限，把你确认的面试添加到系统日历；改期或取消已有事件时才会请求完整权限。') }}
    </p>
    <p v-else class="settings-section-desc">
      {{ $t('这台电脑上没有直接写入系统日历的功能，请使用日历文件。') }}
    </p>
    <p v-if="systemCalendar && status" class="settings-section-desc" role="status">
      {{ $t(status.message) }}
    </p>
    <div v-if="systemCalendar" class="settings-section-actions">
      <button v-if="!status || status.authorization === 'not_determined'"
        class="secondary-button" type="button" :disabled="busy" @click="enable">
        <LoaderCircle v-if="busy" class="spin" :size="14" aria-hidden="true" />
        {{ $t('允许写入系统日历') }}
      </button>
      <button v-else class="secondary-button" type="button" @click="openSettings">
        <ExternalLink :size="14" aria-hidden="true" />{{ $t('在系统设置中管理') }}
      </button>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  </section>
</template>
