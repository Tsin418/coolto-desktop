<script setup lang="ts">
import type { AgentTaskArtifactView } from "@desktop/types";
import AgentTaskArtifactDetail from "./AgentTaskArtifactDetail.vue";

defineProps<{ artifacts: AgentTaskArtifactView[] }>();
</script>

<template>
  <section class="task-artifacts">
    <h2>{{ $t('任务结果') }}</h2>
    <details v-for="item in artifacts" :key="item.id" :open="artifacts.length === 1">
      <summary><span><strong>{{ item.title }}</strong><small>{{ $t(item.summary) }}</small></span>
        <time :datetime="item.createdAt">{{ new Date(item.createdAt).toLocaleString($locale()) }}</time></summary>
      <AgentTaskArtifactDetail :artifact="item" />
    </details>
  </section>
</template>

<style scoped>
.task-artifacts { display: grid; gap: 5px; } .task-artifacts h2 { margin: 0; font-size: 14px; }
.task-artifacts details { padding: 10px 0; border-bottom: 1px solid var(--border); }
.task-artifacts summary { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 14px; cursor: pointer; }
.task-artifacts summary:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; border-radius: 4px; }
.task-artifacts summary > span { display: grid; gap: 3px; min-width: 0; overflow-wrap: anywhere; }
.task-artifacts small, .task-artifacts time { color: var(--muted); font-size: 12px; } .task-artifacts time { white-space: nowrap; }
</style>
