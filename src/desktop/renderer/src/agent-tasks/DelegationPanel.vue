<script setup lang="ts">
import { ListChecks, LoaderCircle, MessageSquareText, Play, X } from "@lucide/vue";
import { nextTick, shallowRef, useTemplateRef } from "vue";
import { keepCardInput } from "../components/keep-card-input";

import type { DesktopApprovalDecision, DesktopApprovalRequest } from "@desktop/types";
import TaskReview from "./TaskReview.vue";

const props = defineProps<{ request: DesktopApprovalRequest; busy?: boolean }>();
const emit = defineEmits<{ decide: [decision: DesktopApprovalDecision] }>();
const editing = shallowRef(false);
const instruction = shallowRef("");
const input = useTemplateRef<HTMLTextAreaElement>("instructionInput");

async function edit(): Promise<void> {
  editing.value = true;
  await nextTick();
  input.value?.focus();
}

function submitEdit(): void {
  const text = instruction.value.trim();
  if (text) emit("decide", { type: "custom", text });
}

keepCardInput(() => props.request.id, [editing, instruction]);
</script>

<template>
  <section
    class="delegation-panel"
    data-testid="delegation-panel"
    :data-approval-action-type="request.actionType"
  >
    <header class="delegation-heading">
      <ListChecks :size="18" :stroke-width="1.8" aria-hidden="true" />
      <div><h3>{{ $t(request.title) }}</h3><p>{{ $t(request.description) }}</p></div>
    </header>
    <TaskReview v-if="request.preview.agentTask" :review="request.preview.agentTask" />
    <div class="delegation-actions">
      <button data-testid="approval-accept" class="primary-button" type="button" :disabled="busy" @click="emit('decide', { type: 'accept' })">
        <LoaderCircle v-if="busy" class="spin" :size="16" aria-hidden="true" />
        <Play v-else :size="15" aria-hidden="true" />
        {{ $t(busy ? '正在处理…' : '开始') }}
      </button>
      <button class="secondary-button" type="button" :disabled="busy" :aria-expanded="editing" @click="edit"><MessageSquareText :size="15" aria-hidden="true" />{{ $t('改一改') }}</button>
      <button class="secondary-button" type="button" :disabled="busy" @click="emit('decide', { type: 'reject' })"><X :size="15" aria-hidden="true" />{{ $t('取消') }}</button>
    </div>
    <div v-if="editing" class="delegation-edit">
      <textarea ref="instructionInput" v-model="instruction" rows="3" :aria-label="$t('想怎么改')" :placeholder="$t('说说想怎么改，例如：只看上海的岗位、只运行 3 天')" />
      <button class="secondary-button" type="button" :disabled="!instruction.trim() || busy" @click="submitEdit">{{ $t('按这个改') }}</button>
    </div>
  </section>
</template>

<style scoped>
.delegation-panel { display: grid; gap: 16px; width: min(680px, 100%); margin: 14px 0; padding: 18px; border-radius: 13px; background: var(--surface); }
.delegation-heading { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: 10px; align-items: start; }
.delegation-heading svg { margin-top: 2px; }
.delegation-heading h3 { margin: 0; font-family: var(--font-ui); font-size: 16px; }
.delegation-heading p { margin: 4px 0 0; color: var(--text-soft); font-size: 13px; }
.delegation-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.delegation-edit { display: grid; gap: 8px; }
.delegation-edit textarea { resize: vertical; border: 1px solid var(--border); border-radius: 8px; padding: 9px;
  background: var(--bg); color: var(--text); font: inherit; }
.delegation-edit .secondary-button { justify-self: end; }
</style>
