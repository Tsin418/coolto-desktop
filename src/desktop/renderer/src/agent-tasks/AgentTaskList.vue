<script setup lang="ts">
import { Archive, Bot, CircleAlert, CircleCheck, Pause, Play } from "@lucide/vue";
import { computed } from "vue";

import type { AgentTaskView } from "@desktop/types";
import { vRoving } from "../lib/roving-list";
import { taskStateLabel } from "./agent-task-labels";

const props = defineProps<{
  tasks: readonly AgentTaskView[];
  selectedId: string | undefined;
}>();
defineEmits<{ select: [taskId: string] }>();

const groups = computed(() => [
  { label: "", tasks: props.tasks.filter((task) => !task.retired) },
  { label: "已停用的旧任务", tasks: props.tasks.filter((task) => task.retired) },
].filter((group) => group.tasks.length > 0));

function statusIcon(status: AgentTaskView["status"]) {
  if (status === "running") return Play;
  if (["completed", "partially_completed"].includes(status)) return CircleCheck;
  if (["failed", "canceled", "expired"].includes(status)) return CircleAlert;
  if (["paused", "waiting"].includes(status)) return Pause;
  return Bot;
}
</script>

<template>
  <div v-roving="'.task-row'" class="task-list" role="listbox" :aria-label="$t('任务列表')">
    <div v-for="group in groups" :key="group.label" class="task-group" role="group"
      :aria-label="group.label ? $t(group.label) : $t('任务列表')">
      <p v-if="group.label" class="task-group-label" aria-hidden="true">{{ $t(group.label) }}</p>
      <button
        v-for="task in group.tasks"
        :key="task.id"
        class="task-row"
        :class="{ active: task.id === selectedId }"
        type="button"
        role="option"
        :aria-selected="task.id === selectedId"
        @click="$emit('select', task.id)"
      >
        <component :is="task.retired ? Archive : statusIcon(task.status)" :size="15" :stroke-width="1.8" aria-hidden="true" />
        <span class="task-copy">
          <strong>{{ task.goal }}</strong>
          <small>{{ $t(taskStateLabel(task)) }} · {{ new Date(task.updatedAt).toLocaleString($locale()) }}</small>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.task-list { display: grid; align-content: start; gap: 14px; padding: 8px; }
.task-group { display: grid; gap: 3px; }
.task-group-label { margin: 0; padding: 6px 10px 3px; color: var(--muted); font-size: 12px; }
.task-row { width: 100%; display: grid; grid-template-columns: 18px minmax(0, 1fr); gap: 9px;
  align-items: start; padding: 10px; border: 0; border-radius: 9px; color: var(--text-soft);
  background: transparent; text-align: left; cursor: pointer; }
.task-row:hover, .task-row:focus-visible { background: var(--surface-hover); color: var(--text); }
.task-row.active { background: var(--surface-strong); color: var(--text); }
.task-copy { min-width: 0; display: grid; gap: 4px; }
.task-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; }
.task-copy small { color: var(--muted); font-size: 11px; }
</style>
