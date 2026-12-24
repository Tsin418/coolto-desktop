<script setup lang="ts">
import ChatHeader from "../components/ChatHeader.vue";
import ResumeContextResetDialog from
  "../components/ResumeContextResetDialog.vue";
import { conversationTitle } from "../chat/conversation-list";
import { polishResume } from "../resume-workspace/polish-resume";
import { useChatAnnouncements } from "../chat/use-chat-announcements";
import type { AppShell } from "./use-app-shell";

const props = defineProps<{ shell: AppShell }>();
const emit = defineEmits<{ apply: [jdId: string] }>();
const {
  activeArtifactType, artifactOpen, browser, confirmContextReset, current, exportResume,
  openDialog, requestContextReset, resetConfirmation, resettingContext,
  resumeOperationContext, resumeWorkspace, running, saveResumeToCloud,
  sidebarOpen, toggleArtifact, toggleBrowser,
} = props.shell;
useChatAnnouncements(props.shell);

function rename(): void {
  const value = current.value;
  if (!value) return;
  openDialog("rename", {
    id: value.id, title: value.title, createdAt: value.createdAt,
    updatedAt: value.updatedAt, messageCount: value.messageCount,
    ...(value.activeResumeArtifactId
      ? { activeResumeArtifactId: value.activeResumeArtifactId }
      : {}),
  });
}

/** Applying picks from the saved resumes, so this one is saved first. */
async function apply(jdId: string): Promise<void> {
  const { activeDraft, saveActiveDraft } = resumeWorkspace;
  if (activeDraft.value?.cloudState !== "synced") await saveActiveDraft();
  if (activeDraft.value?.cloudState === "synced") emit("apply", jdId);
}
</script>

<template>
  <ChatHeader
    :title="conversationTitle(current?.title ?? '新对话')"
    :sidebar-open="sidebarOpen"
    :artifact-open="artifactOpen"
    :other-panel-open="activeArtifactType !== 'resume'"
    :browser-open="browser.state.isOpen"
    :resume-draft="resumeWorkspace.activeDraft.value"
    :generating="running"
    :resume-context-active="resumeOperationContext?.source === 'local'"
    :context-reset-disabled="running || resettingContext"
    :exporting="resumeWorkspace.exporting.value"
    :export-message="resumeWorkspace.exportMessage.value"
    :saving-to-library="resumeWorkspace.savingToLibrary.value"
    :save-message="resumeWorkspace.saveMessage.value"
    :line-spacing-percent="resumeWorkspace.lineSpacing.percent.value"
    :line-spacing-maximum="resumeWorkspace.lineSpacing.maximumPercent.value"
    :line-spacing-saving="resumeWorkspace.lineSpacing.saving.value"
    :text-size-percent="resumeWorkspace.lineSpacing.textPercent.value"
    :text-size-maximum="resumeWorkspace.lineSpacing.textMaximumPercent.value"
    :text-size-limit="resumeWorkspace.lineSpacing.textLimitPercent.value"
    :layout-adjusted="resumeWorkspace.lineSpacing.adjusted.value"
    @toggle-sidebar="sidebarOpen = !sidebarOpen"
    @toggle-artifact="toggleArtifact"
    @toggle-browser="toggleBrowser"
    @reset-context="requestContextReset"
    @save-resume="saveResumeToCloud"
    @export-resume="exportResume"
    @polish-resume="polishResume(shell)"
    @apply="apply"
    @preview-line-spacing="resumeWorkspace.lineSpacing.preview"
    @commit-line-spacing="resumeWorkspace.lineSpacing.commit"
    @preview-text-size="resumeWorkspace.lineSpacing.previewText"
    @commit-text-size="resumeWorkspace.lineSpacing.commitText"
    @fit-page="resumeWorkspace.lineSpacing.fit"
    @reset-layout="resumeWorkspace.lineSpacing.reset"
    @rename="rename"
  />
  <ResumeContextResetDialog
    v-if="resetConfirmation && resumeOperationContext"
    :title="resumeOperationContext.label"
    :busy="resettingContext"
    @close="resetConfirmation = false"
    @confirm="confirmContextReset"
  />
</template>
