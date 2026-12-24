<script setup lang="ts">
import { CircleAlert, LoaderCircle } from "@lucide/vue";
import { watch } from "vue";

import { useBackgroundTasks } from "../agent-tasks/use-background-tasks";
import { translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import { desktopApi } from "../lib/desktop-api";

defineProps<{ active: boolean }>();
defineEmits<{ open: [taskId: string] }>();

const { state } = useBackgroundTasks(desktopApi);

const text = () => state.value?.kind === "waiting"
  ? translateFormat("{count} 个后台任务在等你确认", { count: state.value.count })
  : translateFormat("{count} 个后台任务正在运行", { count: state.value?.count ?? 0 });

watch(() => state.value?.kind === "waiting" ? state.value.count : 0, (waiting, before) => {
  if (waiting > before) announce(text());
});
</script>

<template>
  <button
    v-if="state"
    class="sidebar-task-status icon-label"
    :class="{ waiting: state.kind === 'waiting', active }"
    type="button"
    data-testid="sidebar-task-status"
    :aria-current="active ? 'page' : undefined"
    @click="$emit('open', state.taskId)"
  >
    <CircleAlert v-if="state.kind === 'waiting'" :size="15" :stroke-width="1.8" aria-hidden="true" />
    <LoaderCircle v-else class="spin" :size="15" :stroke-width="1.8" aria-hidden="true" />
    <span>{{ text() }}</span>
  </button>
</template>
