<script setup lang="ts">
import { ref } from "vue";
import type { ApplicationRecord } from "@desktop/types";
import CalendarEventRemovalField from "./CalendarEventRemovalField.vue";

defineProps<{
  application: ApplicationRecord;
  busy?: boolean;
  error?: string | undefined;
  childCounts?: { interviews: number; notes: number; reminders: number } | undefined;
  /** How many of its interviews have an event in the system calendar. */
  linkedEvents?: number;
  /** A job created with this record that holds nothing of its own; it is deleted with it. */
  job?: { title: string; company: string } | undefined;
}>();
defineEmits<{ close: []; confirm: [removeEvents: boolean] }>();
const removeEvents = ref(true);
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="$emit('close')">
    <section class="dialog-card" role="dialog" aria-modal="true" :aria-label="$t('删除投递记录')">
      <h2>{{ $t('删除这条投递记录？') }}</h2>
      <p>
        {{ $tf(job ? '“{company} · {role}”会从这台电脑上删除，简历不会被删除。'
          : '“{company} · {role}”会从这台电脑上删除；保存的岗位和简历不会被删除。', {
          company: application.companyName, role: application.roleName,
        }) }}
      </p>
      <p v-if="job">{{ $tf('记录投递时顺带建的岗位“{title}”还没有描述，会一起删除。', { title: job.title }) }}</p>
      <p v-if="childCounts && (childCounts.interviews || childCounts.notes || childCounts.reminders)">
        {{ $tf('同时删除 {interviews} 场面试、{notes} 条笔记和 {reminders} 个提醒；本机将立即停止这些提醒。', childCounts) }}
      </p>
      <CalendarEventRemovalField v-if="childCounts?.interviews" v-model="removeEvents" :events="linkedEvents ?? 0" />
      <p class="tracker-child-hint">{{ linkedEvents
        ? $t('删除后 12 秒内可以撤销；从系统日历删掉的事件要重新添加。') : $t('删除后 12 秒内可以撤销。') }}</p>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" :disabled="busy" @click="$emit('close')">
          {{ $t('取消') }}
        </button>
        <button class="primary-button danger" type="button" :disabled="busy" @click="$emit('confirm', removeEvents)">
          {{ busy ? $t('正在删除…') : $t('删除记录') }}
        </button>
      </div>
    </section>
  </div>
</template>
