<script setup lang="ts">
import { computed } from "vue";

import type { MatchReportArtifactData } from "@desktop/types";
import { MatchReportCard } from "./app-components";
import { rematch } from "./rematch";
import type { AppShell } from "./use-app-shell";

/** The match reports below one message, or those that belong to no message. */
const props = defineProps<{
  shell: AppShell;
  messageId?: string;
}>();

const reports = computed(() => props.shell.matchReports.value.filter(
  (report: MatchReportArtifactData) => report.anchorMessageId === props.messageId,
));
</script>

<template>
  <MatchReportCard
    v-for="report in reports"
    :key="report.reportId"
    :report="report"
    :busy="shell.running.value"
    @open="shell.openMatchPanel"
    @rematch="rematch(shell, report)"
  />
</template>
