<script setup lang="ts">
import { Download, FileText, FileUp, ShieldCheck, X } from "@lucide/vue";
import { nextTick, ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import { BUNDLED_PRIVACY_POLICY, PRIVACY_POLICY_CONTENT } from "../../../../privacy/policy.js";
import ClearBrowserData from "./ClearBrowserData.vue";
import ClearLocalData from "./ClearLocalData.vue";
import DataExportDialog from "./DataExportDialog.vue";
import DataRestoreDialog from "./DataRestoreDialog.vue";

defineProps<{ api: DesktopApi }>();
const policyOpen = ref(false);
const policyDialog = ref<HTMLElement>();
const policyTrigger = ref<HTMLButtonElement>();
const exportOpen = ref(false);
const restoreOpen = ref(false);

async function openPolicy(): Promise<void> {
  policyOpen.value = true;
  await nextTick();
  policyDialog.value?.querySelector<HTMLElement>("[data-privacy-policy-initial-focus]")?.focus();
}

function closePolicy(): void {
  const trigger = policyTrigger.value;
  policyOpen.value = false;
  void nextTick(() => trigger?.focus());
}

function policyKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closePolicy();
    return;
  }
  if (event.key !== "Tab" || !policyDialog.value) return;
  event.stopPropagation();
  const focusable = [...policyDialog.value.querySelectorAll<HTMLElement>(
    "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex='-1'])",
  )].filter((element) => !element.hidden && element.getAttribute("aria-hidden") !== "true");
  const first = focusable[0];
  const last = focusable.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

</script>

<template>
  <section class="settings-section privacy-data-section">
    <div class="settings-section-title icon-label">
      <ShieldCheck :size="15" :stroke-width="1.8" aria-hidden="true" />
      <h3>{{ $t('隐私与数据') }}</h3>
    </div>
    <p class="settings-section-desc">
      {{ $t('开源 Desktop 的数据只在本机。换电脑时，可以在这里导出，再到新电脑上恢复。') }}
    </p>
    <p class="settings-section-desc">
      {{ $t('发送给模型前，会使用当前对话、你明确引用或上传的材料，以及完成该任务所需的岗位、经历或简历摘录；不会上传本机绝对路径或登录凭据。') }}
    </p>
    <div class="privacy-data-actions privacy-data-section-actions">
      <button ref="policyTrigger" class="secondary-button" type="button" @click="openPolicy">
        <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('查看当前隐私政策') }}</span>
      </button>
      <button
        data-export-trigger
        class="secondary-button"
        type="button"
        @click="exportOpen = true"
      >
        <Download :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('导出本机数据') }}</span>
      </button>
      <button class="secondary-button" type="button" @click="restoreOpen = true">
        <FileUp :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('从导出文件恢复') }}</span>
      </button>
    </div>
    <DataExportDialog v-if="exportOpen" :api="api" @close="exportOpen = false" />
    <DataRestoreDialog v-if="restoreOpen" :api="api" @close="restoreOpen = false" />
    <ClearBrowserData :clear="api.data.clearBrowser" />
    <ClearLocalData :clear="api.data.clearLocal" />
    <div v-if="policyOpen" class="dialog-backdrop privacy-data-backdrop" @mousedown.self="closePolicy">
      <section
        ref="policyDialog"
        class="dialog-card privacy-data-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="privacy-policy-title"
        aria-describedby="privacy-policy-description"
        @keydown="policyKeydown"
      >
        <header class="privacy-data-dialog-header">
          <div>
            <h2 id="privacy-policy-title">{{ $t('当前隐私政策') }}</h2>
            <p id="privacy-policy-description">{{ $t('随 App 提供的政策信息') }}</p>
          </div>
          <button
            class="icon-button"
            type="button"
            data-privacy-policy-initial-focus
            :aria-label="$t('关闭')"
            :title="$t('关闭')"
            @click="closePolicy"
          >
            <X :size="17" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </header>
        <dl class="privacy-policy-metadata">
          <div>
            <dt>{{ $t('政策版本') }}</dt>
            <dd>{{ BUNDLED_PRIVACY_POLICY.policyVersion }}</dd>
          </div>
          <div>
            <dt>{{ $t('生效时间') }}</dt>
            <dd>{{ new Date(BUNDLED_PRIVACY_POLICY.effectiveAt).toLocaleDateString($locale(), { timeZone: 'UTC' }) }}</dd>
          </div>
        </dl>
        <p class="privacy-policy-content">
          <span v-for="line in PRIVACY_POLICY_CONTENT" :key="line">{{ $t(line) }}</span>
        </p>
        <div class="privacy-data-actions">
          <button class="secondary-button" type="button" @click="closePolicy">{{ $t('关闭') }}</button>
        </div>
      </section>
    </div>
  </section>
</template>
