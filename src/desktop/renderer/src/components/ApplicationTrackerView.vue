<script setup lang="ts">
import { ArrowLeft, ClipboardPaste, Menu, Plus, RefreshCw, Search } from "@lucide/vue";
import { onMounted, ref } from "vue";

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
import { useBoardOutcomes } from "../tracker/use-board-outcomes";
import TodayDoneBar from "../today/TodayDoneBar.vue";
import { useBatchSelection } from "../tracker/use-batch-selection";
import { useTrackerLiveRefresh } from "../tracker/use-tracker-live-refresh";
import { useTrackerOverview } from "../tracker/use-tracker-overview";
import { useTrackerSyncRecovery } from "../tracker/use-tracker-sync-recovery";
import { useTrackerDialogEscape } from "../tracker/use-tracker-dialog-escape";
import TrackerFilterBar from "./TrackerFilterBar.vue";
import TrackerViewToolbar from "./TrackerViewToolbar.vue";
import SheetBatchBar from "./SheetBatchBar.vue";
import SheetImportDialog from "./SheetImportDialog.vue";
import { exportApplications } from "../tracker/sheet-export";
import { sheetBusy } from "../tracker/use-sheet-batch";
import MailUpdateDialog from "../mail/MailUpdateDialog.vue";

const props = defineProps<{ context?: TrackerNavigationContext }>();
const emit = defineEmits<{
  toggleSidebar: [];
  close: [];
  openAsset: [kind: "jd" | "resume", id: string];
  /** The user wants to apply for this saved job: opens the materials for it. */
  apply: [jdId: string];
  applyMany: [jdIds: string[]];
  applicationOpened: [applicationId: string];
  prepareInterview: [applicationId: string];
  updateFromMail: [mail: string];
}>();
const mailOpen = ref(false);
const sheetOpen = ref(false);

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
  view: () => activeView.value,
  shown: () => filtered.value,
  events: () => overview.snapshot.value.statusEvents,
  interviews: () => overview.snapshot.value.interviews,
});
provideInterviewClashes(() => overview.snapshot.value.interviews, () => tracker.applications.value);
const outcomes = useBoardOutcomes(page, overview, childrenChanged);
useEscapeLayer(() => Boolean(selection.ids.value), selection.stop);
const comparing = ref(false);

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
  emit("prepareInterview", selected.id);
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
        <ClipboardPaste :size="15" aria-hidden="true" />{{ $t('粘贴通知') }}
      </button>
      <button class="primary-button tracker-create-button" type="button" @click="openCreate()">
        <Plus :size="15" aria-hidden="true" />{{ $t('记录投递') }}
      </button>
    </header>
    <!-- In a low window this part scrolls as one; the header, the panel and the bars over it stay put. -->
    <div class="tracker-main">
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
        :events="overview.snapshot.value.statusEvents" :interviews="overview.snapshot.value.interviews"
        :reminders="overview.snapshot.value.reminders" />
      <TrackerViewToolbar v-model:view="activeView" v-model:order="order"
        :selecting="Boolean(selection.ids.value)" @select="toggleSelecting"
        :importing="sheetBusy()" :empty="!tracker.applications.value.length"
        @import="sheetOpen = true" @export="exportApplications(tracker.applications.value)" />
      <SheetBatchBar @changed="page.tracker.refresh(); childrenChanged()" />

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
        @apply-many="$emit('applyMany', $event)"
        @record="record"
        @open-job="openAsset('jd', $event)"
        @compare-offers="comparing = true"
      />
    </div>

    <ApplicationDetailShell
      v-if="tracker.selected.value"
      :application="tracker.selected.value"
      :references="tracker.references.value"
      :busy="tracker.busy.value"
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
      @prepare-interview="prepareInterview"
    />

    <ApplicationActionBar :selection="selection" :change="statusChange" :busy="tracker.busy.value"
      :removed="page.removed.value" @undo-delete="page.undoDelete" @dismiss-removed="page.removed.value = undefined" />
    <TodayDoneBar :done="outcomes.done.value" :error="outcomes.error.value" :next-label="$t('记下一轮')"
      @next="outcomes.next($event)" @wait="outcomes.awaitOffer" @undo="outcomes.undo()" @dismiss="outcomes.dismiss()" />
    <ApplicationTrackerDialogs v-model:comparing="comparing" :page="page" :overview="overview" :recovery="recovery" />
    <SheetImportDialog v-if="sheetOpen" :applications="tracker.applications.value" @close="sheetOpen = false" />
    <MailUpdateDialog v-if="mailOpen" :api="desktopApi" @close="mailOpen = false"
      @submit="$emit('updateFromMail', $event)" />
  </div>
</template>
