<script setup lang="ts">
import { ChartNoAxesCombined, Download, LoaderCircle, Save, Send, WandSparkles } from "@lucide/vue";
import { computed, ref } from "vue";

import type { ResumeDraftDetail } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";
import IconButton from "./IconButton.vue";
import ResumeDetailsPopover from "./ResumeDetailsPopover.vue";
import ResumeLineSpacingControl from "./ResumeLineSpacingControl.vue";
import { resumeDraftBlockedReason } from "../resume-workspace/resume-draft-status";
import { offersLayoutPolish } from "../resume-workspace/resume-usable-note";

const props = defineProps<{
  resumeDraft: ResumeDraftDetail;
  /** The agent is still writing: a draft that is only usable may still become better. */
  generating?: boolean;
  exporting?: boolean;
  exportMessage?: string;
  savingToLibrary?: boolean;
  saveMessage?: string;
  lineSpacingPercent: number;
  lineSpacingMaximum: number;
  lineSpacingSaving?: boolean;
  textSizePercent: number;
  textSizeMaximum: number;
  textSizeLimit: number;
  layoutAdjusted?: boolean;
}>();
const emit = defineEmits<{
  saveResume: [];
  exportResume: [];
  polishResume: [];
  /** The job this resume was written for. */
  apply: [jdId: string];
  previewLineSpacing: [value: number];
  commitLineSpacing: [value: number];
  previewTextSize: [value: number];
  commitTextSize: [value: number];
  fitPage: [];
  resetLayout: [];
}>();

const detailsOpen = ref(false);
const GENERATING = "正在生成中，完成或停止后再操作";

/** Why the buttons that hand over the resume are off; empty when they are on. */
const blocked = computed(() => {
  const draft = props.resumeDraft;
  const manifest = draft.pendingChange ? undefined : draft.deliveryManifest;
  if (manifest) return manifest.shortfalls && props.generating ? translate(GENERATING) : "";
  const reason = resumeDraftBlockedReason(draft);
  return reason ? translateFormat("{reason}，暂时不能使用。{nextStep}", {
    reason: translate(reason.reason), nextStep: translate(reason.nextStep),
  }) : translate("请稍候…");
});
const polishable = computed(() => offersLayoutPolish(props.resumeDraft));

const actions = computed(() => [
  ...(polishable.value ? [{
    id: "polish", text: translate("继续排版"), icon: WandSparkles, hint: translate("让助手补满版面、修好偏短的最后一行，不满意可以不用"),
    blocked: props.generating ? translate(GENERATING) : "", run: () => emit("polishResume"),
  }] : []),
  { id: "save", text: translate("保存"), icon: Save, hint: translate("保存到简历库"), blocked: blocked.value, run: () => emit("saveResume") },
  { id: "export", text: translate("导出 PDF"), icon: Download, hint: translate("导出到本地文件"), blocked: blocked.value, run: () => emit("exportResume") },
  ...(props.resumeDraft.jdId ? [{
    id: "apply", text: translate("去投递"), icon: Send, hint: translate("先保存这份简历，再去投递这个岗位"), blocked: blocked.value,
    run: () => emit("apply", props.resumeDraft.jdId!),
  }] : []),
]);
</script>

<template>
  <div class="resume-header-tools">
    <IconButton
      :icon="ChartNoAxesCombined"
      :label="$t('高级详情')"
      :active="detailsOpen"
      @click="detailsOpen = !detailsOpen"
    />
    <ResumeLineSpacingControl
      :value="lineSpacingPercent"
      :maximum="lineSpacingMaximum"
      :text-value="textSizePercent"
      :text-maximum="textSizeMaximum"
      :text-limit="textSizeLimit"
      :adjusted="Boolean(layoutAdjusted)"
      :saving="lineSpacingSaving"
      :disabled="Boolean(resumeDraft.pendingChange)"
      @opened="detailsOpen = false"
      @preview="$emit('previewLineSpacing', $event)"
      @commit="$emit('commitLineSpacing', $event)"
      @preview-text="$emit('previewTextSize', $event)"
      @commit-text="$emit('commitTextSize', $event)"
      @fit="$emit('fitPage')"
      @reset="$emit('resetLayout')"
    />
    <button
      v-for="action in actions"
      :key="action.id"
      class="resume-tool-button icon-label"
      type="button"
      :data-testid="`resume-${action.id}`"
      :aria-label="action.blocked ? `${action.text}: ${action.blocked}` : action.text"
      :title="action.blocked || action.hint"
      :disabled="Boolean(action.blocked)"
      @click="action.run"
    >
      <component :is="action.icon" :size="15" :stroke-width="1.8" aria-hidden="true" />
      <span>{{ action.text }}</span>
    </button>
    <span class="resume-export-live" role="status">
      <span v-if="exporting" class="resume-export-status">
        <LoaderCircle class="spin" :size="13" :stroke-width="1.8" aria-hidden="true" />
        {{ $t('正在导出…') }}
      </span>
      <span v-else-if="exportMessage" class="resume-export-status">
        {{ exportMessage }}
      </span>
      <span v-else-if="savingToLibrary" class="resume-export-status">
        <LoaderCircle class="spin" :size="13" :stroke-width="1.8" aria-hidden="true" />
        {{ $t('正在保存到简历库…') }}
      </span>
      <span v-else-if="saveMessage" class="resume-export-status">
        {{ saveMessage }}
      </span>
    </span>
    <ResumeDetailsPopover v-if="detailsOpen" :resume-draft="resumeDraft" />
  </div>
</template>
