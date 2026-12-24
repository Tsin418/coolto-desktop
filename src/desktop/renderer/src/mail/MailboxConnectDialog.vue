<script setup lang="ts">
import { CircleCheck, ExternalLink, Mail, X } from "@lucide/vue";
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";

import type { DesktopApi, MailboxView, MailServiceId } from "@desktop/types";
import { isOutlookAddress, serviceOfAddress } from "../../../../inbox-signals/mailbox/mail-services.js";
import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";
import { ipcErrorText } from "../app/ipc-error-text";
import DialogSelect from "../components/DialogSelect.vue";
import { translate } from "../i18n/locale";
import { CONNECT_PROBLEMS, LOOKS_LIKE_PASSWORD, MAILBOX_GUIDES, MAILBOX_SERVICES, OUTLOOK_NOTE } from "./mailbox-guides";

const props = defineProps<{
  api: DesktopApi;
  /** Asks only for a new code of this one. */
  mailbox?: MailboxView | undefined;
}>();
const emit = defineEmits<{ close: [] }>();
const address = ref(props.mailbox?.address ?? "");
const service = ref<MailServiceId | "">(props.mailbox?.service ?? "");
const host = ref(props.mailbox?.service === "other" ? props.mailbox.host : "");
const code = ref("");
const busy = ref(false);
const done = ref(false);
const error = ref<string>();
const errorId = useId();
const focus = useLoopDialogFocus(leave);
let gone = false;
onBeforeUnmount(() => { gone = true; if (busy.value) void props.api.mailboxes.cancelConnect(); });

const options = computed(() => MAILBOX_SERVICES.map((id) => ({ value: id, label: translate(MAILBOX_GUIDES[id].name) })));
const guide = computed(() => service.value ? MAILBOX_GUIDES[service.value] : undefined);
const outlook = computed(() => isOutlookAddress(address.value));
const ready = computed(() => Boolean(address.value.trim() && service.value && code.value.trim() &&
  (service.value !== "other" || host.value.trim())) && !outlook.value);

// The end of the address tells which service it is, except for a company's own domain. What another
// address told before does not count for that one: its code would go to the wrong service.
watch(address, (value, before) => {
  const told = serviceOfAddress(value);
  if (told || service.value === serviceOfAddress(before)) service.value = told ?? "";
});
watch([address, service, host, code], () => { error.value = undefined; });

/** Escape and a click beside the dialog never throw away a code that is shown only once. */
function leave(): void {
  if (!busy.value && (done.value || !code.value.trim())) emit("close");
}

async function connect(): Promise<void> {
  if (busy.value || !ready.value || !service.value) return;
  busy.value = true;
  error.value = undefined;
  try {
    const result = await props.api.mailboxes.connect({
      service: service.value, address: address.value.trim(), code: code.value,
      ...service.value === "other" ? { host: host.value.trim() } : {},
    });
    if (gone) return;
    if (result.ok) {
      code.value = "";
      done.value = true;
      await nextTick();
      focus.dialog.value?.querySelector<HTMLElement>("[data-loop-initial-focus]")?.focus();
    } else error.value = translate(result.oddCode ? LOOKS_LIKE_PASSWORD : CONNECT_PROBLEMS[result.problem]);
  } catch (cause) { error.value = ipcErrorText(cause); }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="dialog-backdrop loop-dialog-backdrop" @mousedown.self="leave">
    <form ref="dialog" class="dialog-card loop-dialog mailbox-dialog app-scrollbar" role="dialog" aria-modal="true"
      aria-labelledby="mailbox-title" @submit.prevent="done ? emit('close') : connect()" @keydown="focus.keydown">
      <header class="loop-dialog-header">
        <div><span class="loop-dialog-icon"><Mail :size="17" aria-hidden="true" /></span>
          <div><h2 id="mailbox-title">{{ $t(mailbox ? '更换授权码' : '连接邮箱') }}</h2>
            <p>{{ $t('自动发现面试、笔试、结果和 Offer 通知，放进「今天」等你核对。') }}</p></div></div>
        <button class="icon-button" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="emit('close')">
          <X :size="17" aria-hidden="true" /></button>
      </header>

      <template v-if="done">
        <p class="mailbox-done" role="status"><CircleCheck :size="18" aria-hidden="true" />
          <span>{{ $tf('已连接 {address}。正在看最近 14 天的邮件，发现的通知会出现在「今天」。', { address: address.trim() }) }}</span></p>
        <footer class="dialog-actions loop-dialog-actions">
          <button class="primary-button" type="submit" data-loop-initial-focus>{{ $t('完成') }}</button></footer>
      </template>
      <template v-else>
        <div class="loop-form">
          <label><span>{{ $t('邮箱地址') }}</span>
            <input v-model="address" type="email" name="mailbox-address" autocomplete="off" spellcheck="false" placeholder="name@qq.com"
              :readonly="Boolean(mailbox) || busy" :data-loop-initial-focus="mailbox ? undefined : ''" data-testid="mailbox-address"></label>
          <p v-if="outlook" class="mailbox-note" role="status">{{ $t(OUTLOOK_NOTE) }}</p>
          <template v-else>
            <label><span>{{ $t('邮箱服务') }}</span>
              <DialogSelect v-model="service" :options="options" :aria-label="$t('邮箱服务')" :placeholder="$t('选择邮箱服务')"
                :disabled="busy || Boolean(mailbox)" /></label>
            <template v-if="guide">
              <section class="mailbox-steps" :aria-label="$tf('{code}怎么拿', { code: $t(guide.codeName) })">
                <h3>{{ $tf('{code}怎么拿', { code: $t(guide.codeName) }) }}</h3>
                <ol><li v-for="step in guide.steps" :key="step">{{ $t(step) }}</li></ol>
                <p v-if="guide.note">{{ $t(guide.note) }}</p>
                <button v-if="guide.link" class="mailbox-link" type="button" @click="api.shell.openExternal(guide.link.url)">
                  {{ $t(guide.link.label) }}<ExternalLink :size="12" aria-hidden="true" /></button>
              </section>
              <label v-if="service === 'other'"><span>{{ $t('邮箱的 IMAP 服务器') }}</span>
                <input v-model="host" type="text" inputmode="url" name="mailbox-host" autocomplete="off" spellcheck="false"
                  placeholder="imap.example.com" :readonly="busy" data-testid="mailbox-host"></label>
              <label><span class="mailbox-code-name">{{ $t(guide.codeName) }}</span>
                <input v-model="code" type="password" name="mailbox-code" autocomplete="off" spellcheck="false" :readonly="busy"
                  :data-loop-initial-focus="mailbox ? '' : undefined" :aria-describedby="error ? errorId : undefined"
                  :placeholder="$t(service === 'other' ? '粘贴到这里' : '粘贴到这里，不是邮箱的登录密码')" data-testid="mailbox-code"></label>
            </template>
          </template>
          <p class="mailbox-note">{{ $t('Coolto 只读取，不会改动、标记或发送邮件。邮件内容留在这台电脑，不会自动发给 AI 模型；授权码加密保存在本机。') }}</p>
        </div>
        <p v-if="error" :id="errorId" class="form-error" role="alert">{{ error }}</p>
        <footer class="dialog-actions loop-dialog-actions">
          <button class="secondary-button" type="button" @click="emit('close')">{{ $t('取消') }}</button>
          <button class="primary-button" type="submit" :disabled="!ready || busy" data-testid="mailbox-connect">
            {{ $t(busy ? '正在连接…' : '连接') }}</button></footer>
      </template>
    </form>
  </div>
</template>

<style scoped>
.mailbox-dialog { width: min(560px, calc(100vw - 40px)); }
.mailbox-dialog .mailbox-note, .mailbox-steps p { margin: 0; }
.mailbox-steps { display: grid; gap: 7px; padding: 12px 14px; border-radius: 10px; background: var(--surface); }
.mailbox-steps h3 { margin: 0; font-family: var(--font-ui); font-size: 12.5px; font-weight: 600; }
.mailbox-steps ol { display: grid; gap: 5px; margin: 0; padding-left: 18px; color: var(--text-soft); font-size: 12.5px; line-height: 1.55; }
/* The English names stand in sentences too. */
.mailbox-code-name { display: block; }
.mailbox-code-name::first-letter { text-transform: uppercase; }
.mailbox-link { display: inline-flex; align-items: center; gap: 4px; justify-self: start; padding: 0; background: transparent;
  color: var(--text); font-size: 12.5px; text-decoration: underline; text-underline-offset: 2px; }
.dialog-card .mailbox-done { display: flex; align-items: flex-start; gap: 8px; margin: 22px 0; color: var(--text); font-size: 13px; }
.mailbox-done svg { flex: none; color: var(--success); }
</style>
