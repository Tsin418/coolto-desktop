<script setup lang="ts">
import { FileText, Mail, X } from "@lucide/vue";
import { ref, useTemplateRef } from "vue";

import type { DesktopApi } from "@desktop/types";
import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";
import { ipcErrorText } from "../app/ipc-error-text";
import { mailFileText } from "./mail-file";

const props = defineProps<{ api: DesktopApi }>();
const emit = defineEmits<{ close: []; submit: [mail: string] }>();
const mail = ref("");
const dragging = ref(false);
const reading = ref(false);
const error = ref<string>();
const picker = useTemplateRef<HTMLInputElement>("picker");
const focus = useLoopDialogFocus(leave);

/** Escape and a click beside the dialog never throw away a pasted mail; its buttons do. */
function leave(): void {
  if (!mail.value.trim()) emit("close");
}

async function read(file: File | undefined): Promise<void> {
  if (!file || reading.value) return;
  reading.value = true;
  error.value = undefined;
  try { mail.value = await mailFileText(props.api, file); }
  catch (cause) { error.value = ipcErrorText(cause); }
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
      @submit.prevent="emit('submit', mail.trim())" @keydown="focus.keydown">
      <header class="loop-dialog-header">
        <div><span class="loop-dialog-icon"><Mail :size="17" aria-hidden="true" /></span>
          <div><h2 id="mail-update-title">{{ $t('从邮件更新') }}</h2>
            <p>{{ $t('Agent 会找到对应的投递，列出状态和面试时间的改动，由你确认后才写入。') }}</p></div></div>
        <button class="icon-button" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="emit('close')">
          <X :size="17" aria-hidden="true" /></button>
      </header>
      <div class="loop-form">
        <label><span>{{ $t('邮件内容') }}</span>
          <textarea v-model="mail" class="app-scrollbar mail-update-text" :class="{ dragging }" rows="12" data-loop-initial-focus
            data-testid="mail-update-text" :placeholder="$t('粘贴邮件，最好带上发件人、主题和时间；也可以把 .eml 文件拖到这里')"
            @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop="drop" /></label>
        <button class="loop-inline-action" type="button" :disabled="reading" @click="picker?.click()">
          <FileText :size="14" aria-hidden="true" />{{ $t(reading ? '正在读取…' : '选择 .eml 文件') }}</button>
        <input ref="picker" hidden type="file" tabindex="-1" accept=".eml,message/rfc822" data-testid="mail-update-file" @change="pick" />
        <p class="loop-rule">{{ $t('邮件内容会发送给你设置的 AI 接口。可以先删掉不想发送的部分。') }}</p>
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
      <footer class="dialog-actions loop-dialog-actions">
        <button class="secondary-button" type="button" @click="emit('close')">{{ $t('取消') }}</button>
        <button class="primary-button" type="submit" :disabled="reading || !mail.trim()">{{ $t('交给 Agent 识别') }}</button>
      </footer>
    </form>
  </div>
</template>

<style scoped>
.mail-update-text { padding: 10px 11px; line-height: 1.5; resize: vertical; }
.mail-update-text.dragging { border-color: var(--border-strong); background: var(--surface); }
</style>
