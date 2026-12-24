<script setup lang="ts">
import type { AgentTaskActivityView } from "@desktop/types";
import { actionProblemLabel, actionStatusLabel, activityLabel } from "./agent-task-labels";
import { stepRows } from "./step-rows";

defineProps<{ activity: AgentTaskActivityView[] }>();
</script>

<template>
  <section class="task-activity">
    <p v-if="activity.length === 0">{{ $t('还没有做过什么') }}</p>
    <ol v-else>
      <li v-for="{ step: item, count } in stepRows(activity)" :key="item.id">
        <span class="activity-dot" aria-hidden="true" />
        <div>
          <strong>{{ $t(activityLabel(item)) }}</strong>
          <p v-if="actionProblemLabel(item.errorCode)">{{ $t(actionProblemLabel(item.errorCode)!) }}</p>
          <small>{{ $t(actionStatusLabel(item.status)) }}<template v-if="count > 1"> · {{ $tf('{count} 次', { count }) }}</template><template v-if="item.detail"> · {{ item.detail }}</template> · {{ new Date(item.occurredAt).toLocaleString($locale()) }}</small>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.task-activity ol { display: grid; gap: 4px; margin: 0; padding: 0; list-style: none; }
.task-activity li { display: grid; grid-template-columns: 12px minmax(0, 1fr); gap: 10px; padding: 9px 0; }
.activity-dot { width: 7px; height: 7px; margin-top: 6px; border-radius: 50%; background: var(--muted); }
.task-activity p, .task-activity small { margin: 3px 0 0; color: var(--muted); overflow-wrap: anywhere; }
.task-activity small { font-size: 12px; }
</style>
