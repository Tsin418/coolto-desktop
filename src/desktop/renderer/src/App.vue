<script setup lang="ts">
import { ref } from "vue";

import {
  ConversationDialog,
  Sidebar,
} from "./app/app-components";
import { conversationTitle } from "./chat/conversation-list";
import { useChatAnnouncements } from "./chat/use-chat-announcements";
import AppMainWorkspace from "./app/AppMainWorkspace.vue";
import ApplyNotices from "./app/ApplyNotices.vue";
import ApplySheet from "./app/ApplySheet.vue";
import ShellNotice from "./app/ShellNotice.vue";
import ReminderHint from "./app/ReminderHint.vue";
import { pageTurn } from "./app/leave-dialogs";
import ReplyHost from "./reply/ReplyHost.vue";
import { useAppLifecycle } from "./app/use-app-lifecycle";
import { useAppShell } from "./app/use-app-shell";
import ResumePreviewChoiceDialog from "./components/ResumePreviewChoiceDialog.vue";
import CloudResumeCopyDialog from "./components/CloudResumeCopyDialog.vue";
import LiveAnnouncer from "./components/LiveAnnouncer.vue";
import OpenFormsDialog from "./components/OpenFormsDialog.vue";
import ProfileDialog from "./components/ProfileDialog.vue";
import SettingsDialog from "./components/SettingsDialog.vue";
import StartupRecoveryScreen from "./components/StartupRecoveryScreen.vue";
import WindowTitleBar from "./components/WindowTitleBar.vue";
import OnboardingWorkspace from "./onboarding/OnboardingWorkspace.vue";
import { useOnboarding } from "./onboarding/use-onboarding";

const shell = useAppShell();
// Also while another page is open, where nothing else tells that the answer is there.
useChatAnnouncements(shell);
const mainWorkspace = ref<InstanceType<typeof AppMainWorkspace>>();
const firstVisit = ref(localStorage.getItem("coolto-visited") === null);
const {
  closeProfile,
  closeSettings,
  guardNavigation,
  openSettingsAt,
  openTaskFromSettings,
  openTasksFromSettings,
  profileDialogOpen,
  profileRequest,
  requestChat,
  requestPage,
  settingsDialogOpen,
  settingsSection,
} = useAppLifecycle(shell, mainWorkspace, firstVisit, () => onboarding.blocking.value);
const {
  activeView,
  applyingJobId,
  applyQueue,
  booting,
  chooseResumePreview,
  choosingStartPage,
  cloudCopyConfirmation,
  confirmCloudResumeCopy,
  confirmDialog,
  conversations,
  createChat,
  current,
  dark,
  desktopApi,
  dialog,
  installUpdate,
  openDialog,
  resumeOperationContext,
  resumePreviewChoice,
  restore,
  running,
  startupProblem,
  selectChat,
  sidebarOpen,
  toggleTheme,
  updateState,
  checkUpdate,
  downloadUpdate,
  workspaceOpen,
  openAgentTask,
  pendingApproval,
  showChat,
  showMaterials,
} = shell;
const onboarding = useOnboarding(shell);

const applySummary = applyQueue.summary;

/** A chat of its own for revising a reply; unsaved edits of the page are asked about first. */
function newReplyChat(): Promise<boolean> {
  return new Promise((resolve) => {
    if (!shell.chatFree()) return resolve(false);
    guardNavigation(async () => resolve(await createChat()));
  });
}

function restartTour(): void {
  closeSettings();
  guardNavigation(onboarding.restart);
}
</script>

<template>
  <div class="app-frame" :class="[`platform-${desktopApi.platform}`]">
    <StartupRecoveryScreen
      v-if="startupProblem"
      :api="desktopApi"
      :problem="startupProblem"
      :busy="booting"
      @retry="restore"
    />
    <div v-else-if="booting || choosingStartPage" class="boot-screen">
      <div class="boot-pulse" />
    </div>
    <div
      v-else-if="workspaceOpen"
      class="app-shell"
      :class="[`platform-${desktopApi.platform}`, { 'sidebar-hidden': !sidebarOpen }]"
    >
      <Sidebar
        v-if="sidebarOpen"
        :conversations="conversations"
        :current-id="current?.id"
        :dark="dark"
        :active-view="activeView"
        :generating="running"
        :awaiting-user="Boolean(pendingApproval)"
        :locked="onboarding.blocking.value"
        :locked-reason="onboarding.setup.value ? '连接模型，或点“先不连接，进去看看”后可用' : '完成或退出示例后可用'"
        :update-state="updateState"
        @create="requestChat(createChat)"
        @select="requestChat(() => selectChat($event), $event)"
        @open="requestPage"
        @open-task="guardNavigation(() => openAgentTask($event))"
        @rename="openDialog('rename', $event)"
        @delete="openDialog('delete', $event)"
        @toggle-theme="toggleTheme"
        @open-profile="guardNavigation(() => showMaterials('profile'))"
        @open-settings="openSettingsAt()"
        @check-update="checkUpdate"
        @download-update="downloadUpdate"
        @install-update="installUpdate"
      />
      <button
        v-if="sidebarOpen"
        class="sidebar-scrim"
        type="button"
        :aria-label="$t('关闭侧栏')"
        @click="sidebarOpen = false"
      />
      <OnboardingWorkspace
        v-if="onboarding.blocking.value"
        :shell="shell"
        :controller="onboarding"
      />
      <AppMainWorkspace v-else :key="pageTurn" ref="mainWorkspace" :shell="shell" />
      <Transition name="overlay-fade">
        <ApplySheet v-if="applyingJobId || applySummary" :shell="shell" :jd-id="applyingJobId" />
      </Transition>
      <ApplyNotices :shell="shell" />
      <ReminderHint v-if="!onboarding.blocking.value"
        @open="(applicationId, interviewId) => guardNavigation(() => shell.showTracker({ applicationId, interviewId }))" />
      <ShellNotice :shell="shell" @back="guardNavigation(showChat)" />
      <ReplyHost v-if="!onboarding.blocking.value" :api="desktopApi" :new-chat="newReplyChat" @mail="requestPage('today')" />
      <Transition name="overlay-fade">
        <ConversationDialog
          v-if="dialog"
          :mode="dialog.mode"
          :title="conversationTitle(dialog.conversation.title)"
          @close="dialog = undefined"
          @confirm="confirmDialog"
        />
      </Transition>
      <Transition name="overlay-fade">
        <ResumePreviewChoiceDialog
          v-if="resumePreviewChoice"
          :entry="resumePreviewChoice"
          @close="resumePreviewChoice = undefined"
          @local="chooseResumePreview('local')"
          @cloud="chooseResumePreview('cloud')"
        />
      </Transition>
      <Transition name="overlay-fade">
        <CloudResumeCopyDialog
          v-if="cloudCopyConfirmation && resumeOperationContext"
          :title="resumeOperationContext.label"
          @close="cloudCopyConfirmation = false"
          @confirm="confirmCloudResumeCopy"
        />
      </Transition>
      <Transition name="overlay-fade">
        <ProfileDialog
          v-if="profileDialogOpen"
          :api="desktopApi"
          :request="profileRequest"
          @close="closeProfile"
        />
      </Transition>
      <Transition name="overlay-fade">
        <SettingsDialog
          v-if="settingsDialogOpen"
          :api="desktopApi"
          :dark="dark"
          :section="settingsSection"
          :tour-unavailable="running || onboarding.blocking.value"
          :guided="onboarding.blocking.value"
          @restart-tour="restartTour"
          @close="closeSettings"
          @toggle-theme="toggleTheme"
          @open-agent-task="openTaskFromSettings"
          @open-agent-tasks="openTasksFromSettings"
        />
      </Transition>
    </div>
    <OpenFormsDialog />
    <LiveAnnouncer />
    <WindowTitleBar v-if="desktopApi.platform !== 'darwin'" />
  </div>
</template>
