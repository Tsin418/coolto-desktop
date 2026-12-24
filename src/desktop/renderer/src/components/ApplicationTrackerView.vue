<script setup lang="ts">
import { ArrowLeft, Mail, Plus, RefreshCw, Search } from "@lucide/vue";
import { onMounted, ref, watch } from "vue";

import type { ApplicationJdOption, ApplicationRecord } from "@desktop/types";
import { useEscapeLayer } from "../composables/use-escape-layer";
import type { TrackerNavigationContext } from "../tracker/tracker-navigation";
import { useApplicationTrackerPage } from "../tracker/use-application-tracker-page";
import { desktopApi } from "../lib/desktop-api";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import ApplicationDetailShell from "./ApplicationDetailShell.vue";
import ApplicationActionBar from "./ApplicationActionBar.vue";
import ApplicationStatsBar from "./ApplicationStatsBar.vue";
import ApplicationTrackerDialogs from "./ApplicationTrackerDialogs.vue";
import ApplicationTrackerStage from "./ApplicationTrackerStage.vue";
import { provideInterviewClashes } from "../tracker/interview-clash-warnings";
import { useBatchSelection } from "../tracker/use-batch-selection";
import { useTrackerLiveRefresh } from "../tracker/use-tracker-live-refresh";
import { useTrackerLoop } from "../tracker/use-tracker-loop";
import { useTrackerOverview } from "../tracker/use-tracker-overview";
import { useTrackerSyncRecovery } from "../tracker/use-tracker-sync-recovery";
import { useTrackerDialogEscape } from "../tracker/use-tracker-dialog-escape";
import TrackerFilterBar from "./TrackerFilterBar.vue";
import TrackerViewToolbar from "./TrackerViewToolbar.vue";
import ApplicationLoopDialog from "../agent-tasks/ApplicationLoopDialog.vue";
import MailUpdateDialog from "../mail/MailUpdateDialog.vue";

const props = defineProps<{ context?: TrackerNavigationContext; conversationId?: string }>();
const emit = defineEmits<{
  close: [];
  openAsset: [kind: "jd" | "resume", id: string];
  /** The user wants to apply for this saved job: opens the materials for it. */
  apply: [jdId: string];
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
  activeView, applicationsFor, asset, clearFilter, dropApplication, filtered, notice, offerTarget,
  openCreate, order, query, requestDelete, saveSelected, statusChange, toApply, tracker,
} = page;
const selection = useBatchSelection({
  shown: () => filtered.value,
  events: () => overview.snapshot.value.statusEvents,
  interviews: () => overview.snapshot.value.interviews,
});
provideInterviewClashes(() => overview.snapshot.value.interviews, () => tracker.applications.value);
useEscapeLayer(() => Boolean(selection.ids.value), selection.stop);
// Only the board shows what is chosen; a click elsewhere opens the application.
watch(activeView, selection.stop);
const comparing = ref(false);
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
function openApplication(application: ApplicationRecord): void {
  if (selection.ids.value) { selection.toggle(application); return; }
  tracker.selected.value = application;
  emit("applicationOpened", application.id);
}
function toggleSelecting(): void {
  if (selection.ids.value) { selection.stop(); return; }
  // The open panel would cover the cards to choose from.
  tracker.selected.value = undefined;
  selection.start();
}
function record(job: ApplicationJdOption): void {
  openCreate({ jdId: job.id });
}
function prepareInterview(): void {
  const selected = tracker.selected.value;
  if (!selected) return;
  emit("prepareInterview", selected.jdTitleSnapshot ?? selected.roleName, selected.companyName);
}
</script>

<template>
  <div class="tracker-view">
    <h1 class="sr-only">{{ $t('投递追踪') }}</h1>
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
      <button class="secondary-button tracker-create-button" type="button" @click="mailOpen = true">
        <Mail :size="15" aria-hidden="true" />{{ $t('从邮件更新') }}
      </button>
      <button class="primary-button tracker-create-button" type="button" @click="openCreate()">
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

    <ApplicationStatsBar :applications="tracker.applications.value"
      :events="overview.snapshot.value.statusEvents" :interviews="overview.snapshot.value.interviews" />
    <TrackerViewToolbar v-model:view="activeView" v-model:order="order"
      :selecting="Boolean(selection.ids.value)" @select="toggleSelecting" />

    <ApplicationTrackerStage
      :active-view="activeView"
      :loading="tracker.loading.value"
      :busy="tracker.busy.value"
      :has-applications="Boolean(tracker.applications.value.length)"
      :filtered="filtered"
      :interviews="overview.snapshot.value.interviews"
      :reminders="overview.snapshot.value.reminders"
      :to-apply="toApply"
      :chosen="selection.ids.value"
      :applications-for="applicationsFor"
      @open="openApplication"
      @transition="statusChange.change"
      @correct="statusChange.correct"
      @dropped="dropApplication"
      @apply="$emit('apply', $event)"
      @record="record"
      @open-job="openAsset('jd', $event)"
      @compare-offers="comparing = true"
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
      @update="saveSelected"
      @transition="statusChange.change(tracker.selected.value!, $event)"
      @correct-status="statusChange.correct(tracker.selected.value!)"
      @references-changed="tracker.loadReferences"
      @delete="requestDelete(tracker.selected.value!)"
      @open-url="openPresentedBrowser(desktopApi, { url: $event })"
      @open-asset="openAsset"
      @edit-offer="offerTarget = tracker.selected.value"
      @children-changed="childrenChanged(); tracker.refresh()"
      @start-loop="startLoop"
      @prepare-interview="prepareInterview"
    />

    <ApplicationActionBar :selection="selection" :change="statusChange" :busy="tracker.busy.value" />
    <ApplicationTrackerDialogs v-model:comparing="comparing" :page="page" :overview="overview" :recovery="recovery" />
    <MailUpdateDialog v-if="mailOpen" :api="desktopApi" @close="mailOpen = false"
      @submit="mailOpen = false; $emit('updateFromMail', $event)" />
    <ApplicationLoopDialog v-if="loop"
      :api="desktopApi" :conversation-id="conversationId ?? ''" :application="loop.application"
      :interviews="loop.interviews" :kind="loop.kind" @close="loop = undefined"
      @started="loop = undefined; $emit('openAgentTask', $event)" />
  </div>
</template>
