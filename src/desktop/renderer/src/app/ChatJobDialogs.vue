<script setup lang="ts">
import { computed } from "vue";

import JdPickerPopup from "../components/JdPickerPopup.vue";
import JobRepositoryJdDialog from "../components/JobRepositoryJdDialog.vue";
import { translate } from "../i18n/locale";
import MailUpdateDialog from "../mail/MailUpdateDialog.vue";
import type { AppShell } from "./use-app-shell";
import type { ChatJobs } from "./use-chat-jobs";

const props = defineProps<{ shell: AppShell; jobs: ChatJobs }>();
const { picking, noticeOpen, adding } = props.jobs;
const title = computed(() => translate({
  match: "匹配哪个岗位？", generate: "为哪个岗位写简历？", reference: "选择岗位",
}[picking.value ?? "reference"]));

/** The text of a notice closes the page tools of its chat, so it gets a chat of its own. */
function sendNotice(text: string): void {
  noticeOpen.value = false;
  void props.shell.startMailUpdate(text);
}
</script>

<template>
  <JdPickerPopup v-if="picking" :title="title" @select="jobs.picked" @add="jobs.add" @close="picking = undefined" />
  <JobRepositoryJdDialog
    v-if="adding.editing.value"
    :key="adding.editing.value.parts?.length ?? 0"
    :parts="adding.editing.value.parts"
    :proposal="adding.proposal.value"
    :busy="adding.busy.value"
    :error="adding.error.value"
    @close="adding.close"
    @save="adding.save"
    @confirm="adding.confirm"
    @back="adding.back"
    @existing="adding.openExisting"
  />
  <MailUpdateDialog v-if="noticeOpen" :api="shell.desktopApi" @close="noticeOpen = false" @submit="sendNotice" />
</template>
