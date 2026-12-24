<script setup lang="ts">
import { RotateCcw, X } from "@lucide/vue";
import { onMounted, shallowRef } from "vue";

import type { AgentTaskProposalView, AgentTaskView, DesktopApi } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { proposalReview } from "./proposal-review";
import TaskReview from "./TaskReview.vue";
import { useLoopDialogFocus } from "./use-loop-dialog-focus";

const props = defineProps<{ api: DesktopApi; task: AgentTaskView }>();
const emit = defineEmits<{ close: []; started: [taskId: string] }>();
const proposal = shallowRef<AgentTaskProposalView>();
const busy = shallowRef(true);
const error = shallowRef<string>();
function dismiss(): void { if (!busy.value || !proposal.value) emit("close"); }
const focus = useLoopDialogFocus(dismiss);

onMounted(async () => {
  try { proposal.value = await props.api.agentTasks.prepareRetry(props.task.id); }
  catch (cause) { error.value = ipcErrorText(cause); }
  finally { busy.value = false; }
});

async function start(): Promise<void> {
  if (!proposal.value || busy.value) return;
  busy.value = true;
  error.value = undefined;
  try {
    const created = await props.api.agentTasks.executeProposal(proposal.value.id);
    // The old task can never run again; a live leftover would only sit next to the new one.
    if (!props.task.terminalAt) await props.api.agentTasks.cancel(props.task.id).catch(() => undefined);
    emit("started", created.task.id);
  } catch (cause) {
    error.value = ipcErrorText(cause);
    busy.value = false;
  }
}
</script>

<template>
  <div class="dialog-backdrop loop-dialog-backdrop" @mousedown.self="dismiss">
    <section ref="dialog" class="dialog-card loop-dialog app-scrollbar" role="dialog" aria-modal="true"
      aria-labelledby="retry-task-title" @keydown="focus.keydown">
      <header class="loop-dialog-header"><div>
        <span class="loop-dialog-icon"><RotateCcw :size="17" aria-hidden="true" /></span>
        <div><h2 id="retry-task-title">{{ $t('重新开始任务') }}</h2>
          <p>{{ $t('会照原来的设置新建一个任务，原来的留在列表里。') }}</p></div>
      </div><button class="icon-button" type="button" data-loop-initial-focus :aria-label="$t('关闭')" :title="$t('关闭')" @click="dismiss"><X :size="17" aria-hidden="true" /></button></header>
      <TaskReview v-if="proposal" class="loop-review" :review="proposalReview(proposal)" />
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <footer class="dialog-actions loop-dialog-actions">
        <button class="secondary-button" type="button" :disabled="busy && Boolean(proposal)" @click="dismiss">{{ $t('取消') }}</button>
        <button class="primary-button" type="button" :disabled="busy || !proposal" @click="start">{{ $t(busy ? '正在处理…' : '开始') }}</button>
      </footer>
    </section>
  </div>
</template>
