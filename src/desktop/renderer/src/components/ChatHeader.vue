<script setup lang="ts">
import {
  ChartNoAxesCombined,
  CloudUpload,
  Download,
  FileText,
  Globe,
  LoaderCircle,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
} from "@lucide/vue";
import { ref } from "vue";

import type { ResumeDraftDetail } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";
import IconButton from "./IconButton.vue";
import ResumeDetailsPopover from "./ResumeDetailsPopover.vue";
import ResumeLineSpacingControl from "./ResumeLineSpacingControl.vue";
import { resumeDraftBlockedReason } from "../resume-workspace/resume-draft-status";
import { joinReasons, shortfallReasons } from "../resume-workspace/resume-quality-mark";

const props = defineProps<{
  title: string;
  sidebarOpen: boolean;
  artifactOpen: boolean;
  /** The panel shows a job or a match report, so the resume tools would act on something unseen. */
  otherPanelOpen?: boolean;
  browserOpen: boolean;
  resumeContextActive?: boolean;
  contextResetDisabled?: boolean;
  resumeDraft: ResumeDraftDetail | undefined;
  /** The agent is still writing: a below-standard draft is not offered for saving yet. */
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

defineEmits<{
  toggleSidebar: [];
  toggleArtifact: [];
  toggleBrowser: [];
  resetContext: [];
  saveResume: [];
  exportResume: [];
  rename: [];
  previewLineSpacing: [value: number];
  commitLineSpacing: [value: number];
  previewTextSize: [value: number];
  commitTextSize: [value: number];
  fitPage: [];
  resetLayout: [];
}>();

const detailsOpen = ref(false);

function deliverable(draft: ResumeDraftDetail): boolean {
  if (draft.pendingChange || !draft.deliveryManifest) return false;
  return !draft.deliveryManifest.shortfalls || !props.generating;
}

function resumeActionLabel(action: "保存到简历库" | "导出到本地文件"): string {
  const shortfalls = props.resumeDraft?.pendingChange
    ? undefined : props.resumeDraft?.deliveryManifest?.shortfalls;
  if (shortfalls) {
    if (props.generating) return translate("正在生成中，完成或停止后再保存或导出");
    return translateFormat("{action}：未达标（{reasons}），需要你先确认。", {
      action: translate(action), reasons: joinReasons(shortfallReasons(shortfalls)),
    });
  }
  const blocked = props.resumeDraft && resumeDraftBlockedReason(props.resumeDraft);
  if (!blocked) return translate(action);
  return translateFormat("{action}：{reason}，暂时不能保存或导出。{nextStep}", {
    action: translate(action),
    reason: translate(blocked.reason),
    nextStep: translate(blocked.nextStep),
  });
}
</script>

<template>
  <header
    class="chat-header window-drag"
    data-testid="resume-active-draft-status"
    :data-artifact-id="resumeDraft?.artifactId ?? ''"
    :data-revision="resumeDraft?.revision ?? ''"
    :data-workspace-status="resumeDraft?.workspaceStatus ?? ''"
    :data-page-count="resumeDraft?.compileResult.pageCount ?? ''"
    :data-page-usage-ratio="resumeDraft?.compileResult.usageRatio ?? ''"
    :data-generation-ready="resumeDraft ? String(resumeDraft.generationReadiness.ready) : ''"
    :data-blocker-codes="resumeDraft?.generationReadiness.blockers.map((item) => item.code).join(',') ?? ''"
  >
    <div class="chat-header-left no-drag">
      <IconButton
        :icon="sidebarOpen ? PanelLeftClose : PanelLeftOpen"
        :label="sidebarOpen ? $t('收起侧栏') : $t('展开侧栏')"
        @click="$emit('toggleSidebar')"
      />
      <button class="chat-title" type="button" :title="$t('重命名对话')" @click="$emit('rename')">
        {{ title }}
      </button>
    </div>

    <div class="chat-header-actions no-drag">
      <IconButton
        v-if="resumeContextActive"
        :icon="MessageSquarePlus"
        :label="$t('清空聊天上下文')"
        :disabled="contextResetDisabled"
        @click="$emit('resetContext')"
      />
      <IconButton
        :icon="Globe"
        :label="$t('浏览器')"
        :active="browserOpen"
        @click="$emit('toggleBrowser')"
      />
      <div v-if="artifactOpen && !otherPanelOpen && resumeDraft" class="resume-header-tools">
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
        <IconButton
          :icon="CloudUpload"
          :label="resumeActionLabel('保存到简历库')"
          :disabled="!deliverable(resumeDraft)"
          @click="$emit('saveResume')"
        />
        <IconButton
          :icon="Download"
          :label="resumeActionLabel('导出到本地文件')"
          :disabled="!deliverable(resumeDraft)"
          @click="$emit('exportResume')"
        />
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
      <button
        class="preview-toggle icon-label"
        :class="{ active: artifactOpen }"
        :aria-pressed="artifactOpen"
        type="button"
        @click="$emit('toggleArtifact')"
      >
        <FileText :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('预览') }}</span>
      </button>
    </div>
    <div class="window-controls-slot no-drag" aria-hidden="true" />
  </header>
</template>
