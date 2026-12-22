<script setup lang="ts">
import { ref } from "vue";

import {
  ConversationDialog,
  Sidebar,
} from "./app/app-components";
import { conversationTitle } from "./chat/conversation-list";
import AppMainWorkspace from "./app/AppMainWorkspace.vue";
import { useAppLifecycle } from "./app/use-app-lifecycle";
import { useAppShell } from "./app/use-app-shell";
import { usePrivacyGate } from "./privacy/use-privacy-gate";
import ResumePreviewChoiceDialog from "./components/ResumePreviewChoiceDialog.vue";
import CloudResumeCopyDialog from "./components/CloudResumeCopyDialog.vue";
import OpenFormsDialog from "./components/OpenFormsDialog.vue";
import PrivacyGateShell from "./components/PrivacyGateShell.vue";
import ProfileDialog from "./components/ProfileDialog.vue";
import SettingsDialog from "./components/SettingsDialog.vue";
import StartupRecoveryScreen from "./components/StartupRecoveryScreen.vue";
import PreferenceDialog from "./components/PreferenceDialog.vue";
import WindowTitleBar from "./components/WindowTitleBar.vue";
import { applyResumeChange } from "./job-assets/use-resume-maintenance";
import OnboardingWorkspace from "./onboarding/OnboardingWorkspace.vue";
import { useOnboarding } from "./onboarding/use-onboarding";

const shell = useAppShell();
const {
  accept: acceptPrivacy,
  decline: declinePrivacy,
  open: privacyGateOpen,
  recoveryOpen: deletionRecoveryOpen,
  state: privacyState,
} = usePrivacyGate(shell);
const mainWorkspace = ref<InstanceType<typeof AppMainWorkspace>>();
const firstVisit = ref(localStorage.getItem("coolto-visited") === null);
const {
  closePreferences,
  closeProfile,
  closeSettings,
  guardNavigation,
  openPreferences,
  openPreferencesFromSettings,
  openProfile,
  openProfileFromSettings,
  openSettingsAt,
  openTaskFromSettings,
  preferenceDialogOpen,
  profileDialogOpen,
  profileRequest,
  requestPrimaryView,
  settingsDialogOpen,
  settingsSection,
} = useAppLifecycle(shell, mainWorkspace, firstVisit, () => onboarding.blocking.value);
const {
  activeView,
  booting,
  chooseResumePreview,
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
  loginBusy,
  loginError,
  logout,
  openDialog,
  openResumeDraft,
  resumeOperationContext,
  resumePreviewChoice,
  restore,
  resumeWorkspace,
  running,
  startupProblem,
  selectChat,
  sidebarOpen,
  toggleTheme,
  updateState,
  checkUpdate,
  downloadUpdate,
  user,
  openTracker,
  openPrimaryView,
} = shell;
const onboarding = useOnboarding(shell);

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
    <div v-else-if="booting" class="boot-screen">
      <div class="boot-pulse" />
    </div>
    <PrivacyGateShell
      v-else-if="deletionRecoveryOpen || privacyGateOpen"
      :api="desktopApi"
      :gate-open="privacyGateOpen"
      :recovery-open="deletionRecoveryOpen"
      :state="privacyState"
      :busy="loginBusy"
      :error="loginError"
      :authenticated="Boolean(user)"
      @agree="acceptPrivacy"
      @decline="declinePrivacy"
      @logout="logout"
    />
    <div v-else-if="!user" class="boot-screen">
      <p>{{ loginError || $t('无法初始化本机工作区') }}</p>
    </div>
    <div
      v-else
      class="app-shell"
      :class="[`platform-${desktopApi.platform}`, { 'sidebar-hidden': !sidebarOpen }]"
    >
      <Sidebar
        v-if="sidebarOpen"
        :conversations="conversations"
        :current-id="current?.id"
        :dark="dark"
        :resume-drafts="resumeWorkspace.drafts.value"
        :current-draft-id="resumeWorkspace.activeDraft.value?.artifactId"
        :active-view="activeView"
        :generating="running || onboarding.blocking.value"
        :update-state="updateState"
        @create="guardNavigation(createChat)"
        @select="guardNavigation(() => selectChat($event))"
        @select-draft="guardNavigation(() => openResumeDraft($event))"
        @resumes-changed="applyResumeChange(resumeWorkspace, $event)"
        @open-experiences="requestPrimaryView('experiences')"
        @open-agent-tasks="requestPrimaryView('agent_tasks')"
        @open-library="requestPrimaryView('library')"
        @open-material="guardNavigation(() => openPrimaryView('material'))"
        @open-tracker="guardNavigation(openTracker)"
        @rename="openDialog('rename', $event)"
        @delete="openDialog('delete', $event)"
        @toggle-theme="toggleTheme"
        @open-profile="openProfile"
        @open-settings="openSettingsAt()"
        @check-update="checkUpdate"
        @download-update="downloadUpdate"
        @install-update="installUpdate"
        @logout="guardNavigation(logout)"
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
      <AppMainWorkspace v-else ref="mainWorkspace" :shell="shell" />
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
        <PreferenceDialog v-if="preferenceDialogOpen" :api="desktopApi" @close="closePreferences" />
      </Transition>
      <Transition name="overlay-fade">
        <SettingsDialog
          v-if="settingsDialogOpen"
          :api="desktopApi"
          :conversation-id="current?.id ?? ''"
          :section="settingsSection"
          :tour-unavailable="running || onboarding.blocking.value"
          @restart-tour="restartTour"
          @close="closeSettings"
          @open-profile="openProfileFromSettings"
          @open-preferences="openPreferencesFromSettings"
          @open-agent-task="openTaskFromSettings"
        />
      </Transition>
    </div>
    <OpenFormsDialog />
    <WindowTitleBar v-if="desktopApi.platform !== 'darwin'" />
  </div>
</template>
