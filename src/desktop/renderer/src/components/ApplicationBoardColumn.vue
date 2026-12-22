<script setup lang="ts">
import type { ApplicationRecord, ApplicationStatus, InterviewRound, Reminder } from "@desktop/types";
import { ref } from "vue";
import { APPLICATION_DRAG_TYPE } from "../tracker/application-board";
import ApplicationCard from "./ApplicationCard.vue";

defineProps<{
  title: string;
  description: string;
  applications: ApplicationRecord[];
  busy?: boolean;
  emptyHint?: string | undefined;
  interviews: InterviewRound[];
  reminders: Reminder[];
}>();

const emit = defineEmits<{
  open: [application: ApplicationRecord];
  transition: [application: ApplicationRecord, status: ApplicationStatus];
  correct: [application: ApplicationRecord];
  dropped: [applicationId: string];
}>();

const over = ref(false);
function dragOver(event: DragEvent): void {
  if (!event.dataTransfer?.types.includes(APPLICATION_DRAG_TYPE)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  over.value = true;
}
/** Moving onto a card inside the column also reports leaving the column. */
function dragLeave(event: DragEvent): void {
  const column = event.currentTarget as HTMLElement;
  if (!column.contains(event.relatedTarget as Node | null)) over.value = false;
}
function drop(event: DragEvent): void {
  over.value = false;
  const id = event.dataTransfer?.getData(APPLICATION_DRAG_TYPE);
  if (!id) return;
  event.preventDefault();
  emit("dropped", id);
}
</script>

<template>
  <section class="tracker-column" :class="{ 'drop-target': over }"
    @dragover="dragOver" @dragleave="dragLeave" @drop="drop">
    <header class="tracker-column-header">
      <div>
        <strong>{{ title }}</strong>
        <span>{{ description }}</span>
      </div>
      <b>{{ applications.length }}</b>
    </header>
    <div class="tracker-column-list">
      <ApplicationCard
        v-for="application in applications"
        :key="application.id"
        :application="application"
        :busy="busy"
        :interviews="interviews.filter(item => item.applicationId === application.id)"
        :reminders="reminders.filter(item => item.applicationId === application.id)"
        @open="$emit('open', application)"
        @transition="$emit('transition', application, $event)"
        @correct="$emit('correct', application)"
      />
      <p v-if="applications.length === 0" class="tracker-column-empty">{{ $t(emptyHint ?? '暂无记录') }}</p>
    </div>
  </section>
</template>
