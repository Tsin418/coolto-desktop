<script setup lang="ts">
import {
  ArrowRight,
  Check,
  LoaderCircle,
  MessageSquareText,
  ShieldCheck,
  TriangleAlert,
  X,
} from "@lucide/vue";
import { computed, nextTick, ref, useId, watch } from "vue";

import type {
  DesktopApprovalDecision,
  DesktopApprovalRequest,
} from "@desktop/types";
import { isImeComposing } from "../lib/ime-keyboard";
import { approvalFieldValue } from "../app/approval-field-value";
import { translate, translateFormat } from "../i18n/locale";
import { translateSentences } from "../i18n/host-sentences";
import { approvalAcceptSelection } from "./approval-selection";
import ApprovalItems from "./ApprovalItems.vue";

const props = defineProps<{
  request: DesktopApprovalRequest;
  busy?: boolean;
  /** The Agent may still add to this card. */
  growing?: boolean;
}>();

const emit = defineEmits<{
  decide: [decision: DesktopApprovalDecision];
}>();

const customOpen = ref(false);
const titleId = useId();
const descriptionId = useId();
const customText = ref("");
const customInput = ref<HTMLTextAreaElement>();
const selectedCandidates = ref<string[]>([]);
const profileValues = ref<Record<string, string>>({});
const selectedProfileFields = ref<string[]>([]);

watch(() => props.request, (request) => {
  selectedCandidates.value = (request.preview.items ?? [])
    .filter((item) => item.id && !item.warning && item.selectedByDefault !== false).map((item) => item.id!);
  selectedProfileFields.value = (request.preview.profileFields ?? [])
    .filter((field) => field.selectedByDefault).map((field) => field.field);
  profileValues.value = Object.fromEntries((request.preview.profileFields ?? [])
    .map((field) => [field.field, field.proposedValue]));
}, { immediate: true });

/** Several jobs on one card; saving none of them is what "reject" is for. */
const severalJobs = computed(() =>
  props.request.actionType === "jd.save" && Boolean(props.request.preview.items?.some((item) => item.id)));
const acceptLabel = computed(() => {
  if (props.busy) return translate("正在执行…");
  return severalJobs.value
    ? translateFormat("保存 {count} 个岗位", { count: selectedCandidates.value.length }) : translate("接受并执行");
});
const status = computed(() => {
  if (props.busy) return translate("正在执行，请稍候…");
  if (props.growing) return translate("还在整理，马上就能确认");
  if (severalJobs.value && !selectedCandidates.value.length) return translate("请至少勾选一个要保存的岗位");
  return translate("Agent 正在等待你的确认");
});

async function openCustom(): Promise<void> {
  customOpen.value = true;
  await nextTick();
  customInput.value?.focus();
}

function submitCustom(): void {
  if (props.busy) return;
  const text = customText.value.trim();
  if (text) {
    emit("decide", { type: "custom", text });
  }
}

function onCustomEnter(event: KeyboardEvent): void {
  if (isImeComposing(event)) return;
  event.preventDefault();
  submitCustom();
}

function accept(): void {
  emit("decide", { type: "accept", selection: approvalAcceptSelection(
    selectedProfileFields.value, profileValues.value, selectedCandidates.value,
  ) });
}
</script>

<template>
  <section
    class="approval-card"
    data-testid="approval-card"
    role="region"
    :aria-labelledby="titleId"
    :aria-describedby="descriptionId"
    :data-approval-action-type="request.actionType"
  >
    <header class="approval-heading">
      <div class="approval-icon" aria-hidden="true">
        <ShieldCheck :size="18" :stroke-width="1.8" />
      </div>
      <div>
        <h3 :id="titleId">{{ translateSentences(request.title) }}</h3>
        <p>{{ status }}</p>
      </div>
    </header>

    <p :id="descriptionId" class="approval-description">{{ $t(request.description) }}</p>

    <dl v-if="request.preview.summary.length" class="approval-summary">
      <template v-for="field in request.preview.summary" :key="field.label">
        <dt>{{ $t(field.label) }}</dt>
        <dd>{{ approvalFieldValue(field) }}</dd>
      </template>
    </dl>

    <section v-if="request.preview.profileFields?.length" class="approval-import-section">
      <h4>{{ $t('个人资料') }}</h4>
      <label v-for="field in request.preview.profileFields" :key="field.field" class="approval-profile-field">
        <input v-model="selectedProfileFields" type="checkbox" :value="field.field">
        <span>
          <small>{{ $t(field.label) }}</small>
          <span class="approval-value-diff">{{ field.currentValue || $t('未填写') }} →</span>
          <input v-model="profileValues[field.field]" :aria-label="$t(field.label)">
          <span v-if="field.confidence === 'low'" class="approval-warning icon-label">
            <TriangleAlert :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ $t('低置信度，请核对') }}
          </span>
        </span>
      </label>
    </section>
    <section v-if="request.preview.preference" class="approval-preference-section">
      <h4>{{ $t('长期偏好变更') }}</h4>
      <dl class="approval-preference-diff">
        <div><dt>{{ $t('规则') }}</dt><dd>{{ approvalFieldValue({ label: '规则', value: request.preview.preference.key }) }}</dd></div>
        <div><dt>{{ $t('当前值') }}</dt><dd><span>{{ approvalFieldValue({ label: '偏好', value: request.preview.preference.currentValue }) }}</span> → {{ approvalFieldValue({ label: '偏好', value: request.preview.preference.proposedValue }) }}</dd></div>
        <div v-if="request.preview.preference.scope !== 'global'"><dt>{{ $t('作用域') }}</dt><dd>{{ approvalFieldValue({ label: '作用域', value: request.preview.preference.scope }) }}</dd></div>
      </dl>
      <p class="approval-preference-explanation">{{ $t(request.preview.preference.explanation) }}</p>
    </section>

    <ApprovalItems v-model="selectedCandidates" :items="request.preview.items ?? []" />

    <ul v-if="request.preview.warnings?.length" class="approval-notes" :aria-label="$t('确认前请注意')">
      <li v-for="warning in request.preview.warnings" :key="warning">
        <TriangleAlert :size="14" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t(warning) }}</span>
      </li>
    </ul>

    <div class="approval-actions">
      <button
        class="approval-button primary icon-label"
        data-testid="approval-accept"
        type="button"
        :disabled="busy || growing || (severalJobs && !selectedCandidates.length)"
        @click="accept"
      >
        <LoaderCircle
          v-if="busy"
          class="spin"
          :size="16"
          :stroke-width="2"
          aria-hidden="true"
        />
        <Check v-else :size="16" :stroke-width="2" aria-hidden="true" />
        <span>{{ acceptLabel }}</span>
        <ArrowRight
          class="action-arrow"
          :size="15"
          :stroke-width="1.8"
          aria-hidden="true"
        />
      </button>
      <button
        class="approval-button icon-label"
        type="button"
        :disabled="busy"
        @click="$emit('decide', { type: 'reject' })"
      >
        <X :size="16" :stroke-width="1.9" aria-hidden="true" />
        <span>{{ $t('拒绝') }}</span>
      </button>
      <button
        class="approval-button icon-label"
        type="button"
        :disabled="busy"
        @click="openCustom"
      >
        <MessageSquareText :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('自定义回答') }}</span>
      </button>
    </div>

    <div v-if="customOpen" class="approval-custom">
      <textarea
        ref="customInput"
        v-model="customText"
        rows="3"
        :placeholder="$t('告诉 Agent 应该如何调整…')"
        @keydown.enter.exact="onCustomEnter"
      />
      <div class="approval-custom-footer">
        <button
          class="small-primary-button"
          type="button"
          :disabled="!customText.trim() || busy"
          @click="submitCustom"
        >
          {{ $t('提交') }}
        </button>
      </div>
    </div>
  </section>
</template>
