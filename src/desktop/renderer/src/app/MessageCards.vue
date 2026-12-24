<script setup lang="ts">
import { computed } from "vue";

import { ApprovalResults, ExperienceImportResultCard, JdArtifactCard, ResumeArtifactCard } from "./app-components";
import { translateSentences } from "../i18n/host-sentences";
import { artifactsWithCurrentNames } from "../resume-workspace/artifacts-with-current-names";
import MatchReportCards from "./MatchReportCards.vue";
import { GENERAL_RESUME_PROMPT } from "./regenerate-resume";
import type { AppShell } from "./use-app-shell";
import type { ChatJobs } from "./use-chat-jobs";

/** The cards below one message, or those that belong to no message. */
const props = defineProps<{
  shell: AppShell;
  jobs: ChatJobs;
  messageId?: string;
  locked?: boolean | undefined;
}>();
const { current, draftCloudState, jdArtifacts, openExperienceImportResult, openJdPanel, openResumeDraft,
  resumeWorkspace, running } = props.shell;

const here = (card: { anchorMessageId?: string }) => (card.anchorMessageId || undefined) === props.messageId;
const resumes = computed(() => artifactsWithCurrentNames(
  current.value?.resumeArtifacts ?? [], resumeWorkspace.drafts.value).filter(here));

/** The job of a resume that left the draft stage; there is nothing to send before that. */
function readyFor(artifactId: string): string | undefined {
  const draft = resumeWorkspace.drafts.value.find((item) => item.artifactId === artifactId);
  const delivered = draft && (draft.cloudState !== "local_only" ||
    resumeWorkspace.exportedDrafts.value.includes(artifactId));
  return !props.locked && delivered && draft.jdId ? draft.jdId : undefined;
}
function apply(artifactId: string): void {
  const jdId = readyFor(artifactId);
  if (jdId) props.jobs.step("apply", { jdId, title: "" });
}
</script>

<template>
  <ResumeArtifactCard
    v-for="artifact in resumes"
    :key="artifact.artifactId"
    :artifact="artifact"
    :cloud-state="draftCloudState(artifact.artifactId)"
    :can-apply="readyFor(artifact.artifactId) !== undefined"
    @open="openResumeDraft"
    @apply="apply(artifact.artifactId)"
  />
  <JdArtifactCard
    v-for="card in jdArtifacts.filter(here)"
    :key="card.proposalId"
    :artifact="card"
    :busy="running"
    :locked="locked"
    @open="openJdPanel"
    @step="jobs.step($event, { jdId: card.jdId!, title: card.title, company: card.company })"
  />
  <MatchReportCards :shell="shell" :jobs="jobs" :locked="locked" :message-id="messageId" />
  <ApprovalResults v-if="messageId" :results="current?.approvalResults?.filter(here) ?? []" />
  <ExperienceImportResultCard
    v-for="artifact in (current?.experienceImportArtifacts ?? []).filter(here)"
    :key="artifact.proposalId"
    :artifact="artifact"
    :busy="running"
    @open="openExperienceImportResult(current!.id, $event)"
    @generate-general="shell.send(translateSentences(GENERAL_RESUME_PROMPT))"
    @tailor="jobs.picking.value = 'generate'"
  />
</template>
