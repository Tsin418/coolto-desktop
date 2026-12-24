<script setup lang="ts">
import { ArrowLeft, Mail, Menu, Plus, RefreshCw, Search } from "@lucide/vue";
import { onMounted, ref } from "vue";

import type { TrackerNavigationContext } from "../tracker/tracker-navigation";
import { useApplicationTrackerPage } from "../tracker/use-application-tracker-page";
import { desktopApi } from "../lib/desktop-api";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import ApplicationCreateDialog from "./ApplicationCreateDialog.vue";
import ApplicationCorrectionDialog from "./ApplicationCorrectionDialog.vue";
import ApplicationDeleteDialog from "./ApplicationDeleteDialog.vue";
import ApplicationDetailShell from "./ApplicationDetailShell.vue";
import ApplicationStatusDialog from "./ApplicationStatusDialog.vue";
import ApplicationTransitionDialog from "./ApplicationTransitionDialog.vue";
import ApplicationTrackerStage from "./ApplicationTrackerStage.vue";
import { useTrackerLiveRefresh } from "../tracker/use-tracker-live-refresh";
import { useTrackerLoop } from "../tracker/use-tracker-loop";
import { useTrackerOverview } from "../tracker/use-tracker-overview";
import { useTrackerSyncRecovery } from "../tracker/use-tracker-sync-recovery";
import { useTrackerDialogEscape } from "../tracker/use-tracker-dialog-escape";
import TrackerFilterBar from "./TrackerFilterBar.vue";
import TrackerSyncIssuesDialog from "./TrackerSyncIssuesDialog.vue";
import TrackerViewToolbar from "./TrackerViewToolbar.vue";
import ApplicationLoopDialog from "../agent-tasks/ApplicationLoopDialog.vue";
import MailUpdateDialog from "../mail/MailUpdateDialog.vue";

const props = defineProps<{ context?: TrackerNavigationContext; conversationId?: string }>();
const emit = defineEmits<{
  toggleSidebar: [];
  close: [];
  openAsset: [kind: "jd" | "resume", id: string];
  applicationOpened: [applicationId: string];
  openAgentTask: [taskId: string];
  prepareInterview: [title: string, company: string];
  updateFromMail: [mail: string];
}>();
const mailOpen = ref(false);

const page = useApplicationTrackerPage(() => props.context, () => childrenChanged());
const overview = useTrackerOverview();
const recovery = useTrackerSyncRecovery(async () => {
  await Promise.all([tracker.load(), overview.load()]);
});
onMounted(() => Promise.all([overview.load(), recovery.load()]));
useTrackerDialogEscape(page, recovery);
useTrackerLiveRefresh(() => Promise.all([page.tracker.refresh(), childrenChanged()]));
const {
  activeView, applicationsFor, asset, clearFilter, confirmDelete, confirmTransition,
  correctionProposal, createInitial, createOpen, createProposal, deleteTarget, dropApplication,
  executeCorrection, executeCreate, filtered, linkedInterviews, notice, order, prepareCreate,
  prepareTransition, query, requestDelete, statusChange, tracker, transitionApplication,
  transitionTarget, updateSelected,
} = page;
const { loop, startLoop } = useTrackerLoop(tracker.selected);

function openAsset(kind: "jd" | "resume", id: string): void {
  emit("openAsset", kind, id);
}
async function refresh(): Promise<void> {
  await Promise.all([tracker.load(), overview.load(), recovery.load()]);
}
async function childrenChanged(): Promise<void> {
  await Promise.all([overview.load(), recovery.load()]);
}
function openApplication(application: (typeof filtered.value)[number]): void {
  tracker.selected.value = application;
  emit("applicationOpened", application.id);
}
function prepareInterview(): void {
  const selected = tracker.selected.value;
  if (!selected) return;
  emit("prepareInterview", selected.jdTitleSnapshot ?? selected.roleName, selected.companyName);
}
</script>

<template>
  <div class="tracker-view">
    <header class="tracker-view-header window-drag">
      <button class="page-sidebar-toggle icon-button no-drag" type="button" :aria-label="$t('打开侧栏')" :title="$t('打开侧栏')"
        @click="$emit('toggleSidebar')">
        <Menu :size="17" aria-hidden="true" />
      </button>
      <button v-if="context?.returnToRepository" class="tracker-back-button no-drag" type="button" @click="$emit('close')">
        <ArrowLeft :size="16" aria-hidden="true" />
        {{ context.returnToRepository.view === 'jobs' ? $t('返回我的岗位') : $t('返回我的简历') }}
      </button>
      <h1 class="tracker-page-title" :class="{ 'sr-only': context?.returnToRepository }">{{ $t('投递与面试') }}</h1>
      <label class="tracker-search">
        <Search :size="15" aria-hidden="true" />
        <input v-model="query" :placeholder="$t('搜索公司或岗位')" :aria-label="$t('搜索投递记录')" />
      </label>
      <button
        class="tracker-refresh-button"
        type="button"
        :disabled="tracker.loading.value"
        :aria-label="$t('刷新投递记录')"
        :title="$t('刷新投递记录')"
        @click="refresh"
      >
        <RefreshCw :size="16" :class="{ spin: tracker.loading.value }" aria-hidden="true" />
      </button>
      <button class="secondary-button tracker-create-button" type="button" @click="mailOpen = true">
        <Mail :size="15" aria-hidden="true" />{{ $t('从邮件更新') }}
      </button>
      <button class="primary-button tracker-create-button" type="button" @click="createOpen = true">
        <Plus :size="15" aria-hidden="true" />{{ $t('记录投递') }}
      </button>
    </header>
    <TrackerFilterBar :asset-title="asset?.title" :query="query"
      :no-match="Boolean(tracker.applications.value.length) && !filtered.length"
      @clear-asset="clearFilter" @clear-query="query = ''" />

    <div v-if="tracker.error.value || overview.error.value" class="tracker-error-banner" role="alert">
      <span>{{ tracker.error.value || overview.error.value }}</span>
      <button type="button" @click="refresh">{{ $t('重试') }}</button>
    </div>
    <div v-if="notice" class="tracker-error-banner" role="alert">
      <span>{{ notice }}</span>
      <button type="button" @click="notice = undefined">{{ $t('知道了') }}</button>
    </div>
    <div v-if="recovery.issues.value.length" class="tracker-error-banner" role="alert">
      <span>{{ $tf('{count} 项投递修改需要处理', { count: recovery.issues.value.length }) }}</span>
      <button type="button" @click="recovery.open.value = true">{{ $t('查看并处理') }}</button>
    </div>

    <TrackerViewToolbar v-model:view="activeView" v-model:order="order" />

    <ApplicationTrackerStage
      :active-view="activeView"
      :loading="tracker.loading.value"
      :busy="tracker.busy.value"
      :has-applications="Boolean(tracker.applications.value.length)"
      :filtered="filtered"
      :interviews="overview.snapshot.value.interviews"
      :reminders="overview.snapshot.value.reminders"
      :events="overview.snapshot.value.statusEvents"
      :applications-for="applicationsFor"
      @open="openApplication"
      @transition="prepareTransition"
      @correct="statusChange.correct"
      @dropped="dropApplication"
    />

    <ApplicationDetailShell
      v-if="tracker.selected.value"
      :application="tracker.selected.value"
      :references="tracker.references.value"
      :busy="tracker.busy.value"
      :loops-enabled="Boolean(conversationId)"
      :error="tracker.error.value"
      :focus-interview-id="tracker.selected.value.id === context?.applicationId ? context?.interviewId : undefined"
      @close="tracker.selected.value = undefined"
      @update="updateSelected"
      @transition="prepareTransition(tracker.selected.value!, $event)"
      @correct-status="statusChange.correct(tracker.selected.value!)"
      @references-changed="tracker.loadReferences"
      @delete="requestDelete(tracker.selected.value!)"
      @open-url="openPresentedBrowser(desktopApi, { url: $event })"
      @open-asset="openAsset"
      @children-changed="childrenChanged"
      @start-loop="startLoop"
      @prepare-interview="prepareInterview"
    />

    <Transition name="overlay-fade">
      <ApplicationCreateDialog
        v-if="createOpen"
        :references="tracker.references.value"
        :initial="createInitial"
        :proposal="createProposal"
        :busy="tracker.busy.value"
        :error="tracker.error.value"
        @close="createOpen = false; createProposal = undefined"
        @back="createProposal = undefined"
        @references-changed="tracker.loadReferences"
        @review="prepareCreate"
        @confirm="executeCreate"
      />
    </Transition>
    <Transition name="overlay-fade">
      <ApplicationCorrectionDialog
        v-if="correctionProposal"
        :proposal="correctionProposal"
        :busy="tracker.busy.value"
        :error="tracker.error.value"
        @close="correctionProposal = undefined"
        @confirm="executeCorrection"
      />
    </Transition>
    <Transition name="overlay-fade">
      <ApplicationTransitionDialog
        v-if="transitionApplication && transitionTarget"
        :application="transitionApplication"
        :target="transitionTarget"
        :busy="tracker.busy.value"
        :error="tracker.error.value"
        @close="transitionApplication = undefined; transitionTarget = undefined"
        @confirm="confirmTransition"
      />
    </Transition>
    <Transition name="overlay-fade">
      <ApplicationStatusDialog
        v-if="statusChange.request.value"
        :request="statusChange.request.value"
        :busy="tracker.busy.value"
        :error="tracker.error.value"
        @close="statusChange.request.value = undefined"
        @confirm="statusChange.confirm"
      />
    </Transition>
    <Transition name="overlay-fade">
      <ApplicationDeleteDialog
        v-if="deleteTarget"
        :application="deleteTarget"
        :busy="tracker.busy.value"
        :error="tracker.error.value"
        :child-counts="overview.countsOf(deleteTarget.id)"
        :linked-events="linkedInterviews.length"
        @close="deleteTarget = undefined"
        @confirm="confirmDelete"
      />
    </Transition>
    <Transition name="overlay-fade">
      <TrackerSyncIssuesDialog
        v-if="recovery.open.value"
        :issues="recovery.issues.value"
        :proposal="recovery.proposal.value"
        :busy="recovery.busy.value"
        :error="recovery.error.value"
        @close="recovery.open.value = false"
        @back="recovery.proposal.value = undefined"
        @prepare="recovery.prepare"
        @confirm="recovery.execute"
      />
    </Transition>
    <MailUpdateDialog v-if="mailOpen" :api="desktopApi" @close="mailOpen = false"
      @submit="$emit('updateFromMail', $event)" />
    <ApplicationLoopDialog v-if="loop"
      :api="desktopApi" :conversation-id="conversationId ?? ''" :application="loop.application"
      :interviews="loop.interviews" :kind="loop.kind" @close="loop = undefined"
      @started="loop = undefined; $emit('openAgentTask', $event)" />
  </div>
</template>
