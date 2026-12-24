<script setup lang="ts">
import { Bot } from "@lucide/vue";
import { shallowRef, watch } from "vue";

import { desktopApi } from "../lib/desktop-api";
import { taskOfChat } from "./task-of-chat";

const props = defineProps<{ conversationId: string }>();
const emit = defineEmits<{ open: [taskId: string] }>();
/** null: the task was deleted; undefined: not known (yet). */
const taskId = shallowRef<string | null>();

watch(() => props.conversationId, async (id) => {
  taskId.value = undefined;
  const found = await taskOfChat(desktopApi, id).catch(() => undefined);
  if (id === props.conversationId) taskId.value = found;
}, { immediate: true });
</script>

<template>
  <div v-if="taskId !== undefined" class="task-chat-note">
    <Bot :size="18" aria-hidden="true" />
    <p>{{ $t(taskId ? '这是后台任务用的对话。它找到的东西和结果都在任务页。' : '这是后台任务用过的对话，那个任务已经删除了。') }}</p>
    <button v-if="taskId" class="secondary-button" type="button" @click="emit('open', taskId)">{{ $t('查看任务') }}</button>
  </div>
</template>

<style scoped>
.task-chat-note { display: grid; justify-items: center; gap: 12px; max-width: 420px; margin: 96px auto 0; color: var(--muted); text-align: center; }
.task-chat-note p { margin: 0; }
</style>
