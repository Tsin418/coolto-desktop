<script setup lang="ts">
import { computed } from "vue";

import type { MatchReportArtifactData } from "@desktop/types";
import { buildMatchReportResumeInstruction } from "../../../../job-assets/match-report-resume-instruction";
import type { JobStep } from "../chat/job-steps";
import { translateSentences } from "../i18n/host-sentences";
import { MatchReportCard } from "./app-components";
import { rematch } from "./rematch";
import type { AppShell } from "./use-app-shell";
import type { ChatJobs } from "./use-chat-jobs";

/** The match reports below one message, or those that belong to no message. */
const props = defineProps<{
  shell: AppShell;
  jobs: ChatJobs;
  messageId?: string | undefined;
  locked?: boolean | undefined;
}>();

const reports = computed(() => props.shell.matchReports.value.filter(
  (report: MatchReportArtifactData) => report.anchorMessageId === props.messageId,
));

/** A resume asked for here follows the report, not the job alone. */
function next(step: JobStep, { jdId, jdTitle: title }: MatchReportArtifactData): void {
  if (step === "generate") {
    void props.shell.send(
      translateSentences(buildMatchReportResumeInstruction(title)), undefined, { action: step, jdId, title });
  } else props.jobs.step(step, { jdId, title });
}
</script>

<template>
  <MatchReportCard
    v-for="report in reports"
    :key="report.reportId"
    :report="report"
    :busy="shell.running.value"
    :locked="locked"
    @open="shell.openMatchPanel"
    @rematch="rematch(shell, report)"
    @step="next($event, report)"
  />
</template>
