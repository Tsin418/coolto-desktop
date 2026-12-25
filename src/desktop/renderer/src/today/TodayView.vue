<script setup lang="ts">
import { ClipboardPaste, Menu } from "@lucide/vue";
import { computed, nextTick, shallowRef } from "vue";

import HeldSubmissions from "../agent-tasks/HeldSubmissions.vue";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import { desktopApi } from "../lib/desktop-api";
import MailFoundNotices from "../mail/MailFoundNotices.vue";
import { openReply } from "../reply/open-reply";
import { trackerNow } from "../tracker/tracker-clock";
import TodayBooking from "./TodayBooking.vue";
import TodayDeadlines from "./TodayDeadlines.vue";
import TodayDoneBar from "./TodayDoneBar.vue";
import TodayCompanyNews from "./TodayCompanyNews.vue";
import TodayFollowUps from "./TodayFollowUps.vue";
import TodayInterviews from "./TodayInterviews.vue";
import TodayJobs from "./TodayJobs.vue";
import TodayNextStep from "./TodayNextStep.vue";
import TodayReminders from "./TodayReminders.vue";
import TodayResults from "./TodayResults.vue";
import TodayResumeToOrganise from "./TodayResumeToOrganise.vue";
import TodayUnsavedJobs from "./TodayUnsavedJobs.vue";
import TodayWrapUp from "./TodayWrapUp.vue";
import { nextStep, type TodaySectionId } from "./today-next-step";
import { useToday } from "./use-today";
import { useTodayActions } from "./use-today-actions";

/**
 * What the user should do today. Reads the data on this computer only; needs no model.
 * The shell answers the events; this page never changes the page itself.
 */
const emit = defineEmits<{
  toggleSidebar: [];
  /** Opens the application, at one of its interviews when there is one. */
  openApplication: [applicationId: string, interviewId?: string];
  /** Opens the panel that gets one saved job applied for. */
  apply: [jdId: string];
  /** Applies for several saved jobs one after another. */
  applyMany: [jdIds: string[]];
  findJobs: [];
  myJobs: [];
  importResume: [];
  connectModel: [];
  openChat: [];
  /** Opens a chat that prepares this interview. */
  prepareInterview: [applicationId: string, interviewId: string];
  /** Opens the dialog that takes a pasted mail, SMS or chat message, or checks one found in a mailbox. */
  pasteNotice: [found?: { id: string; text: string }];
}>();

const { agenda, data, error, load } = useToday();
const actions = useTodayActions(load);
/** The end of the page, for what only says that all is well. */
const tail = shallowRef<HTMLElement>();
const { busy, done, error: saveError } = actions;

const setup = computed(() => ({
  aiReady: data.value?.aiReady ?? true, hasResume: data.value?.hasResume ?? true,
  hasJobs: data.value?.hasJobs ?? false, hasApplications: (data.value?.applications.length ?? 0) > 0,
}));
const step = computed(() => agenda.value &&
  nextStep(agenda.value, setup.value, data.value?.held.length ?? 0, trackerNow.value));

const join = (url: string) => actions.use(() => desktopApi.shell.openExternal(url), "没能打开会议链接");
const openLink = (url: string) => actions.use(() => desktopApi.shell.openExternal(url), "没能打开链接");
const copy = (text: string) => actions.use(() => navigator.clipboard.writeText(text), "没能复制");
const openPage = (url: string, tabId: string) =>
  actions.use(() => openPresentedBrowser(desktopApi, { url, tabId }), "没能打开页面");

async function show(section: TodaySectionId): Promise<void> {
  await nextTick();
  const heading = document.getElementById(`today-${section}`);
  heading?.scrollIntoView({ block: "start", behavior: "smooth" });
  heading?.focus({ preventScroll: true });
}

function go(): void {
  const action = step.value?.action;
  if (!action) return;
  if (action.kind === "join") void join(action.url);
  else if (action.kind === "open") emit("openApplication", action.applicationId, action.interviewId || undefined);
  else if (action.kind === "prepare") emit("prepareInterview", action.applicationId, action.interviewId);
  else if (action.kind === "reschedule") {
    openReply({ applicationId: action.applicationId, interviewId: action.interviewId, kind: "times" });
  } else if (action.kind === "section") void show(action.section);
  else if (action.kind === "apply") emit("apply", action.jdId);
  else if (action.kind === "connect") emit("connectModel");
  else if (action.kind === "resume") emit("importResume");
  else emit("findJobs");
}
</script>

<template>
  <section class="today-view" data-testid="today-view">
    <header class="today-header window-drag">
      <button class="today-icon today-sidebar-button no-drag" type="button" :aria-label="$t('打开侧栏')" :title="$t('打开侧栏')"
        @click="emit('toggleSidebar')"><Menu :size="18" aria-hidden="true" /></button>
      <div><h1>{{ $t('今天') }}</h1>
        <p>{{ new Date(trackerNow).toLocaleDateString($locale(), { month: 'long', day: 'numeric', weekday: 'long' }) }}</p></div>
      <button type="button" class="small-secondary-button no-drag" :title="$t('把收到的邮件、短信或聊天粘贴进来，更新投递进度')"
        @click="emit('pasteNotice')"><ClipboardPaste :size="14" aria-hidden="true" />{{ $t('粘贴通知') }}</button>
    </header>

    <div class="today-body app-scrollbar">
      <div v-if="error" class="today-error" role="alert"><p>{{ error }}</p>
        <button type="button" class="small-secondary-button" @click="load">{{ $t('重试') }}</button></div>
      <p v-else-if="!agenda" class="today-loading">{{ $t('正在读取…') }}</p>

      <template v-if="agenda && step">
        <TodayNextStep :step="step" :setup="setup" @go="go" />
        <TodayResumeToOrganise v-if="data!.unorganised && setup.aiReady" @again="emit('importResume')" @chat="emit('openChat')" />
        <MailFoundNotices :api="desktopApi" :now="trackerNow" :offer="setup.hasApplications" :tail="tail" @open="emit('pasteNotice', $event)" />
        <TodayWrapUp v-if="agenda.wrapUp" :wrap-up="agenda.wrapUp" :busy="busy" :now="trackerNow"
          @open="emit('openApplication', $event)" @close="actions.wrapUp" />
        <TodayInterviews :items="agenda.interviews" :later="agenda.later" :muted="data!.muted" :busy="busy" :now="trackerNow" :by-hand="!setup.aiReady"
          @open="(id, interview) => emit('openApplication', id, interview)"
          @prepare="(id, interview) => emit('prepareInterview', id, interview)"
          @join="join" @copy="copy" @mute="actions.mute" />
        <TodayBooking :items="agenda.booking" :interviews="data!.detail.interviews" :applications="data!.applications" :busy="busy" :now="trackerNow"
          @open="emit('openApplication', $event)" @finish="actions.finishReminder" @open-link="openLink"
          @book="(item, at) => actions.bookInterview(item, at, data!.detail.interviews)" />
        <TodayDeadlines :deadlines="agenda.deadlines" :jobs="agenda.jobs" :now="trackerNow" :muted="data!.muted" :busy="busy"
          @finish="actions.finishReminder" @mute="actions.muteDeadline" @apply="emit('apply', $event)"
          @apply-many="emit('applyMany', $event)" @open="emit('openApplication', $event)" />
        <TodayResults :items="agenda.results" :busy="busy" :now="trackerNow" :save="actions.writeReview"
          @open="(id, interview) => emit('openApplication', id, interview)" @finish="actions.finishInterview" @missed="actions.missInterview" />
        <TodayReminders :items="agenda.reminders" :busy="busy" :now="trackerNow"
          @open="emit('openApplication', $event)" @finish="actions.finishReminder" @snooze="actions.snooze" />
        <div id="today-held" class="today-held" tabindex="-1">
          <HeldSubmissions :api="desktopApi" @open-page="openPage" @count="$event !== data!.held.length && load()" /></div>
        <TodayFollowUps :items="agenda.followUps" :busy="busy" @open="emit('openApplication', $event)"
          @followed="actions.markFollowedUp" @give-up="actions.giveUp" />
        <TodayCompanyNews @open="emit('findJobs')" />
        <TodayUnsavedJobs @open="emit('findJobs')" />
        <TodayJobs :deadlines="agenda.deadlines" :jobs="agenda.jobs" :now="trackerNow" :reasons="data!.reasons"
          @apply="emit('apply', $event)" @apply-many="emit('applyMany', $event)" @all="emit('myJobs')" />
        <div ref="tail" />
      </template>
    </div>

    <TodayDoneBar :done="done" :error="saveError" :next-label="$t('记下一轮')"
      @next="emit('openApplication', $event, done?.round)" @wait="actions.awaitOffer" @undo="actions.undo" @dismiss="actions.dismiss" />
  </section>
</template>

<style src="./today.css"></style>
