<script setup lang="ts">
import { Check, Copy, Mail } from "@lucide/vue";
import { computed, onBeforeUnmount, ref } from "vue";
import { mailDraftLink } from "../../../shared/mail-draft-link";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { desktopApi } from "../lib/desktop-api";

const props = defineProps<{ subject: string; body: string }>();
const link = computed(() => mailDraftLink(props.subject, props.body));
const copied = ref(false);
const error = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(timer));

async function copy(): Promise<void> {
  error.value = "";
  try { await navigator.clipboard.writeText(`${props.subject}\n\n${props.body}`); }
  catch { error.value = "没能复制，请选中文字后手动复制。"; return; }
  copied.value = true;
  clearTimeout(timer);
  timer = setTimeout(() => { copied.value = false; }, 1600);
}
async function openMail(): Promise<void> {
  error.value = "";
  try { await desktopApi.shell.openExternal(link.value.url); }
  catch (cause) { error.value = desktopErrorMessage(cause); }
}
</script>

<template>
  <div class="follow-up-draft">
    <p>{{ body }}</p>
    <div class="follow-up-actions">
      <button class="secondary-button icon-label" type="button" @click="copy">
        <Check v-if="copied" :size="15" aria-hidden="true" /><Copy v-else :size="15" aria-hidden="true" />
        <span aria-live="polite">{{ $t(copied ? '已复制' : '复制主题和正文') }}</span>
      </button>
      <button class="secondary-button icon-label" type="button" @click="openMail">
        <Mail :size="15" aria-hidden="true" /><span>{{ $t('用邮件软件打开') }}</span>
      </button>
    </div>
    <small>{{ $t(link.withBody ? '收件人由你填写，邮件也由你发送。' : '正文较长，请复制后粘贴到邮件里。收件人由你填写，邮件也由你发送。') }}</small>
    <p v-if="error" class="form-error" role="alert">{{ $t(error) }}</p>
  </div>
</template>

<style scoped>
.follow-up-draft { display: grid; gap: 8px; }
.follow-up-draft p { margin: 0; line-height: 1.55; white-space: pre-wrap; user-select: text; }
.follow-up-draft small { color: var(--muted); }
.follow-up-actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
