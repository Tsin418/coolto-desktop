<script setup lang="ts">
import { CircleCheck, ClipboardPaste, FileText, MailPlus, X } from "@lucide/vue";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue";

import type { DesktopApi, NoticeSaveResult, NoticeSlotOption } from "@desktop/types";
import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import type { ReplyRequest } from "../reply/open-reply";
import ReplyDialog from "../reply/ReplyDialog.vue";
import { mailFileText } from "./mail-file";
import MailboxConnectDialog from "./MailboxConnectDialog.vue";
import NoticePicture from "./NoticePicture.vue";
import NoticeReplyButton from "./NoticeReplyButton.vue";
import NoticeResult from "./NoticeResult.vue";
import { movedReply, slotReply } from "./slot-reply";
import { useNoticeCheck } from "./use-notice-check";
import { useNoticePicture } from "./use-notice-picture";
import { useNoticeUndo } from "./use-notice-undo";

const props = defineProps<{
  api: DesktopApi;
  /** A mail found in a connected mailbox; it is dealt with once it is saved. */
  found?: { id: string; text: string } | undefined;
}>();
const emit = defineEmits<{ close: []; submit: [notice: string] }>();
const notice = ref("");
const dragging = ref(false);
const reading = ref(false);
const fileError = ref<string>();
const done = ref<NoticeSaveResult>();
const connecting = ref(false);
/** The reply to an offered time, above the dialog; closing it comes back with nothing lost. */
const replying = ref<ReplyRequest>();
/** What the last save was of, for the line that says what comes next. */
const saved = ref<"picked" | "booking" | "moved">();
const owed = ref<ReplyRequest>();
const picker = useTemplateRef<HTMLInputElement>("picker");
const problem = useTemplateRef<HTMLElement>("problem");
const focus = useLoopDialogFocus(leave);
const check = useNoticeCheck(props.api, notice);
const { view, error, ready, saving } = check;
/** Something can be saved from here: what was read, or a time the user types. */
const recognized = computed(() => view.value?.recognized === true || Boolean(view.value?.manual));
const pictures = useNoticePicture(props.api, notice);
const undo = useNoticeUndo();
const release = undo.hold();
/** What the taking back of the last save said, until the notice is saved again or changed. */
const undone = ref<string>();
watch(notice, () => { undone.value = undefined; });
// A closed dialog waits for nothing; the recognition must not hold up the next one.
onBeforeUnmount(() => { pictures.clear(); release(); });
onMounted(() => { if (props.found) notice.value = props.found.text; });

// These appear together with their text, which a screen reader often does not read by itself.
watch(recognized, (now) => { if (now && !view.value?.manual) announce(translate("认出了下面的内容，请对照原文核对。")); });
// With interviews to choose from, the reason would stand below what is on the screen.
watch(error, async (now) => {
  if (!now) return;
  await nextTick();
  problem.value?.scrollIntoView?.({ block: "center" });
});
watch(done, (now) => {
  if (now) announce(translateFormat("已更新“{company} · {role}”", { company: now.companyName, role: now.roleName }));
});
watch(pictures.reading, (now) => { if (now) announce(translate("正在识别图片里的文字…")); });
watch(pictures.read, (now) => { if (now) announce(translate("已识别图片里的文字。可能有错字，请先对照图片改一改。")); });

/** Escape and a click beside the dialog never throw away a pasted notice; its buttons do. */
function leave(): void {
  if (done.value || !notice.value.trim() || notice.value === props.found?.text) emit("close");
}

async function save(): Promise<void> {
  undone.value = undefined;
  const offered = view.value?.choose;
  const facts = view.value?.recognized ? view.value.update?.facts ?? [] : [];
  const kind = !offered ? undefined : facts.some((field) => field.label === "链接") ? "booking"
    : offered.kind === "move" ? "moved" : "picked";
  const test = view.value?.manual?.kinds.includes("test") === true;
  const answer = kind === "moved"
    ? movedReply(offered!, { applicationId: check.choice.value, notice: notice.value, test }, check.manualAt.value) : undefined;
  done.value = await check.save();
  saved.value = done.value ? kind : undefined;
  owed.value = answer;
  if (!done.value) return;
  // What stays on the list by mistake can be taken off there.
  undo.offer(props.api, done.value, props.found?.id);
  if (props.found) await props.api.mailboxes.dismiss(props.found.id).catch(() => undefined);
  await focusInitial();
}
async function takeBack(): Promise<void> {
  const end = await undo.takeBack();
  if (end === "failed") return;
  // Why it was not taken back is said on the page behind, next to the way to the application.
  if (end !== "undone") return emit("close");
  done.value = undefined;
  undone.value = undo.bar.value?.text;
  check.recheck();
  await focusInitial();
}
async function another(): Promise<void> {
  notice.value = "";
  pictures.clear();
  done.value = undefined;
  await focusInitial();
}
/** A reply about a time the employer offered, before or instead of saving it. */
function reply(option: NoticeSlotOption | undefined, keep = false): void {
  const test = view.value?.manual?.kinds.includes("test") === true;
  replying.value = slotReply(view.value!.choose!, { applicationId: check.choice.value, notice: notice.value, test }, option, keep);
}
async function replied(): Promise<void> {
  replying.value = undefined;
  await focusInitial();
}
/** The button that opened the other dialog went away with this one. */
async function connected(): Promise<void> {
  connecting.value = false;
  await focusInitial();
}
async function focusInitial(): Promise<void> {
  await nextTick();
  focus.dialog.value?.querySelector<HTMLElement>("[data-loop-initial-focus]")?.focus();
}

/** The buttons beside a picture go away with it, so the focus goes to the text they were about. */
async function recognizePicture(): Promise<void> {
  await pictures.recognize();
  // Not when it was taken out meanwhile: the focus may be elsewhere by then.
  if (pictures.read.value) await focusInitial();
}
async function removePicture(): Promise<void> {
  pictures.clear();
  await focusInitial();
}

async function read(file: File | undefined): Promise<void> {
  if (!file || reading.value) return;
  reading.value = true;
  fileError.value = undefined;
  try { notice.value = await mailFileText(props.api, file); }
  catch (cause) { fileError.value = ipcErrorText(cause); }
  finally { reading.value = false; }
}
function drop(event: DragEvent): void {
  dragging.value = false;
  const file = event.dataTransfer?.files[0];
  // Selected text dragged out of a mail program lands in the field by itself.
  if (!file) return;
  event.preventDefault();
  if (!pictures.take(event.dataTransfer!.files)) void read(file);
}
/** A pasted screenshot; text on the clipboard is pasted as usual. */
function paste(event: ClipboardEvent): void {
  // Copied from a document, text comes with a rendering of it; the text is what was meant.
  if (event.clipboardData?.getData("text/plain").trim()) return;
  if (pictures.take(event.clipboardData?.files)) event.preventDefault();
}
function pick(event: Event): void {
  const input = event.target as HTMLInputElement;
  if (!pictures.take(input.files ?? undefined)) void read(input.files?.[0]);
  input.value = "";
}
</script>

<template>
  <ReplyDialog v-if="replying" embedded :api="api" :request="replying" @close="replied" @check="replied" />
  <MailboxConnectDialog v-else-if="connecting" :api="api" @close="connected" />
  <div v-else class="dialog-backdrop loop-dialog-backdrop" @mousedown.self="leave">
    <form ref="dialog" class="dialog-card loop-dialog app-scrollbar" role="dialog" aria-modal="true" aria-labelledby="mail-update-title"
      @submit.prevent="done ? emit('close') : recognized ? save() : emit('submit', notice.trim())" @keydown="focus.keydown"
      @paste="paste">
      <header class="loop-dialog-header">
        <div><span class="loop-dialog-icon"><ClipboardPaste :size="17" aria-hidden="true" /></span>
          <div><h2 id="mail-update-title">{{ $t(found ? '核对通知' : '粘贴通知') }}</h2>
            <p>{{ $t(found ? '这封邮件来自你连接的邮箱。请对照原文核对，保存后才会写入。' : '面试邀请、笔试、录用通知和拒信都可以，邮件、短信、微信消息不限。') }}</p></div></div>
        <button class="icon-button" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="emit('close')">
          <X :size="17" aria-hidden="true" /></button>
      </header>
      <template v-if="done">
        <p class="notice-done" role="status"><CircleCheck :size="18" aria-hidden="true" />
          <span>{{ $tf('已更新“{company} · {role}”', { company: done.companyName, role: done.roleName }) }}</span></p>
        <p v-if="saved" class="notice-next">{{ $t(saved === 'booking' ? '已记到「今天」。约好后在那里填时间，就存成面试。'
          : saved === 'moved' ? '面试时间已经改好。别忘了回复对方。' : '已存成面试。对方确认前，时间可能会变。') }}</p>
        <p v-if="undo.error.value" class="form-error" role="alert">{{ undo.error.value }}</p>
        <footer class="dialog-actions loop-dialog-actions">
          <button v-if="done.undoId" class="secondary-button" type="button" data-testid="notice-undo" @click="takeBack">{{ $t('撤销') }}</button>
          <NoticeReplyButton :api="api" :application-id="done.applicationId" :notice="notice" :owed="owed" @opened="emit('close')" />
          <button v-if="!found" class="secondary-button" type="button" @click="another">{{ $t('再贴一条') }}</button>
          <button class="primary-button" type="submit" data-loop-initial-focus>{{ $t('完成') }}</button>
        </footer>
      </template>
      <template v-else>
      <div class="loop-form">
        <p v-if="undone" class="notice-done" role="status"><CircleCheck :size="18" aria-hidden="true" /><span>{{ undone }}</span></p>
        <label><span>{{ $t('通知内容') }}</span>
          <textarea v-model="notice" class="app-scrollbar mail-update-text" :class="{ dragging }" :rows="recognized && !found ? 4 : 9"
            data-loop-initial-focus data-testid="mail-update-text" :disabled="saving"
            :placeholder="$t('例如：【星河科技】您好，邀请您 12 月 28 日 14:00 参加数据分析师岗位的视频面试，会议链接 https://…')"
            @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop="drop" /></label>
        <NoticePicture :name="pictures.picture.value?.name" :reading="pictures.reading.value" :read="pictures.read.value"
          :error="pictures.error.value" @recognize="recognizePicture" @clear="removePicture" />
        <NoticeResult v-if="view" :view="view" :choice="check.choice.value" :company-name="check.companyName.value"
          :role-name="check.roleName.value" :round="check.round.value" :disabled="saving" v-model:offer="check.offer.value"
          :manual-as="check.manualAs.value" :manual-at="check.manualAt.value"
          @choose="check.choose" @rename="check.rename" @pick="check.pickRound" @cancel="check.pickCancel" @time="check.setTime" @reply="reply" />
        <button v-else class="loop-inline-action" type="button" :disabled="reading" @click="picker?.click()">
          <FileText :size="14" aria-hidden="true" />{{ $t(reading ? '正在读取…' : '选择邮件文件或截图，也可以直接粘贴、拖进来') }}</button>
        <button v-if="!found && !notice.trim()" class="loop-inline-action mail-update-connect" type="button" data-testid="mail-update-connect"
          @click="connecting = true"><MailPlus :size="14" aria-hidden="true" />{{ $t('通知多从邮件来？连接邮箱，自动发现') }}</button>
        <input ref="picker" hidden type="file" tabindex="-1" accept=".eml,message/rfc822,image/png,image/jpeg"
          data-testid="mail-update-file" @change="pick" />
        <p v-if="notice.trim()" class="loop-field-note">{{ $t('交给助手时，内容会发送给你设置的 AI 接口。可以先删掉不想发送的部分。') }}</p>
      </div>
      <p v-if="fileError || error" ref="problem" class="form-error" role="alert">{{ fileError || error }}</p>
      <footer class="dialog-actions loop-dialog-actions">
        <button class="secondary-button" type="button" @click="emit('close')">{{ $t('取消') }}</button>
        <button v-if="recognized" class="secondary-button" type="button" :disabled="saving" @click="emit('submit', notice.trim())">
          {{ $t('交给助手识别') }}</button>
        <button v-if="recognized" class="primary-button" type="submit" :disabled="!ready" data-testid="notice-save">
          {{ $t(saving ? '正在保存…' : '保存') }}</button>
        <button v-else class="primary-button" type="submit" :disabled="reading || !notice.trim()">{{ $t('交给助手识别') }}</button>
      </footer>
      </template>
    </form>
  </div>
</template>

<style scoped>
.mail-update-text { padding: 10px 11px; line-height: 1.5; resize: vertical; }
.mail-update-connect { margin-top: -14px; }
.notice-done { display: flex; align-items: center; gap: 8px; margin: 22px 0; }
.notice-done svg { flex: none; color: var(--success); }
.notice-next { margin: -10px 0 22px; color: var(--text-soft); font-size: .8125rem; }
.mail-update-text.dragging { border-color: var(--border-strong); background: var(--surface); }
</style>
