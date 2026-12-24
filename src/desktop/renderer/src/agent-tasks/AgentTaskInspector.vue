<script setup lang="ts">
import { ChevronLeft, ExternalLink, MessageSquareText, Pause, Play, RotateCcw } from "@lucide/vue";
import { computed, shallowRef, watch } from "vue";

import type { AgentTaskDetailView, DesktopApi } from "@desktop/types";
import { agentTaskActions } from "./agent-task-actions";
import { taskStateLabel } from "./agent-task-labels";
import AgentTaskFooter from "./AgentTaskFooter.vue";
import TaskActivity from "./TaskActivity.vue";
import TaskArtifacts from "./TaskArtifacts.vue";
import TaskLeads from "./TaskLeads.vue";
import TaskReview from "./TaskReview.vue";

const props = defineProps<{
  api: DesktopApi;
  detail: AgentTaskDetailView;
  busy: string | undefined;
  error: string | undefined;
  refresh: () => Promise<void>;
}>();
const emit = defineEmits<{
  action: [value: "start" | "resume" | "pause" | "cancel"];
  openBrowser: [];
  openConversation: [conversationId: string];
  openLead: [url: string];
  openJob: [jdId: string];
  apply: [jdId: string];
  retry: [];
  delete: [];
  back: [];
}>();
type Section = "results" | "activity" | "scope";
const section = shallowRef<Section>("results");
watch(() => props.detail.task.id, () => { section.value = "results"; });

const task = computed(() => props.detail.task);
const review = computed(() => task.value.retired ? undefined : props.detail.grant?.review);
const sections = computed<Array<{ id: Section; label: string }>>(() => [
  { id: "results", label: "任务结果" },
  { id: "activity", label: "过程" },
  ...(review.value ? [{ id: "scope" as const, label: "会做什么" }] : []),
]);
const can = computed(() => agentTaskActions(props.detail, Date.now()));
const empty = computed(() =>
  !props.detail.lastReport && !props.detail.leads.length && !props.detail.artifacts.length);
</script>

<template>
  <article class="task-inspector app-scrollbar">
    <header class="inspector-header">
      <button class="mobile-back" type="button" :aria-label="$t('返回任务列表')" @click="emit('back')">
        <ChevronLeft :size="17" aria-hidden="true" />{{ $t('任务列表') }}
      </button>
      <div class="heading-copy">
        <h1>{{ task.goal }}</h1>
        <p>{{ $t(taskStateLabel(task)) }} · {{ new Date(task.updatedAt).toLocaleString($locale()) }}</p>
      </div>
      <div class="header-actions">
        <button v-if="can.start" type="button" class="primary-button" :disabled="Boolean(busy)" @click="emit('action', 'start')">
          <Play :size="15" aria-hidden="true" />{{ $t('开始') }}
        </button>
        <button v-if="can.resume" type="button" class="primary-button" :disabled="Boolean(busy)" @click="emit('action', 'resume')">
          <Play :size="15" aria-hidden="true" />{{ $t('继续') }}
        </button>
        <button v-if="can.pause" type="button" class="secondary-button" :disabled="Boolean(busy)" @click="emit('action', 'pause')">
          <Pause :size="15" aria-hidden="true" />{{ $t('暂停') }}
        </button>
        <button v-if="can.retry" type="button" class="primary-button" :disabled="Boolean(busy)" @click="emit('retry')">
          <RotateCcw :size="15" aria-hidden="true" />{{ $t('重新开始') }}
        </button>
        <button v-if="detail.grant?.usesBrowser && !task.retired" type="button" class="secondary-button" @click="emit('openBrowser')">
          <ExternalLink :size="15" aria-hidden="true" />{{ $t('打开浏览器') }}
        </button>
        <button type="button" class="secondary-button" @click="emit('openConversation', task.conversationId)">
          <MessageSquareText :size="15" aria-hidden="true" />{{ $t('任务对话') }}
        </button>
      </div>
    </header>

    <nav class="section-tabs" :aria-label="$t('任务详情分区')">
      <button v-for="item in sections" :key="item.id"
        type="button" :class="{ active: section === item.id }"
        :aria-current="section === item.id ? 'true' : undefined" @click="section = item.id">
        {{ $t(item.label) }}
      </button>
    </nav>

    <p v-if="error" class="form-error task-error" role="alert">{{ error }}</p>

    <section v-if="section === 'results'" class="content-section">
      <p v-if="task.retired" class="task-note">{{ $t('这类定时任务已停用，不会再运行。以前的结果还能查看，不需要时可以删除。') }}</p>
      <p v-if="detail.lastReport" class="last-report">{{ $t(detail.lastReport) }}</p>
      <TaskLeads v-if="detail.leads.length" :api="api" :task-id="task.id" :leads="detail.leads" :refresh="refresh"
        @open-page="emit('openLead', $event)" @open-job="emit('openJob', $event)" @apply="emit('apply', $event)" />
      <TaskArtifacts v-if="detail.artifacts.length" :artifacts="detail.artifacts" />
      <p v-if="empty" class="task-note">{{ $t('还没有结果') }}</p>
    </section>
    <TaskActivity v-else-if="section === 'activity'" class="content-section" :activity="detail.activity" />
    <TaskReview v-else-if="review" class="content-section" :review="review" hide-goal />

    <AgentTaskFooter :task-id="task.id" :can-stop="can.stop" :busy="busy"
      @stop="emit('action', 'cancel')" @delete="emit('delete')" />
  </article>
</template>

<style scoped>
.task-inspector { min-width: 0; height: 100%; overflow: auto; padding: 28px clamp(20px, 4vw, 52px); }
.inspector-header { display: grid; gap: 16px; }
.heading-copy { min-width: 0; max-width: 760px; }
.heading-copy h1 { margin: 0 0 8px; font-size: 22px; line-height: 1.3; overflow-wrap: anywhere; }
.heading-copy p, .task-note { margin: 0; color: var(--muted); }
.header-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.section-tabs { display: flex; gap: 18px; margin-top: 22px; border-bottom: 1px solid var(--border); }
.section-tabs button { border: 0; border-bottom: 2px solid transparent; padding: 9px 0; background: transparent; color: var(--muted); white-space: nowrap; }
.section-tabs button.active { color: var(--text); border-bottom-color: var(--text); }
.content-section { display: grid; gap: 22px; padding: 22px 0; }
.task-error { margin-top: 14px; }
.last-report { margin: 0; padding: 10px 12px; border-radius: 9px; background: var(--surface); overflow-wrap: anywhere; }
.mobile-back { display: none; width: fit-content; align-items: center; gap: 5px; border: 0; background: transparent; color: var(--text-soft); }
@media (max-width: 700px) { .mobile-back { display: inline-flex; } .task-inspector { padding: 20px 16px; } .section-tabs { overflow-x: auto; } }
</style>
