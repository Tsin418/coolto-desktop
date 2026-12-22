<script setup lang="ts">
import { Bell, CalendarClock, FileText, Link2 } from "@lucide/vue";
import { computed } from "vue";

import type { ApplicationRecord, ApplicationStatus, InterviewRound, Reminder } from "@desktop/types";
import { STATUS_LABELS, syncLabel } from "../tracker/application-labels";
import { APPLICATION_DRAG_TYPE, applicationStage } from "../tracker/application-board";
import { trackerNow } from "../tracker/tracker-clock";
import { nextInterview as upcomingInterview, nextReminder as upcomingReminder } from "../tracker/upcoming";
import { localeCode, translate } from "../i18n/locale";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import ApplicationStatusMenu from "./ApplicationStatusMenu.vue";

const props = defineProps<{
  application: ApplicationRecord;
  interviews: InterviewRound[];
  reminders: Reminder[];
  busy?: boolean;
}>();
const nextInterview = computed(() => upcomingInterview(props.interviews, trackerNow.value));
const nextReminder = computed(() => upcomingReminder(props.reminders, trackerNow.value));

defineEmits<{
  open: [];
  transition: [status: ApplicationStatus];
  correct: [];
}>();

/** The menu on the card does the same without a pointer. */
function dragStart(event: DragEvent): void {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(APPLICATION_DRAG_TYPE, props.application.id);
  event.dataTransfer.effectAllowed = "move";
}

function dateLabel(value: string | null): string {
  return value
    ? new Intl.DateTimeFormat(localeCode(), { month: "numeric", day: "numeric" }).format(new Date(value))
    : translate("待确认");
}
</script>

<template>
  <article
    class="tracker-card"
    :class="`stage-${applicationStage(application.status)}`"
    :draggable="!busy"
    @dragstart="dragStart"
  >
    <button class="tracker-card-open" type="button" @click="$emit('open')">
      <div class="tracker-card-heading">
        <div>
          <strong>{{ application.companyName }}</strong>
          <span>{{ application.roleName }}</span>
        </div>
        <span class="tracker-exact-status" :class="`status-${application.status}`">
          {{ STATUS_LABELS[application.status] }}
        </span>
      </div>
      <div v-if="nextInterview || nextReminder" class="tracker-card-schedule">
      <span v-if="nextInterview"><CalendarClock :size="12" />{{ $tf('第 {round} 轮', { round: nextInterview.roundNumber }) }} · {{ dateLabel(nextInterview.scheduledAt) }}</span>
        <span v-if="nextReminder"><Bell :size="12" />{{ nextReminder.title }} · {{ dateLabel(nextReminder.remindAt) }}</span>
      </div>
      <div class="tracker-card-meta">
        <span>{{ dateLabel(application.appliedAt) }}</span>
        <span class="tracker-sync-state" :class="application.syncStatus">
          {{ syncLabel(application.syncStatus) }}
        </span>
      </div>
      <div
        v-if="application.jdTitleSnapshot || application.resumeTitleSnapshot"
        class="tracker-card-refs"
      >
        <span v-if="application.jdTitleSnapshot">
          <Link2 :size="12" aria-hidden="true" />{{ application.jdTitleSnapshot }}
        </span>
        <span v-if="application.resumeTitleSnapshot">
          <FileText :size="12" aria-hidden="true" />{{ resumeHostLabel(application.resumeTitleSnapshot) }}
        </span>
      </div>
    </button>
    <footer class="tracker-card-actions">
      <ApplicationStatusMenu
        :status="application.status"
        :disabled="busy"
        compact
        @select="$emit('transition', $event)"
        @correct="$emit('correct')"
      />
    </footer>
  </article>
</template>
