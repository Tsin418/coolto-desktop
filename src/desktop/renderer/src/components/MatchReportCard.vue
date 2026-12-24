<script setup lang="ts">
import { ArrowUpRight, CheckCircle, AlertCircle, RefreshCw } from "@lucide/vue";

import type { MatchReportArtifactData } from "../../../../desktop/shared/types";
import type { JobStep } from "../chat/job-steps";
import {
  canMatchAgain, severityLabel, displayScore, staleReasonText, tierColor, tierLabel,
} from "../job-assets/match-report-labels";
import JobNextSteps from "./JobNextSteps.vue";

defineProps<{
  report: MatchReportArtifactData;
  /** A run is going on: no new request can be sent. */
  busy?: boolean;
  /** The tour shows the card only. */
  locked?: boolean | undefined;
}>();

defineEmits<{
  open: [reportId: string];
  rematch: [];
  step: [step: JobStep];
}>();
</script>

<template>
  <div class="match-report-card">
  <button
    class="match-card-open-area"
    type="button"
    @click="$emit('open', report.reportId)"
  >
    <div class="match-card-header">
      <div class="match-score-circle" :style="{ '--tier-color': tierColor(report.tier) }">
        <span class="match-score-num">{{ displayScore(report) }}</span>
        <span class="match-score-label">{{ $t('分') }}</span>
      </div>
      <div class="match-card-meta">
        <span class="match-tier-badge" :style="{ color: tierColor(report.tier) }">
          {{ tierLabel(report.tier) }}
          <span v-if="report.expired" class="match-expired-badge">{{ $t('已失效') }}</span>
        </span>
        <strong class="match-jd-title">{{ report.jdTitle }}</strong>
        <span v-if="report.jdCompany" class="match-jd-company">{{ report.jdCompany }}</span>
      </div>
      <ArrowUpRight class="match-card-open" :size="16" :stroke-width="1.8" aria-hidden="true" />
    </div>

    <p class="match-score-disclaimer">{{ $t('相对参考，非录用概率') }}</p>
    <p
      v-if="report.scoreConfidence === 'low'"
      class="match-score-confidence match-score-confidence-low"
    >
      {{ $t('信息不足，置信度较低') }}
    </p>

    <ul v-if="report.highlights.length > 0" class="match-highlight-list">
      <li
        v-for="h in report.highlights.slice(0, 3)"
        :key="h.requirementId"
        class="match-highlight-item"
      >
        <CheckCircle :size="12" :stroke-width="2" class="match-hi-icon" aria-hidden="true" />
        {{ h.summary }}
      </li>
    </ul>

    <div v-if="report.gaps.length > 0" class="match-top-gap">
      <AlertCircle :size="12" :stroke-width="2" class="match-gap-icon" aria-hidden="true" />
      <span class="match-gap-severity">{{ severityLabel(report.gaps[0]!.severity) }}</span>
      <span class="match-gap-text">{{ report.gaps[0]!.requirementText }}</span>
    </div>
  </button>
  <div v-if="report.expired" class="match-stale-row">
    <span>{{ staleReasonText(report) }}</span>
    <button
      v-if="canMatchAgain(report)"
      class="secondary-button icon-label"
      type="button"
      :disabled="busy"
      @click="$emit('rematch')"
    >
      <RefreshCw :size="13" aria-hidden="true" />{{ $t('重新匹配') }}
    </button>
  </div>
  <JobNextSteps
    v-else-if="!locked"
    :steps="['generate', 'apply']"
    :busy="busy"
    @step="$emit('step', $event)"
  />
  </div>
</template>
