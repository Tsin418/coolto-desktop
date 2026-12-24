<script setup lang="ts">
import { MailPlus, RefreshCw, TriangleAlert, X } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import { openSettings } from "../settings/open-settings";
import { timeLabel } from "../today/today-text";
import TodaySection from "../today/TodaySection.vue";
import { ipcErrorText } from "../app/ipc-error-text";
import { foundNoticeTitle } from "./found-notice-text";
import MailboxConnectDialog from "./MailboxConnectDialog.vue";
import { LOOK_PROBLEMS } from "./mailbox-guides";
import { useMailboxes } from "./use-mailboxes";

/** What the connected mailboxes hold for the user to check, or the way to connect one. */
const props = defineProps<{
  api: DesktopApi; now: number;
  /** Whether news can be expected: somebody who has not applied anywhere gets none. */
  offer: boolean;
  /** Where the line goes that reports nothing to do; in place without it. */
  tail?: HTMLElement | undefined;
}>();
const emit = defineEmits<{ open: [notice: { id: string; text: string }] }>();
const HINT = "coolto-mailbox-hint";
const LOST = "coolto-mailbox-lost";
const mail = useMailboxes(props.api, true);
const { state, found, error } = mail;
const connecting = ref(false);
const hintClosed = ref(localStorage.getItem(HINT) === "closed");
const lostClosed = ref(localStorage.getItem(LOST) === "closed");
const opening = ref<string>();
/** One the user has to do something about, or that nothing could be read from for a day. */
const unread = computed(() => state.value?.mailboxes.find((item) => item.stopped) ??
  (state.value?.checking ? undefined : state.value?.mailboxes.find((item) =>
    item.problem && !(Date.parse(item.lastCheckedAt ?? "") > props.now - 86_400_000))));
const lastLook = computed(() => state.value?.mailboxes.map((item) => item.lastCheckedAt ?? "").sort().at(-1));

function closeHint(): void {
  hintClosed.value = true;
  localStorage.setItem(HINT, "closed");
}
/** Whoever wants no mailbox any more is not reminded of the old one, nor offered a new one. */
function closeLost(): void {
  lostClosed.value = true;
  localStorage.setItem(LOST, "closed");
  closeHint();
}
// Connected again since: when that one is lost too, it is news.
watch(() => state.value?.mailboxes.length, (count) => {
  if (!count) return;
  lostClosed.value = false;
  localStorage.setItem(LOST, "");
});
async function open(id: string): Promise<void> {
  opening.value = id;
  try { emit("open", { id, text: await props.api.mailboxes.text(id) }); }
  catch (cause) { await mail.load(); error.value = ipcErrorText(cause); }
  finally { opening.value = undefined; }
}
</script>

<template>
  <div v-if="state" class="mail-found">
    <TodaySection v-if="found.length" :title="$t('邮箱里发现的通知')" :count="found.length" anchor="today-mail">
      <template #action>
        <button class="today-text-button" type="button" :disabled="state.checking" @click="mail.check()">
          <RefreshCw :size="13" :class="{ spin: state.checking }" aria-hidden="true" />{{ $t(state.checking ? '正在看新邮件…' : '现在看一下') }}</button>
      </template>
      <li v-for="item in found" :key="item.id" class="today-row" data-testid="mail-found">
        <div class="today-copy">
          <strong>{{ foundNoticeTitle(item, now) }}</strong>
          <p><span v-if="item.unclear">{{ $t('有些内容没读懂，请看原文') }}</span><span v-if="item.companyName && item.roleName">{{ item.roleName }}</span>
            <span v-if="item.sender">{{ item.sender }}</span>
            <span>{{ $tf('{time} 收到', { time: timeLabel(Date.parse(item.receivedAt), now) }) }}</span></p>
        </div>
        <div class="today-actions">
          <button class="small-secondary-button" type="button" :disabled="opening === item.id" data-testid="mail-found-open" @click="open(item.id)">
            {{ $t('核对') }}</button>
          <button class="today-text-button" type="button" data-testid="mail-found-dismiss" @click="mail.dismiss(item.id)">{{ $t('不是通知') }}</button>
        </div>
      </li>
    </TodaySection>

    <p v-if="state.lost && !lostClosed" class="mail-found-line attention" role="status">
      <TriangleAlert :size="14" aria-hidden="true" />
      <span>{{ $t('以前连接的邮箱读不出来了，请重新连接。') }}</span>
      <button class="today-text-button" type="button" @click="openSettings('connections')">{{ $t('去处理') }}</button>
      <button class="today-icon" type="button" :aria-label="$t('不再显示')" :title="$t('不再显示')" @click="closeLost">
        <X :size="14" aria-hidden="true" /></button>
    </p>
    <p v-else-if="unread" class="mail-found-line attention" role="status">
      <TriangleAlert :size="14" aria-hidden="true" />
      <span>{{ $tf('{address} 读不了：{reason}', { address: unread.address, reason: $t(LOOK_PROBLEMS[unread.problem ?? 'rejected']) }) }}</span>
      <button class="today-text-button" type="button" @click="openSettings('connections')">{{ $t('去处理') }}</button>
    </p>
    <Teleport v-else-if="state.mailboxes.length && !found.length" :to="tail ?? 'body'" :disabled="!tail">
      <p class="mail-found-line">
        <span>{{ state.checking || !lastLook ? $t('正在看新邮件…')
          : $tf('邮箱 {time} 看过，没有要核对的通知', { time: timeLabel(Date.parse(lastLook), now) }) }}</span>
        <button class="today-text-button" type="button" :disabled="state.checking" @click="mail.check()">{{ $t('现在看一下') }}</button>
      </p>
    </Teleport>
    <p v-else-if="!state.mailboxes.length && offer && !hintClosed" class="mail-found-line">
      <span>{{ $t('连接邮箱后，面试和笔试通知会自动出现在这里。') }}</span>
      <button class="today-text-button" type="button" data-testid="mailbox-hint" @click="connecting = true">
        <MailPlus :size="13" aria-hidden="true" />{{ $t('连接邮箱') }}</button>
      <button class="today-icon" type="button" :aria-label="$t('不再显示')" :title="$t('不再显示')" @click="closeHint">
        <X :size="14" aria-hidden="true" /></button>
    </p>
    <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    <MailboxConnectDialog v-if="connecting" :api="api" @close="connecting = false" />
  </div>
</template>

<style scoped>
.mail-found-line { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; margin: 12px 0 0; padding: 0 2px;
  color: var(--muted); font-size: 12.5px; }
.mail-found-line > span { min-width: 0; overflow-wrap: anywhere; }
.mail-found-line.attention { color: var(--text); }
.mail-found-line.attention > svg { flex: none; color: var(--warning); }
</style>
