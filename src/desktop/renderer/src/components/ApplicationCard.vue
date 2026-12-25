<script setup lang="ts">
import { Banknote, Bell, CalendarClock, FileText, Link2, Square, SquareCheck } from "@lucide/vue";
import { computed } from "vue";

import type { ApplicationRecord, ApplicationStatus, InterviewRound, Reminder } from "@desktop/types";
import { calledOff } from "../../../../tracker/called-off";
import { STATUS_LABELS, syncProblem } from "../tracker/application-labels";
import { APPLICATION_DRAG_TYPE, applicationStage } from "../tracker/application-board";
import { OFFER_DECISION_LABELS, replyByLabel, salaryLabel, totalLabel } from "../tracker/offer-labels";
import { dayTime } from "../tracker/schedule-time";
import { trackerNow } from "../tracker/tracker-clock";
import { nextInterview as upcomingInterview, nextReminder as upcomingReminder } from "../tracker/upcoming";
import { translate } from "../i18n/locale";
import { shortDate } from "../lib/short-date";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import InterviewOutcomeButtons from "../today/InterviewOutcomeButtons.vue";
import { useInterviewOutcomes } from "../tracker/interview-outcomes";
import ApplicationStatusMenu from "./ApplicationStatusMenu.vue";

const props = defineProps<{
  application: ApplicationRecord;
  interviews: InterviewRound[];
  reminders: Reminder[];
  busy?: boolean;
  /** Cards are being chosen for a change together; `chosen` is undefined for one that cannot be. */
  selecting?: boolean;
  chosen?: boolean | undefined;
}>();
const problem = computed(() => syncProblem(props.application.syncStatus));
/** The job a card is about, when it is saved under another name than the role. */
const otherJob = computed(() => {
  const { jdTitleSnapshot, roleName } = props.application;
  return jdTitleSnapshot && jdTitleSnapshot !== roleName ? jdTitleSnapshot : undefined;
});
/** The terms and the day to answer by, or what the user decided. */
const offerFacts = computed(() => {
  const { offer, status } = props.application;
  if (!offer || status !== "offer") return [];
  const open = offer.decision === "pending";
  return [salaryLabel(offer) || totalLabel(offer), open ? replyByLabel(offer, trackerNow.value) : OFFER_DECISION_LABELS[offer.decision]].filter(Boolean);
});
const nextInterview = computed(() => upcomingInterview(
  props.interviews.filter((item) => !calledOff(item, props.application.status, trackerNow.value)), trackerNow.value));
const nextReminder = computed(() => upcomingReminder(props.reminders, trackerNow.value, props.application));
const outcomes = useInterviewOutcomes();
/** A round that is over and waits for its result. */
const ended = computed(() => outcomes ? props.interviews.find((item) => outcomes.asks(item)) : undefined);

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
  return value ? shortDate(value) : translate("投递时间未填");
}
</script>

<template>
  <article
    class="tracker-card"
    :class="[`stage-${applicationStage(application.status)}`, { chosen, unavailable: selecting && chosen === undefined }]"
    :draggable="!busy && !selecting"
    @dragstart="dragStart"
  >
    <button class="tracker-card-open" type="button" :aria-pressed="selecting ? Boolean(chosen) : undefined"
      :disabled="selecting && chosen === undefined" @click="$emit('open')">
      <div class="tracker-card-heading">
        <component :is="chosen ? SquareCheck : Square" v-if="chosen !== undefined" class="tracker-card-check" :size="15" aria-hidden="true" />
        <div>
          <strong>{{ application.companyName }}</strong>
          <span>{{ application.roleName }}</span>
        </div>
        <span class="tracker-exact-status" :class="`status-${application.status}`">
          {{ STATUS_LABELS[application.status] }}
        </span>
      </div>
      <div v-if="nextInterview || nextReminder || offerFacts.length" class="tracker-card-schedule">
        <span v-for="(fact, index) in offerFacts" :key="fact"><component :is="index || !application.offer?.salary ? CalendarClock : Banknote" :size="12" />{{ fact }}</span>
        <span v-if="nextInterview"><CalendarClock :size="12" />{{ $tf('第 {round} 轮', { round: nextInterview.roundNumber }) }} · {{ nextInterview.scheduledAt ? dayTime(nextInterview.scheduledAt, trackerNow) : $t('待确认') }}</span>
        <span v-if="nextReminder" class="tracker-card-reminder"><Bell :size="12" /><b>{{ nextReminder.title }}</b><time>{{ dayTime(nextReminder.remindAt, trackerNow) }}</time></span>
      </div>
      <div class="tracker-card-meta">
        <span>{{ dateLabel(application.appliedAt) }}</span>
        <span v-if="problem" class="tracker-sync-state" :class="application.syncStatus">{{ problem }}</span>
      </div>
      <div
        v-if="otherJob || application.resumeTitleSnapshot"
        class="tracker-card-refs"
      >
        <span v-if="otherJob">
          <Link2 :size="12" aria-hidden="true" />{{ otherJob }}
        </span>
        <span v-if="application.resumeTitleSnapshot">
          <FileText :size="12" aria-hidden="true" />{{ resumeHostLabel(application.resumeTitleSnapshot) }}
        </span>
      </div>
    </button>
    <div v-if="ended && outcomes && !selecting" class="interview-outcome tracker-card-outcome" role="group" :aria-label="`${application.companyName} · ${$t('这场面试结果如何')}`">
      <span>{{ $tf('第 {round} 轮结果', { round: ended.roundNumber }) }}</span>
      <InterviewOutcomeButtons :busy="busy || outcomes.busy.value.has(ended.id)"
        @finish="outcomes.finish(ended, $event)" @missed="outcomes.missed(ended, $event)" />
    </div>
    <footer v-if="!selecting" class="tracker-card-actions">
      <ApplicationStatusMenu
        :status="application.status"
        :disabled="busy"
        compact
        :company="application.companyName"
        @select="$emit('transition', $event)"
        @correct="$emit('correct')"
      />
    </footer>
  </article>
</template>
