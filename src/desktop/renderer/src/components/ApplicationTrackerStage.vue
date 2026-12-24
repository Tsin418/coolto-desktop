<script setup lang="ts">
import { computed } from "vue";

import type {
  ApplicationJdOption,
  ApplicationRecord,
  ApplicationStatus,
  InterviewRound,
  Reminder,
} from "@desktop/types";
import {
  APPLICATION_BOARD_COLUMNS,
  type TrackerViewMode,
} from "../tracker/application-board";
import { TRACKER_VIEW_ORDER } from "../motion/segment-view-motion";
import ApplicationBoardColumn from "./ApplicationBoardColumn.vue";
import ApplicationCalendarView from "./ApplicationCalendarView.vue";
import ApplicationToApplyColumn from "./ApplicationToApplyColumn.vue";
import SegmentViewTransition from "./SegmentViewTransition.vue";

const FIRST_APPLICATION_HINT = "在招聘网站投递后，点上方的“记录投递”，就能在这里跟进面试和结果。";
const props = defineProps<{
  activeView: TrackerViewMode;
  loading: boolean;
  busy: boolean;
  hasApplications: boolean;
  filtered: ApplicationRecord[];
  interviews: InterviewRound[];
  reminders: Reminder[];
  /** Saved jobs without an application. */
  toApply: ApplicationJdOption[];
  /** The cards chosen for a change together; undefined while cards open as usual. */
  chosen?: ReadonlySet<string> | undefined;
  applicationsFor: (statuses: readonly ApplicationStatus[]) => ApplicationRecord[];
}>();
defineEmits<{
  open: [application: ApplicationRecord];
  transition: [application: ApplicationRecord, status: ApplicationStatus];
  correct: [application: ApplicationRecord];
  dropped: [applicationId: string, statuses: readonly ApplicationStatus[]];
  apply: [jdId: string];
  applyMany: [jdIds: string[]];
  record: [job: ApplicationJdOption];
  openJob: [jdId: string];
  compareOffers: [];
}>();

const offers = computed(() => props.filtered.filter((item) => item.status === "offer").length);
</script>

<template>
  <div v-if="loading && !hasApplications" class="tracker-loading">
    {{ $t('正在读取本地投递记录…') }}
  </div>
  <SegmentViewTransition
    v-else
    :view-key="activeView"
    :order="TRACKER_VIEW_ORDER"
  >
    <div v-if="activeView === 'board'" class="tracker-board">
      <ApplicationToApplyColumn :jobs="toApply" @apply="$emit('apply', $event)" @apply-many="$emit('applyMany', $event)"
        @record="$emit('record', $event)" @open-job="$emit('openJob', $event)" />
      <ApplicationBoardColumn
        v-for="(column, index) in APPLICATION_BOARD_COLUMNS"
        :key="column.key"
        :title="$t(column.title)"
        :description="$t(column.description)"
        :applications="applicationsFor(column.statuses)"
        :busy="busy"
        :empty-hint="index === 0 && !hasApplications ? FIRST_APPLICATION_HINT : undefined"
        :interviews="interviews"
        :reminders="reminders"
        :chosen="chosen"
        @open="$emit('open', $event)"
        @transition="(application, status) => $emit('transition', application, status)"
        @correct="$emit('correct', $event)"
        @dropped="$emit('dropped', $event, column.statuses)"
      >
        <button v-if="column.key === 'result' && offers > 1" class="tracker-column-action" type="button"
          @click="$emit('compareOffers')">{{ $t('对比 Offer') }}</button>
      </ApplicationBoardColumn>
    </div>
    <ApplicationCalendarView
      v-else
      :applications="filtered"
      :interviews="interviews"
      :reminders="reminders"
      @open="$emit('open', $event)"
    />
  </SegmentViewTransition>
</template>
