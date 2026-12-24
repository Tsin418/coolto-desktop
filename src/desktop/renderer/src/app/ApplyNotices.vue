<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, watch } from "vue";

import type { AppShell } from "./use-app-shell";

/** On the page under the closed panel: a queue that waits, and the application just recorded. */
const props = defineProps<{ shell: AppShell }>();
const { activeView, applyingJobId, applyQueue, recordedApplication, endApplyQueue, resumeApplyQueue, showRecorded } = props.shell;
const { state, summary } = applyQueue;
const hidden = computed(() => Boolean(applyingJobId.value || summary.value));
// The notice belongs to the page the job was applied from.
watch(activeView, () => { recordedApplication.value = undefined; });
</script>

<template>
  <div v-if="!hidden && (state || recordedApplication)" class="apply-notices" :class="{ 'in-chat': activeView === 'chat' }">
    <div v-if="recordedApplication" class="apply-notice" data-testid="apply-recorded">
      <span>{{ $tf('已记录投递：{name}', { name: recordedApplication.name }) }}</span>
      <button type="button" class="small-secondary-button" @click="showRecorded(recordedApplication.applicationId)">{{ $t('查看投递') }}</button>
      <button type="button" class="apply-icon" :aria-label="$t('关闭')" :title="$t('关闭')" @click="recordedApplication = undefined">
        <X :size="15" aria-hidden="true" />
      </button>
    </div>
    <div v-if="state" class="apply-notice" data-testid="apply-queue-paused">
      <span>{{ $tf('连续投递停在第 {index} 个，共 {count} 个', { index: state.index + 1, count: state.ids.length }) }}</span>
      <button type="button" class="small-secondary-button" @click="resumeApplyQueue">{{ $t('继续') }}</button>
      <button type="button" class="small-secondary-button" @click="endApplyQueue">{{ $t('结束') }}</button>
    </div>
  </div>
</template>
