<script setup lang="ts">
import type { ApplicationRecord, ApplicationStatus, InterviewRound, Reminder } from "@desktop/types";
import { computed, ref } from "vue";
import { vRoving } from "../lib/roving-list";
import { APPLICATION_DRAG_TYPE } from "../tracker/application-board";
import { canGiveUp } from "../tracker/use-batch-selection";
import ApplicationCard from "./ApplicationCard.vue";

const props = defineProps<{
  title: string;
  description: string;
  applications: ApplicationRecord[];
  busy?: boolean;
  emptyHint?: string | undefined;
  interviews: InterviewRound[];
  reminders: Reminder[];
  chosen?: ReadonlySet<string> | undefined;
}>();

const emit = defineEmits<{
  open: [application: ApplicationRecord];
  transition: [application: ApplicationRecord, status: ApplicationStatus];
  correct: [application: ApplicationRecord];
  dropped: [applicationId: string];
}>();

const NONE: never[] = [];
/** Grouped once for the column: a card given a new list renders again, for hundreds of cards at a time. */
function byApplication<T extends { applicationId: string }>(items: readonly T[]): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.applicationId);
    if (group) group.push(item); else groups.set(item.applicationId, [item]);
  }
  return groups;
}
const interviewsOf = computed(() => byApplication(props.interviews));
const remindersOf = computed(() => byApplication(props.reminders));

/** Hundreds of cards at once freeze the window after every move; more come as the user scrolls. */
const CARDS = 30;
const limit = ref(CARDS);
const shown = computed(() => props.applications.slice(0, limit.value));
const left = computed(() => props.applications.length - shown.value.length);
function scrolled(event: Event): void {
  const { scrollTop, clientHeight, scrollHeight } = event.currentTarget as HTMLElement;
  if (left.value > 0 && scrollTop + clientHeight * 1.5 > scrollHeight) limit.value += CARDS;
}

function choice(application: ApplicationRecord): boolean | undefined {
  return props.chosen && canGiveUp(application) ? props.chosen.has(application.id) : undefined;
}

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
  <section class="tracker-column" :aria-label="title" :class="{ 'drop-target': over }"
    @dragover="dragOver" @dragleave="dragLeave" @drop="drop">
    <header class="tracker-column-header">
      <div>
        <strong role="heading" aria-level="2">{{ title }}</strong>
        <span>{{ description }}</span>
      </div>
      <b>{{ applications.length }}</b>
    </header>
    <slot />
    <div v-roving="'.tracker-card'" class="tracker-column-list app-scrollbar" @scroll.passive="scrolled">
      <ApplicationCard
        v-for="application in shown"
        :key="application.id"
        :application="application"
        :busy="busy"
        :selecting="Boolean(chosen)"
        :chosen="choice(application)"
        :interviews="interviewsOf.get(application.id) ?? NONE"
        :reminders="remindersOf.get(application.id) ?? NONE"
        @open="$emit('open', application)"
        @transition="$emit('transition', application, $event)"
        @correct="$emit('correct', application)"
      />
      <button v-if="left > 0" class="tracker-column-more" type="button" @click="limit += CARDS">
        {{ $tf('显示更多（还有 {count} 条）', { count: left }) }}
      </button>
      <p v-if="applications.length === 0" class="tracker-column-empty">{{ $t(emptyHint ?? '暂无记录') }}</p>
    </div>
  </section>
</template>
