<script setup lang="ts">
import { computed, watch } from "vue";
import { ShieldAlert } from "@lucide/vue";
import type { BrowserFillLeftView, BrowserFillRecordView } from "@desktop/types";
import { focusComposer } from "../app/focus-composer";
import { translate, translateFormat } from "../i18n/locale";
import { announce } from "../lib/announce";
import FillChecklist from "./FillChecklist.vue";
const props = defineProps<{
  records: BrowserFillRecordView[];
  reviewing: boolean;
  /** The answer still runs. Without it nothing more is filled in. */
  writing: boolean;
  reviewed: BrowserFillRecordView[];
  left: BrowserFillLeftView[];
  reveal: (fillId: string) => Promise<boolean>;
  pendingCount: number;
  acceptedCount: number;
  rejectedCount: number;
  lastOutcome?:
    | {
        action: "accepted" | "rejected" | "mixed";
        acceptedCount: number;
        rejectedCount: number;
      }
    | undefined;
  captcha?: { kind: string; detail?: string } | undefined;
}>();

const emit = defineEmits<{
  abort: [];
  dismissOutcome: [];
  dismissCaptcha: [];
}>();

/** A review that ended with the page, not by the user: what was decided until then still counts. */
const cutShort = computed(() => {
  const count = (decision: string) => props.reviewed.filter((record) => record.decision === decision).length;
  const outcome = props.lastOutcome;
  return outcome && !outcome.acceptedCount && !outcome.rejectedCount && count("pending")
    ? { accepted: count("accepted"), rejected: count("rejected"), pending: count("pending") } : undefined;
});

const hasRecords = computed(() => props.records.length > 0);
const showOutcome = computed(
  () => !hasRecords.value && !props.reviewing && props.lastOutcome !== undefined,
);
const captchaLabel = computed(() => {
  if (!props.captcha) return "";
  switch (props.captcha.kind) {
    case "recaptcha":
      return "reCAPTCHA";
    case "hcaptcha":
      return "hCaptcha";
    case "geetest":
      return translate("极验");
    case "slider":
      return translate("滑块验证");
    case "image":
      return translate("图形验证码");
    default:
      return translate("验证码");
  }
});

// The card changes while the user is in the browser or the message field.
watch(() => props.reviewing, (now) => { if (now) announce(translate("请在浏览器页面上逐项审核")); });
watch(showOutcome, (now) => {
  if (now && props.left.length) announce(translateFormat("留给你的 {count} 项", { count: props.left.length }));
});

/** The button goes away with what it dismisses. */
function dismiss(event: "dismissOutcome" | "dismissCaptcha"): void {
  if (event === "dismissOutcome") emit("dismissOutcome"); else emit("dismissCaptcha");
  void focusComposer();
}
</script>

<template>
  <div v-if="hasRecords || showOutcome || captcha" class="fill-progress-card">
    <header v-if="hasRecords" class="fp-header">
      <span class="fp-title">
        <ShieldAlert :size="16" :stroke-width="1.8" />
        {{ reviewing ? $t('请在浏览器页面上逐项审核') : writing ? $t('AI 正在按你的允许填写页面') : $t('已经停下，下面几项还没核对') }}
      </span>
      <button
        v-if="!reviewing"
        type="button"
        class="fp-abort"
        :class="{ stops: writing }"
        @click="emit('abort')"
      >
        {{ writing ? $t('中止并进入审核') : $t('去核对') }}
      </button>
    </header>

    <FillChecklist
      v-if="hasRecords" :records="records" :left="reviewing ? left : []" :reviewing="reviewing" :reveal="reveal"
    />

    <p v-if="hasRecords" class="fp-summary">
      {{ $tf('共 {total} 项 · 待处理 {pending} · 已接受 {accepted} · 已拒绝 {rejected}', {
        total: records.length, pending: pendingCount, accepted: acceptedCount, rejected: rejectedCount,
      }) }}
    </p>

    <div v-if="showOutcome && lastOutcome" class="fp-outcome" :class="{ 'cut-short': cutShort }">
      <span v-if="cutShort">
        {{ $tf('页面换了或关掉了，审核提前结束：接受 {accepted} 项，拒绝 {rejected} 项，{pending} 项没确认。请在网页上核对。', cutShort) }}
      </span>
      <span v-else>
        {{ $tf('本轮审核完成：接受 {accepted} 项，拒绝 {rejected} 项。最终提交请你手动完成。', {
          accepted: lastOutcome.acceptedCount, rejected: lastOutcome.rejectedCount,
        }) }}
      </span>
      <button type="button" @click="dismiss('dismissOutcome')">{{ $t('好的') }}</button>
    </div>

    <template v-if="showOutcome">
      <FillChecklist :records="reviewed" :left="left" :reviewing="false" :reveal="reveal" done />
    </template>

    <div v-if="captcha" class="fp-captcha">
      <span>
        {{ $tf('页面上有 {captcha}，助手不会处理它，请你在浏览器里完成。', { captcha: captchaLabel }) }}
      </span>
      <button type="button" @click="dismiss('dismissCaptcha')">{{ $t('好的') }}</button>
    </div>
  </div>
</template>

<style scoped>
.fill-progress-card {
  border-radius: 10px;
  background: var(--surface);
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  color: var(--text);
  font-size: 13px;
}
.fp-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}
.fp-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}
.fp-summary {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
.fp-outcome,
.fp-captcha {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--bg);
}
.fp-outcome { color: var(--success); }
.fp-outcome.cut-short { color: var(--warning); }
.fp-captcha { color: var(--warning); }
.fp-abort,
.fp-outcome button,
.fp-captcha button {
  flex: none;
  border-radius: 6px;
  background: var(--surface-strong);
  color: var(--text);
  padding: 4px 10px;
  cursor: pointer;
  font: inherit;
}
.fp-abort.stops { color: var(--danger); }
.fp-abort:hover,
.fp-outcome button:hover,
.fp-captcha button:hover { background: color-mix(in srgb, var(--text) 12%, var(--surface-strong)); }
</style>
