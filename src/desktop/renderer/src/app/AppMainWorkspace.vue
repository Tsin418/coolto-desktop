<script setup lang="ts">
import { ref, watch } from "vue";

import AgentTasksView from "../agent-tasks/AgentTasksView.vue";
import ApplicationTrackerView from "../components/ApplicationTrackerView.vue";
import FindJobsView from "../find-jobs/FindJobsView.vue";
import MailUpdateDialog from "../mail/MailUpdateDialog.vue";
import NoticeUndoBar from "../mail/NoticeUndoBar.vue";
import MyMaterialsView from "../my-materials/MyMaterialsView.vue";
import PasteJobHost from "../paste-job/PasteJobHost.vue";
import { openSettings } from "../settings/open-settings";
import TodayView from "../today/TodayView.vue";
import AppChatWorkspace from "./AppChatWorkspace.vue";
import UnfinishedChangeNotice from "./UnfinishedChangeNotice.vue";
import UnreadableRecordsNotice from "./UnreadableRecordsNotice.vue";
import type { AppShell } from "./use-app-shell";

const props = defineProps<{ shell: AppShell }>();
const {
  activeView, agentTaskFocusRequest, applyingJobId, closeTracker, current, desktopApi, importResume,
  openAgentTask, openApply, openApplyQueue, openAsset, selectChat, showChat, showFindJobs, showSidebar, showTracker,
  startInterviewPrepFor, startMailUpdate, trackerContext,
} = props.shell;

const materials = ref<InstanceType<typeof MyMaterialsView>>();
/** The open dialog for a notice, with the mail when it came from a connected mailbox. */
const notice = ref<{ found?: { id: string; text: string } | undefined }>();
watch(activeView, () => { notice.value = undefined; });

/** False when the user stays, because something there is not saved. */
function confirmLeave(): Promise<boolean> | boolean {
  return materials.value?.confirmLeave() ?? true;
}

function openApplication(applicationId: string, interviewId?: string): void {
  showTracker({ applicationId, ...(interviewId ? { interviewId } : {}) });
}

defineExpose({ confirmLeave });
</script>

<template>
  <main class="main-workspace">
    <TodayView
      v-if="activeView === 'today'"
      @toggle-sidebar="showSidebar"
      @open-application="openApplication"
      @apply="openApply"
      @apply-many="openApplyQueue"
      @find-jobs="showFindJobs('search')"
      @my-jobs="showFindJobs('mine')"
      @import-resume="importResume"
      @connect-model="openSettings('ai')"
      @open-chat="showChat"
      @prepare-interview="startInterviewPrepFor"
      @paste-notice="notice = { found: $event }"
    />
    <FindJobsView v-else-if="activeView === 'find_jobs'" :shell="shell" />
    <ApplicationTrackerView
      v-else-if="activeView === 'tracker'"
      :context="trackerContext"
      @toggle-sidebar="showSidebar"
      @close="closeTracker"
      @apply="openApply"
      @apply-many="openApplyQueue"
      @open-asset="openAsset"
      @prepare-interview="startInterviewPrepFor"
      @update-from-mail="startMailUpdate"
    />
    <MyMaterialsView v-else-if="activeView === 'materials'" ref="materials" :shell="shell" />
    <AgentTasksView
      v-else-if="activeView === 'agent_tasks'"
      :api="desktopApi"
      :focus-request="agentTaskFocusRequest"
      @toggle-sidebar="showSidebar"
      @open-conversation="selectChat"
      @open-job="openAsset('jd', $event)"
      @apply="openApply"
    />
    <AppChatWorkspace v-else :shell="shell" @apply="openApply" />
    <PasteJobHost v-if="activeView === 'today' || activeView === 'find_jobs' || applyingJobId" :shell="shell" />
    <UnfinishedChangeNotice :api="desktopApi" />
    <UnreadableRecordsNotice :api="desktopApi" />
    <NoticeUndoBar :chat="!['today', 'find_jobs', 'tracker', 'materials', 'agent_tasks'].includes(activeView)" @open="openApplication" />
    <MailUpdateDialog v-if="notice" :api="desktopApi" :found="notice.found" @close="notice = undefined" @submit="startMailUpdate" />
  </main>
</template>
