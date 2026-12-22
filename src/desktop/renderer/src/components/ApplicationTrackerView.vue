<script setup lang="ts">
import { ArrowLeft, Plus, RefreshCw, Search } from "@lucide/vue";
import { onMounted, ref } from "vue";

import type { TrackerNavigationContext } from "../tracker/tracker-navigation";
import { useApplicationTrackerPage } from "../tracker/use-application-tracker-page";
import { desktopApi } from "../lib/desktop-api";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import { APPLICATION_BOARD_COLUMNS } from "../tracker/application-board";
import ApplicationCreateDialog from "./ApplicationCreateDialog.vue";
import ApplicationCorrectionDialog from "./ApplicationCorrectionDialog.vue";
import ApplicationDeleteDialog from "./ApplicationDeleteDialog.vue";
import ApplicationDetailShell from "./ApplicationDetailShell.vue";
import ApplicationTransitionDialog from "./ApplicationTransitionDialog.vue";
import ApplicationTrackerStage from "./ApplicationTrackerStage.vue";
import ApplicationViewSwitcher from "./ApplicationViewSwitcher.vue";
import { useTrackerOverview } from "../tracker/use-tracker-overview";
import { useTrackerSyncRecovery } from "../tracker/use-tracker-sync-recovery";
import { useTrackerDialogEscape } from "../tracker/use-tracker-dialog-escape";
import TrackerSyncIssuesDialog from "./TrackerSyncIssuesDialog.vue";
import ApplicationLoopDialog from "../agent-tasks/ApplicationLoopDialog.vue";
import type { ApplicationRecord, InterviewRound } from "@desktop/types";

const props = defineProps<{ context?: TrackerNavigationContext; conversationId?: string }>();
const emit = defineEmits<{
  close: [];
  openAsset: [kind: "jd" | "resume", id: string];
  applicationOpened: [applicationId: string];
  openAgentTask: [taskId: string];
  prepareInterview: [title: string, company: string];
}>();
const loopKind = ref<"follow_up" | "briefing">();
const loopInterviews = ref<InterviewRound[]>([]);
const loopApplication = ref<ApplicationRecord>();

const page = useApplicationTrackerPage(() => props.context, () => childrenChanged());
const overview = useTrackerOverview();
const recovery = useTrackerSyncRecovery(async () => {
  await Promise.all([tracker.load(), overview.load()]);
});
onMounted(() => Promise.all([overview.load(), recovery.load()]));
useTrackerDialogEscape(page, recovery);
const {
  activeView, applicationsFor, confirmDelete, confirmTransition,
  correctionProposal, createInitial, createOpen, createProposal, deleteTarget,
  executeCorrection, executeCreate, filtered, prepareCreate, prepareTransition,
  query, tracker, transitionApplication, transitionTarget, updateSelected,
} = page;

function openAsset(kind: "jd" | "resume", id: string): void {
  emit("openAsset", kind, id);
}
async function refresh(): Promise<void> {
  await recovery.retryPending();
  await Promise.all([tracker.load(), overview.load(), recovery.load()]);
}
async function childrenChanged(): Promise<void> {
  await Promise.all([overview.load(), recovery.load()]);
}
function openApplication(application: (typeof filtered.value)[number]): void {
  tracker.selected.value = application;
  emit("applicationOpened", application.id);
}
function startLoop(kind: "follow_up" | "briefing", interviews: InterviewRound[]): void {
  loopKind.value = kind;
  loopInterviews.value = interviews;
  loopApplication.value = tracker.selected.value;
}
function prepareInterview(): void {
  const selected = tracker.selected.value;
  if (!selected) return;
  emit("prepareInterview", selected.jdTitleSnapshot ?? selected.roleName, selected.companyName);
}
</script>

<template>
  <div class="tracker-view">
    <header class="tracker-view-header">
      <button class="tracker-back-button" type="button" @click="$emit('close')">
        <ArrowLeft :size="16" aria-hidden="true" />
        {{ context?.returnToRepository ? $t('返回求职仓库') : $t('返回对话') }}
      </button>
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
      <button class="primary-button tracker-create-button" type="button" @click="createOpen = true">
        <Plus :size="15" aria-hidden="true" />{{ $t('记录投递') }}
      </button>
    </header>
    <div v-if="context?.asset" class="tracker-context-filter">
      {{ $tf('仅显示与 {title} 精确关联的投递', { title: context.asset.title }) }}
    </div>

    <div v-if="tracker.error.value || overview.error.value" class="tracker-error-banner" role="alert">
      <span>{{ tracker.error.value || overview.error.value }}</span>
      <button type="button" @click="refresh">{{ $t('重试') }}</button>
    </div>
    <div v-if="recovery.issues.value.length" class="tracker-error-banner" role="alert">
      <span>{{ $tf('{count} 项 Tracker 修改需要处理', { count: recovery.issues.value.length }) }}</span>
      <button type="button" @click="recovery.open.value = true">{{ $t('查看并处理') }}</button>
    </div>

    <div class="tracker-view-toolbar">
      <ApplicationViewSwitcher v-model="activeView" />
      <div class="tracker-stage-legend" :aria-label="$t('阶段颜色说明')">
        <span v-for="column in APPLICATION_BOARD_COLUMNS" :key="column.key" :class="`stage-${column.key}`">
          <i aria-hidden="true" />{{ $t(column.title) }}
        </span>
      </div>
    </div>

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
    />

    <ApplicationDetailShell
      v-if="tracker.selected.value"
      :application="tracker.selected.value"
      :references="tracker.references.value"
      :busy="tracker.busy.value"
      :loops-enabled="Boolean(conversationId)"
      :error="tracker.error.value"
      :focus-interview-id="context?.interviewId"
      @close="tracker.selected.value = undefined"
      @update="updateSelected"
      @transition="prepareTransition(tracker.selected.value!, $event)"
      @delete="deleteTarget = tracker.selected.value"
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
      <ApplicationDeleteDialog
        v-if="deleteTarget"
        :application="deleteTarget"
        :busy="tracker.busy.value"
        :error="tracker.error.value"
        :child-counts="{
          interviews: overview.snapshot.value.interviews.filter(item => item.applicationId === deleteTarget!.id).length,
          notes: overview.snapshot.value.notes.filter(item => item.applicationId === deleteTarget!.id).length,
          reminders: overview.snapshot.value.reminders.filter(item => item.applicationId === deleteTarget!.id).length,
        }"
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
    <ApplicationLoopDialog v-if="loopKind && loopApplication"
      :api="desktopApi" :conversation-id="conversationId ?? ''" :application="loopApplication"
      :interviews="loopInterviews" :kind="loopKind" @close="loopKind = undefined"
      @started="loopKind = undefined; $emit('openAgentTask', $event)" />
  </div>
</template>
