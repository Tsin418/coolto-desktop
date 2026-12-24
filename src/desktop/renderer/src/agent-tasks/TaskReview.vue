<script setup lang="ts">
import { Check, CircleStop, X } from "@lucide/vue";
import { computed } from "vue";

import type { AgentTaskReview } from "@desktop/types";
import { reviewLine } from "./task-review-text";

const props = defineProps<{ review: AgentTaskReview; hideGoal?: boolean }>();
const parts = computed(() => [
  { title: "会做什么", icon: Check, lines: props.review.does },
  { title: "不会做什么", icon: X, lines: props.review.doesNot },
  { title: "什么时候停", icon: CircleStop, lines: props.review.stops },
]);
</script>

<template>
  <div class="task-review">
    <p v-if="!hideGoal" class="task-review-goal">{{ review.goal }}</p>
    <section v-for="part in parts" :key="part.title">
      <h3>{{ $t(part.title) }}</h3>
      <ul>
        <li v-for="line in part.lines" :key="line.text">
          <component :is="part.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />
          <span>{{ reviewLine(line) }}</span>
        </li>
      </ul>
    </section>
    <details>
      <summary>{{ $t('更多说明') }}</summary>
      <dl>
        <div v-for="item in review.details" :key="item.label">
          <dt>{{ $t(item.label) }}</dt><dd>{{ reviewLine(item.line) }}</dd>
        </div>
      </dl>
    </details>
  </div>
</template>

<style scoped>
.task-review { display: grid; gap: 16px; }
.task-review-goal { margin: 0; color: var(--text); font-weight: 600; overflow-wrap: anywhere; }
.task-review section { display: grid; gap: 7px; }
.task-review h3 { margin: 0; color: var(--text-soft); font-family: var(--font-ui); font-size: .8125rem; font-weight: 600; }
.task-review ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.task-review li { display: grid; grid-template-columns: 16px minmax(0, 1fr); gap: 8px; align-items: start; line-height: 1.5; }
.task-review li svg { margin-top: 3px; color: var(--muted); }
.task-review li span { overflow-wrap: anywhere; }
.task-review summary { width: fit-content; color: var(--text-soft); font-size: .8125rem; cursor: pointer; }
.task-review summary:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; border-radius: 4px; }
.task-review dl { display: grid; gap: 7px; margin: 10px 0 0; font-size: .8125rem; }
.task-review dl div { display: grid; grid-template-columns: 108px minmax(0, 1fr); gap: 12px; }
.task-review dt { color: var(--muted); }
.task-review dd { margin: 0; color: var(--text-soft); overflow-wrap: anywhere; }
@media (max-width: 560px) { .task-review dl div { grid-template-columns: 1fr; gap: 2px; } }
</style>
