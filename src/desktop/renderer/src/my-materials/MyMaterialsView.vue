<script setup lang="ts">
import { FileText, FolderOpen, IdCard, Library, MessageSquareQuote } from "@lucide/vue";
import { ref } from "vue";

import type { JobRepositoryResume } from "@desktop/types";
import ResumeJobLoopDialog from "../agent-tasks/ResumeJobLoopDialog.vue";
import CommonAnswersPane from "../answers/CommonAnswersPane.vue";
import type { AppShell } from "../app/use-app-shell";
import type { MaterialsTab } from "../app/use-pages";
import ExperienceLibraryView from "../components/ExperienceLibraryView.vue";
import JobRepositoryView from "../components/JobRepositoryView.vue";
import SegmentViewTransition from "../components/SegmentViewTransition.vue";
import WorkspacePageHeader from "../components/WorkspacePageHeader.vue";
import { applyResumeChange } from "../job-assets/use-resume-maintenance";
import MaterialLibraryView from "../material/MaterialLibraryView.vue";
import ProfilePane from "./ProfilePane.vue";

const props = defineProps<{ shell: AppShell }>();
const {
  clearExperienceImportFocus, desktopApi, experienceImportFocus, materialsTab, openAgentTask,
  openAsset, openRepositoryTracker, repositoryNavigation, repositoryVisit, requestResumePreview,
  resumeWorkspace, returnToImportConversation, showChat, showMaterials, showSidebar,
  startDeliveryResumeFile, updateRepositoryNavigation,
} = props.shell;

const tabs = [
  { key: "resumes", label: "简历", icon: FileText },
  { key: "experiences", label: "经历", icon: Library },
  { key: "profile", label: "个人信息", icon: IdCard },
  { key: "answers", label: "常用回答", icon: MessageSquareQuote },
  { key: "files", label: "附件与材料", icon: FolderOpen },
] as const satisfies ReadonlyArray<{ key: MaterialsTab; label: string; icon: unknown }>;

/** The open tab. One with something to save asks before it goes away. */
const pane = ref<{ confirmLeave?: () => Promise<boolean> | boolean }>();
const loopResume = ref<JobRepositoryResume>();

async function confirmLeave(): Promise<boolean> {
  return await pane.value?.confirmLeave?.() ?? true;
}

async function changeTab(next: MaterialsTab | undefined): Promise<void> {
  if (next && next !== materialsTab.value && await confirmLeave()) showMaterials(next);
}

function loopStarted(taskId: string): void {
  loopResume.value = undefined;
  openAgentTask(taskId);
}

defineExpose({ confirmLeave });
</script>

<template>
  <div class="workspace-page">
    <WorkspacePageHeader :tab="materialsTab" :title="$t('我的资料')" :tabs="tabs" :tabs-label="$t('我的资料')"
      @update:tab="changeTab" @toggle-sidebar="showSidebar" />
    <SegmentViewTransition :view-key="materialsTab" :order="tabs.map(({ key }) => key)">
      <JobRepositoryView
        v-if="materialsTab === 'resumes'"
        :key="repositoryVisit"
        :navigation="repositoryNavigation.resumes"
        @navigate="updateRepositoryNavigation"
        @open="requestResumePreview"
        @show-asset="openAsset"
        @record="(initial, asset) => openRepositoryTracker('resumes', asset, initial)"
        @tracker="openRepositoryTracker('resumes', $event)"
        @delivery="startDeliveryResumeFile"
        @resume-loop="loopResume = $event"
        @resumes-changed="applyResumeChange(resumeWorkspace, $event)"
        @open-chat="showChat"
      />
      <ExperienceLibraryView
        v-else-if="materialsTab === 'experiences'"
        ref="pane"
        :import-focus="experienceImportFocus"
        @return-import="returnToImportConversation"
        @clear-import-focus="clearExperienceImportFocus"
      />
      <ProfilePane v-else-if="materialsTab === 'profile'" ref="pane"
        :open-experiences="() => showMaterials('experiences')" />
      <CommonAnswersPane v-else-if="materialsTab === 'answers'" ref="pane" />
      <MaterialLibraryView v-else @open-chat="showChat" />
    </SegmentViewTransition>
    <ResumeJobLoopDialog v-if="loopResume" :api="desktopApi"
      :resume="loopResume"
      @close="loopResume = undefined" @started="loopStarted" />
  </div>
</template>
