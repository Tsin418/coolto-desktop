<script setup lang="ts">
import { CircleCheck, ClipboardPaste, FileText, X } from "@lucide/vue";
import { computed, nextTick, ref, useTemplateRef } from "vue";

import type { DesktopApi, NoticeSaveResult } from "@desktop/types";
import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";
import { ipcErrorText } from "../app/ipc-error-text";
import { mailFileText } from "./mail-file";
import NoticeResult from "./NoticeResult.vue";
import { useNoticeCheck } from "./use-notice-check";

const props = defineProps<{ api: DesktopApi }>();
const emit = defineEmits<{ close: []; submit: [notice: string] }>();
const notice = ref("");
const dragging = ref(false);
const reading = ref(false);
const fileError = ref<string>();
const done = ref<NoticeSaveResult>();
const picker = useTemplateRef<HTMLInputElement>("picker");
const focus = useLoopDialogFocus(leave);
const check = useNoticeCheck(props.api, notice);
const { view, error, ready, saving } = check;
const recognized = computed(() => view.value?.recognized === true);

/** Escape and a click beside the dialog never throw away a pasted notice; its buttons do. */
function leave(): void {
  if (done.value || !notice.value.trim()) emit("close");
}

async function save(): Promise<void> {
  done.value = await check.save();
  if (done.value) await focusInitial();
}
async function another(): Promise<void> {
  notice.value = "";
  done.value = undefined;
  await focusInitial();
}
async function focusInitial(): Promise<void> {
  await nextTick();
  focus.dialog.value?.querySelector<HTMLElement>("[data-loop-initial-focus]")?.focus();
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
  void read(file);
}
function pick(event: Event): void {
  const input = event.target as HTMLInputElement;
  void read(input.files?.[0]);
  input.value = "";
}
</script>

<template>
  <div class="dialog-backdrop loop-dialog-backdrop" @mousedown.self="leave">
    <form ref="dialog" class="dialog-card loop-dialog app-scrollbar" role="dialog" aria-modal="true" aria-labelledby="mail-update-title"
      @submit.prevent="done ? emit('close') : recognized ? save() : emit('submit', notice.trim())" @keydown="focus.keydown">
      <header class="loop-dialog-header">
        <div><span class="loop-dialog-icon"><ClipboardPaste :size="17" aria-hidden="true" /></span>
          <div><h2 id="mail-update-title">{{ $t('粘贴通知') }}</h2>
            <p>{{ $t('面试邀请、笔试、录用通知和拒信都可以，邮件、短信、微信消息不限。') }}</p></div></div>
        <button class="icon-button" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="emit('close')">
          <X :size="17" aria-hidden="true" /></button>
      </header>
      <template v-if="done">
        <p class="notice-done" role="status"><CircleCheck :size="18" aria-hidden="true" />
          <span>{{ $tf('已更新“{company} · {role}”', { company: done.companyName, role: done.roleName }) }}</span></p>
        <footer class="dialog-actions loop-dialog-actions">
          <button class="secondary-button" type="button" @click="another">{{ $t('再贴一条') }}</button>
          <button class="primary-button" type="submit" data-loop-initial-focus>{{ $t('完成') }}</button>
        </footer>
      </template>
      <template v-else>
      <div class="loop-form">
        <label><span>{{ $t('通知内容') }}</span>
          <textarea v-model="notice" class="app-scrollbar mail-update-text" :class="{ dragging }" :rows="recognized ? 4 : 9"
            data-loop-initial-focus data-testid="mail-update-text" :disabled="saving"
            :placeholder="$t('例如：【星河科技】您好，邀请您 12 月 28 日 14:00 参加数据分析师岗位的视频面试，会议链接 https://…')"
            @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop="drop" /></label>
        <NoticeResult v-if="view" :view="view" :choice="check.choice.value" :company-name="check.companyName.value"
          :role-name="check.roleName.value" :disabled="saving" @choose="check.choose" @rename="check.rename" />
        <button v-else class="loop-inline-action" type="button" :disabled="reading" @click="picker?.click()">
          <FileText :size="14" aria-hidden="true" />{{ $t(reading ? '正在读取…' : '选择 .eml 邮件文件，也可以拖进来') }}</button>
        <input ref="picker" hidden type="file" tabindex="-1" accept=".eml,message/rfc822" data-testid="mail-update-file" @change="pick" />
        <p v-if="notice.trim()" class="loop-field-note">{{ $t('交给 Agent 时，内容会发送给你设置的 AI 接口。可以先删掉不想发送的部分。') }}</p>
      </div>
      <p v-if="fileError || error" class="form-error" role="alert">{{ fileError || error }}</p>
      <footer class="dialog-actions loop-dialog-actions">
        <button class="secondary-button" type="button" @click="emit('close')">{{ $t('取消') }}</button>
        <button v-if="recognized" class="secondary-button" type="button" :disabled="saving" @click="emit('submit', notice.trim())">
          {{ $t('交给 Agent 识别') }}</button>
        <button v-if="recognized" class="primary-button" type="submit" :disabled="!ready" data-testid="notice-save">
          {{ $t(saving ? '正在保存…' : '保存') }}</button>
        <button v-else class="primary-button" type="submit" :disabled="reading || !notice.trim()">{{ $t('交给 Agent 识别') }}</button>
      </footer>
      </template>
    </form>
  </div>
</template>

<style scoped>
.mail-update-text { padding: 10px 11px; line-height: 1.5; resize: vertical; }
.notice-done { display: flex; align-items: center; gap: 8px; margin: 22px 0; }
.notice-done svg { flex: none; color: var(--success); }
.mail-update-text.dragging { border-color: var(--border-strong); background: var(--surface); }
</style>
