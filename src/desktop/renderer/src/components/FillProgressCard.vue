<script setup lang="ts">
import { computed } from "vue";
import { ShieldAlert } from "@lucide/vue";
import type { BrowserFillLeftView, BrowserFillRecordView } from "@desktop/types";
import { translate } from "../i18n/locale";
import FillChecklist from "./FillChecklist.vue";
const props = defineProps<{
  records: BrowserFillRecordView[];
  reviewing: boolean;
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
</script>

<template>
  <div v-if="hasRecords || showOutcome || captcha" class="fill-progress-card">
    <header v-if="hasRecords" class="fp-header">
      <span class="fp-title">
        <ShieldAlert :size="16" :stroke-width="1.8" />
        {{ reviewing ? $t('请在浏览器页面上逐项审核') : $t('AI 正在按你的授权填写页面') }}
      </span>
      <button
        v-if="!reviewing"
        type="button"
        class="fp-abort"
        @click="emit('abort')"
      >
        {{ $t('中止并进入审核') }}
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

    <div v-if="showOutcome && lastOutcome" class="fp-outcome">
      <span>
        {{ $tf('本轮审核完成：接受 {accepted} 项，拒绝 {rejected} 项。最终提交请你手动完成。', {
          accepted: lastOutcome.acceptedCount, rejected: lastOutcome.rejectedCount,
        }) }}
      </span>
      <button type="button" @click="emit('dismissOutcome')">{{ $t('好的') }}</button>
    </div>

    <template v-if="showOutcome">
      <FillChecklist :records="reviewed" :left="left" :reviewing="false" :reveal="reveal" done />
    </template>

    <div v-if="captcha" class="fp-captcha">
      <span>
        {{ $tf('页面上有 {captcha}，Agent 不会处理它，请你在浏览器里完成。', { captcha: captchaLabel }) }}
      </span>
      <button type="button" @click="emit('dismissCaptcha')">{{ $t('好的') }}</button>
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
.fp-abort { color: var(--danger); }
.fp-abort:hover,
.fp-outcome button:hover,
.fp-captcha button:hover { background: color-mix(in srgb, var(--text) 12%, var(--surface-strong)); }
</style>
