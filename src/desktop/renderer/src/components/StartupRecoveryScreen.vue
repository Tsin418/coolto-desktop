<script setup lang="ts">
import { Archive, DatabaseZap, FileUp, FolderOpen, Hourglass, RotateCw } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { startupProblemText, type StartupProblem } from "../app/startup-problem-text";
import ClearLocalData from "./ClearLocalData.vue";
import DataRestoreDialog from "./DataRestoreDialog.vue";

const props = defineProps<{ api: DesktopApi; problem: StartupProblem; busy: boolean }>();
const emit = defineEmits<{ retry: [] }>();
const text = computed(() => startupProblemText(props.problem));
const primary = ref<HTMLButtonElement>();
const restoreOpen = ref(false);
const error = ref<string>();
const movingAside = ref(false);

onMounted(() => primary.value?.focus());

async function openFolder(): Promise<void> {
  error.value = undefined;
  try {
    await props.api.data.recovery.openFolder();
  } catch (cause: unknown) {
    error.value = ipcErrorText(cause, "无法打开数据文件夹");
  }
}

async function setAside(): Promise<void> {
  if (movingAside.value) return;
  error.value = undefined;
  movingAside.value = true;
  try {
    await props.api.data.recovery.setAside();
    emit("retry");
  } catch (cause: unknown) {
    error.value = ipcErrorText(cause, "打不开的数据没能移开，没有数据被删除，请重试");
  } finally {
    movingAside.value = false;
  }
}
</script>

<template>
  <div class="privacy-screen startup-recovery">
    <section class="privacy-card" aria-labelledby="startup-recovery-title" aria-describedby="startup-recovery-detail">
      <header class="privacy-heading">
        <div class="privacy-icon" aria-hidden="true">
          <component :is="problem === 'slow' ? Hourglass : DatabaseZap" :size="20" :stroke-width="1.8" />
        </div>
        <div role="alert">
          <h1 id="startup-recovery-title">{{ $t(text.title) }}</h1>
          <p id="startup-recovery-detail">{{ $t(text.detail) }}</p>
        </div>
      </header>
      <div class="startup-recovery-actions">
        <button v-if="problem === 'slow'" ref="primary" class="primary-button" type="button" @click="api.window.quit()">
          {{ $t('退出 Coolto') }}
        </button>
        <button v-else ref="primary" class="primary-button" type="button" :disabled="busy" @click="emit('retry')">
          <RotateCw :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ $t(busy ? '正在打开…' : '再试一次') }}</span>
        </button>
        <button class="secondary-button" type="button" @click="openFolder">
          <FolderOpen :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ $t('打开数据文件夹') }}</span>
        </button>
        <button v-if="text.replaceable" class="secondary-button" type="button" :disabled="busy" @click="restoreOpen = true">
          <FileUp :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ $t('从导出文件恢复') }}</span>
        </button>
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <div v-if="text.replaceable" class="startup-recovery-clear">
        <p class="settings-section-desc">{{ $t('没有导出文件时，可以先重新开始。打不开的数据会移到数据文件夹里的 unreadable-data，不会删除；还能打开的对话和简历草稿会留在应用里。') }}</p>
        <button class="secondary-button" type="button" :disabled="busy || movingAside" @click="setAside">
          <Archive :size="14" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ $t(movingAside ? '正在移开…' : '保留旧数据，重新开始') }}</span>
        </button>
      </div>
      <div v-if="text.replaceable" class="startup-recovery-clear">
        <p class="settings-section-desc">{{ $t('不再需要这些数据时，也可以直接清除。') }}</p>
        <ClearLocalData :clear="api.data.recovery.clear" />
      </div>
    </section>
    <DataRestoreDialog v-if="restoreOpen" :api="api" @close="restoreOpen = false" />
  </div>
</template>

<style scoped>
.startup-recovery { overflow: auto; }
.startup-recovery-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.startup-recovery-clear { padding-top: 14px; border-top: 1px solid var(--border); }
</style>
