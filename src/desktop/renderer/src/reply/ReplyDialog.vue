<script setup lang="ts">
import { CircleCheck, Copy, Mail, MessageSquareReply, Sparkles, X } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";
import { ipcErrorText } from "../app/ipc-error-text";
import { translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import type { ReplyKind } from "../../../../reply/reply-types.js";
import type { ReplyRequest } from "./open-reply";
import { KIND_LABELS } from "./reply-labels";
import { DECIDES, recordReply } from "./reply-record";
import ReplyOptions from "./ReplyOptions.vue";
import ReplyUncheckedNotice from "./ReplyUncheckedNotice.vue";
import { useReply } from "./use-reply";
import "./reply.css";

/** `embedded`: opened from another dialog, which has no chat to hand the text to. */
const props = defineProps<{ api: DesktopApi; request: ReplyRequest; embedded?: boolean }>();
const emit = defineEmits<{ close: []; revise: [text: string]; check: [] }>();
const reply = useReply(props.api, props.request);
const { data, error, kind, lang, length, to, body, subject, outdated, edited, rewrite, load } = reply;
const focus = useLoopDialogFocus(leave);

const RECORD_LABELS: Partial<Record<ReplyKind, string>> = {
  follow_up: "发了，记为已跟进", accept: "发了，记为已接受", decline: "发了，记为已婉拒",
};
const recordedText = computed(() => kind.value && DECIDES[kind.value]
  ? translate(kind.value === "accept" ? "已记到这条投递，Offer 记为已接受" : "已记到这条投递，Offer 记为已婉拒") : translate("已记到这条投递"));

/** A time to come can be moved; without one, times are only offered. */
const kindLabel = (item: keyof typeof KIND_LABELS) =>
  translate(item === "times" && !data.value?.context.upcoming?.scheduledAt ? "约个时间" : KIND_LABELS[item]);

/** After copying or opening a draft: whether it went out is the user's to say. */
const step = ref<"write" | "asked" | "recorded">("write");
const saving = ref(false);
const notice = ref<string>();
const failure = ref<string>();
/** One note for each kind of reply, however often it is copied again or reworded. */
const undos = new Map<ReplyKind, () => Promise<void>>();
watch([kind, lang, length], () => {
  step.value = undos.has(kind.value!) ? "recorded" : "write";
  notice.value = undefined;
  failure.value = undefined;
});

async function act(work: () => Promise<void>, fallback: string): Promise<void> {
  if (saving.value) return;
  saving.value = true;
  failure.value = undefined;
  try { await work(); } catch (cause: unknown) { failure.value = ipcErrorText(cause, fallback); }
  finally { saving.value = false; }
}
function ask(text: string): void {
  notice.value = text;
  const noted = undos.has(kind.value!);
  step.value = noted ? "recorded" : "asked";
  announce(`${text} ${translate(noted ? "已记到这条投递" : "已经发出去了吗？")}`);
}
const copy = () => act(async () => {
  await navigator.clipboard.writeText(body.value);
  ask(translate("已复制。"));
}, "没能复制");
const draft = () => act(async () => {
  const { withBody } = await props.api.apply.openReplyMail({ to: to.value.trim() || null, subject: subject.value, body: body.value });
  if (!withBody) await navigator.clipboard.writeText(body.value);
  ask(translate(withBody ? "已打开邮件草稿。" : "已打开邮件草稿。正文太长放不进去，已经复制好，粘贴进去就行。"));
}, "没能打开邮件程序");
const record = () => act(async () => {
  const sent = kind.value!;
  undos.set(sent, await recordReply(props.api, {
    applicationId: props.request.applicationId, interviewId: props.request.proposed ? null : reply.interview.value?.id ?? null, kind: sent, body: body.value,
  }));
  if (kind.value === sent) step.value = "recorded";
  announce(recordedText.value);
}, "没有保存，请重试");
const takeBack = () => act(async () => {
  const sent = kind.value!;
  await undos.get(sent)!();
  undos.delete(sent);
  step.value = "write";
  notice.value = undefined;
  announce(translate("已撤销"));
}, "没有撤销，请重试");
const revise = () => emit("revise", translateFormat("帮我改一下这段给「{company}」的回复（{kind}）。只改文字，我自己发。\n\n{text}\n\n我想改成：", {
  company: data.value!.application.companyName, kind: kindLabel(kind.value!), text: body.value,
}));

/** Escape and a click beside the dialog never throw away changed text; the buttons do. */
function leave(): void {
  if (!edited.value || step.value === "recorded") emit("close");
}
</script>

<template>
  <div class="dialog-backdrop loop-dialog-backdrop" @mousedown.self="leave">
    <div ref="dialog" class="dialog-card loop-dialog reply-dialog app-scrollbar" role="dialog" aria-modal="true"
      aria-labelledby="reply-title" data-testid="reply-dialog" @keydown="focus.keydown">
      <header class="loop-dialog-header">
        <div><span class="loop-dialog-icon"><MessageSquareReply :size="17" aria-hidden="true" /></span>
          <div><h2 id="reply-title">{{ $t('写回复') }}</h2>
            <p v-if="data">{{ data.application.companyName }} · {{ data.application.roleName }}</p></div></div>
        <button class="icon-button" type="button" data-loop-initial-focus :aria-label="$t('关闭')" :title="$t('关闭')"
          @click="emit('close')"><X :size="17" aria-hidden="true" /></button>
      </header>
      <p v-if="error" class="form-error" role="alert">{{ error }}
        <button type="button" class="small-secondary-button" @click="load">{{ $t('重试') }}</button></p>
      <p v-else-if="!data" class="reply-note">{{ $t('正在读取…') }}</p>
      <div v-else class="loop-form">
        <ReplyUncheckedNotice :api="api" :company="data.application.companyName" :stay="edited" @check="emit('check')" />
        <div class="reply-kinds" role="group" :aria-label="$t('回什么')">
          <button v-for="item in data.context.kinds" :key="item" type="button" :aria-pressed="kind === item"
            :data-testid="`reply-kind-${item}`" @click="kind = item">{{ kindLabel(item) }}</button>
        </div>
        <p v-if="!kind" class="reply-note">{{ $t(data.context.kinds.length ? '选一下想回什么。' : '这条投递已经结束，没有要回的内容。') }}</p>
        <template v-else>
          <div class="reply-switches">
            <div role="group" :aria-label="$t('回复用的语言')">
              <button type="button" :aria-pressed="lang === 'zh'" data-testid="reply-zh" @click="lang = 'zh'">{{ $t('中文') }}</button>
              <button type="button" :aria-pressed="lang === 'en'" data-testid="reply-en" @click="lang = 'en'">English</button>
            </div>
            <div role="group" :aria-label="$t('长短')">
              <button type="button" :aria-pressed="length === 'short'" data-testid="reply-short" @click="length = 'short'">{{ $t('短消息') }}</button>
              <button type="button" :aria-pressed="length === 'mail'" data-testid="reply-mail" @click="length = 'mail'">{{ $t('邮件') }}</button>
            </div>
          </div>
          <ReplyOptions :reply="reply" />
          <template v-if="length === 'mail'">
            <label class="reply-field"><span>{{ $t('收件人') }}</span>
              <input v-model="to" type="email" maxlength="254" :placeholder="$t('可以到邮件里再填')"></label>
            <p v-if="to && to === data.source.to" class="reply-note" data-testid="reply-to-source">
              {{ $t('收件人是通知里的发件地址，发之前核对一下是不是这家公司的人。') }}</p>
            <p v-if="data.source.noReply && !to" class="reply-note">{{ $t('这封通知来自不收回信的地址，看看信里有没有别的联系方式。') }}</p>
            <label class="reply-field"><span>{{ $t('邮件标题') }}</span>
              <input v-model="subject" maxlength="150"></label>
          </template>
          <label class="reply-field"><span>{{ $t('回复内容') }}</span>
            <textarea v-model="body" class="app-scrollbar" data-testid="reply-body" :rows="length === 'mail' ? 11 : 5" /></label>
          <p v-if="outdated" class="reply-note">{{ $t('你改过这段文字，新的选择还没写进去。') }}
            <button type="button" class="loop-inline-action" @click="rewrite">{{ $t('重新写一遍') }}</button></p>
        </template>
      </div>
      <p v-if="failure" class="form-error" role="alert">{{ failure }}</p>
      <div v-if="step !== 'write'" class="reply-sent" data-testid="reply-sent">
        <template v-if="step === 'asked'">
          <span>{{ notice }} {{ $t('已经发出去了吗？') }}</span>
          <button type="button" class="small-primary-button" data-testid="reply-record" :disabled="saving" @click="record">
            {{ $t(RECORD_LABELS[kind!] ?? '发了，记一笔') }}</button>
          <button type="button" class="loop-inline-action" @click="step = 'write'">{{ $t('还没') }}</button>
        </template>
        <template v-else>
          <CircleCheck :size="16" aria-hidden="true" /><span role="status">{{ notice }} {{ recordedText }}</span>
          <button type="button" class="loop-inline-action" data-testid="reply-undo" :disabled="saving" @click="takeBack">{{ $t('撤销') }}</button>
          <button type="button" class="small-secondary-button" @click="emit('close')">{{ $t('完成') }}</button>
        </template>
      </div>
      <footer v-if="data && kind" class="dialog-actions loop-dialog-actions">
        <button v-if="!embedded" class="secondary-button reply-revise" type="button" data-testid="reply-revise"
          :title="$t('放进对话框，你写上想怎么改再发送，这时才用模型')" @click="revise">
          <Sparkles :size="14" aria-hidden="true" />{{ $t('让助手改') }}</button>
        <button v-if="length === 'mail'" class="secondary-button" type="button" data-testid="reply-draft" :disabled="saving"
          @click="draft"><Mail :size="14" aria-hidden="true" />{{ $t('打开邮件草稿') }}</button>
        <button class="primary-button" type="button" data-testid="reply-copy" :disabled="saving || !body.trim()" @click="copy">
          <Copy :size="14" aria-hidden="true" />{{ $t('复制') }}</button>
      </footer>
    </div>
  </div>
</template>
