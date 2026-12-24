<script setup lang="ts">
import { computed } from "vue";

import { translateSentences } from "../i18n/host-sentences";
import { ExperienceImportResultCard } from "./app-components";
import { GENERAL_RESUME_PROMPT } from "./regenerate-resume";
import type { AppShell } from "./use-app-shell";
import type { ChatJobs } from "./use-chat-jobs";

/** What was imported below one message, or without a message, and what to do with it next. */
const props = defineProps<{
  shell: AppShell;
  jobs: ChatJobs;
  messageId?: string | undefined;
}>();

const artifacts = computed(() => (props.shell.current.value?.experienceImportArtifacts ?? [])
  .filter((item) => (item.anchorMessageId || undefined) === props.messageId));
</script>

<template>
  <ExperienceImportResultCard
    v-for="artifact in artifacts"
    :key="artifact.proposalId"
    :artifact="artifact"
    :busy="shell.running.value"
    @open="shell.openExperienceImportResult(shell.current.value?.id, $event)"
    @generate-general="shell.send(translateSentences(GENERAL_RESUME_PROMPT))"
    @use-original="shell.applyWithOriginal"
    @tailor="jobs.picking.value = 'generate'"
  />
</template>
