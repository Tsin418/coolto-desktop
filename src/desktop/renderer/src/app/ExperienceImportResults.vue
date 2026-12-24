<script setup lang="ts">
import { computed } from "vue";

import { ExperienceImportResultCard } from "./app-components";
import { generalResumeRequest } from "./regenerate-resume";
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
    @generate-general="shell.send(generalResumeRequest())"
    @use-original="shell.applyWithOriginal"
    @tailor="jobs.picking.value = 'generate'"
  />
</template>
