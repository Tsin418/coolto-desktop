<script setup lang="ts">
import ChatHeader from "../components/ChatHeader.vue";
import ResumeContextResetDialog from
  "../components/ResumeContextResetDialog.vue";
import ResumeBelowStandardDialog from
  "../components/ResumeBelowStandardDialog.vue";
import { conversationTitle } from "../chat/conversation-list";
import type { AppShell } from "./use-app-shell";

const props = defineProps<{ shell: AppShell }>();
const {
  activeArtifactType, artifactOpen, browser, confirmContextReset, current, exportResume,
  openDialog, requestContextReset, resetConfirmation, resettingContext,
  resumeOperationContext, resumeWorkspace, running, saveResumeToCloud,
  sidebarOpen, toggleArtifact, toggleBrowser,
} = props.shell;
const { deliveryConfirmation } = props.shell.resumeWorkspace;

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
    @toggle-sidebar="sidebarOpen = !sidebarOpen"
    @toggle-artifact="toggleArtifact"
    @toggle-browser="toggleBrowser"
    @reset-context="requestContextReset"
    @save-resume="saveResumeToCloud"
    @export-resume="exportResume"
    @preview-line-spacing="resumeWorkspace.lineSpacing.preview"
    @commit-line-spacing="resumeWorkspace.lineSpacing.commit"
    @rename="rename"
  />
  <ResumeContextResetDialog
    v-if="resetConfirmation && resumeOperationContext"
    :title="resumeOperationContext.label"
    :busy="resettingContext"
    @close="resetConfirmation = false"
    @confirm="confirmContextReset"
  />
  <ResumeBelowStandardDialog
    v-if="deliveryConfirmation"
    :confirmation="deliveryConfirmation"
    @close="resumeWorkspace.cancelDelivery"
    @confirm="resumeWorkspace.confirmDelivery"
  />
</template>
