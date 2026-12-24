<script setup lang="ts">
import { computed } from "vue";

import { publishComposerDraft } from "../chat/composer-draft-channel";
import { translate } from "../i18n/locale";
import { translateSentences } from "../i18n/host-sentences";
import { ExperienceImportResultCard } from "./app-components";
import { GENERAL_RESUME_PROMPT } from "./regenerate-resume";
import type { AppShell } from "./use-app-shell";

/** What was imported below one message, or without a message, and what to do with it next. */
const props = defineProps<{
  shell: AppShell;
  messageId?: string;
}>();

const artifacts = computed(() => (props.shell.current.value?.experienceImportArtifacts ?? [])
  .filter((item) => item.anchorMessageId === props.messageId));

/** The job is not known yet: the user adds its link or text to the message. */
function tailor(): void {
  publishComposerDraft(translate("请根据我的经历，针对下面这个岗位改写我的简历。岗位链接或描述："), { append: true });
}
</script>

<template>
  <ExperienceImportResultCard
    v-for="artifact in artifacts"
    :key="artifact.proposalId"
    :artifact="artifact"
    @open="shell.openExperienceImportResult(shell.current.value?.id, $event)"
    @generate-general="shell.send(translateSentences(GENERAL_RESUME_PROMPT))"
    @use-original="shell.applyWithOriginal"
    @tailor="tailor"
  />
</template>
