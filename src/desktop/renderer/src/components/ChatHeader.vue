<script setup lang="ts">
import {
  FileText,
  Globe,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
} from "@lucide/vue";

import type { ResumeDraftDetail } from "@desktop/types";
import IconButton from "./IconButton.vue";
import ResumeToolbar from "./ResumeToolbar.vue";

defineProps<{
  title: string;
  sidebarOpen: boolean;
  artifactOpen: boolean;
  /** The panel shows a job or a match report, so the resume tools would act on something unseen. */
  otherPanelOpen?: boolean;
  browserOpen: boolean;
  resumeContextActive?: boolean;
  contextResetDisabled?: boolean;
  resumeDraft: ResumeDraftDetail | undefined;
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
  polishResume: [];
  apply: [jdId: string];
  rename: [];
  previewLineSpacing: [value: number];
  commitLineSpacing: [value: number];
  previewTextSize: [value: number];
  commitTextSize: [value: number];
  fitPage: [];
  resetLayout: [];
}>();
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
      <ResumeToolbar
        v-if="artifactOpen && !otherPanelOpen && resumeDraft"
        :resume-draft="resumeDraft"
        :generating="Boolean(generating)"
        :exporting="Boolean(exporting)"
        :export-message="exportMessage ?? ''"
        :saving-to-library="Boolean(savingToLibrary)"
        :save-message="saveMessage ?? ''"
        :line-spacing-percent="lineSpacingPercent"
        :line-spacing-maximum="lineSpacingMaximum"
        :line-spacing-saving="Boolean(lineSpacingSaving)"
        :text-size-percent="textSizePercent"
        :text-size-maximum="textSizeMaximum"
        :text-size-limit="textSizeLimit"
        :layout-adjusted="Boolean(layoutAdjusted)"
        @save-resume="$emit('saveResume')"
        @export-resume="$emit('exportResume')"
        @polish-resume="$emit('polishResume')"
        @apply="$emit('apply', $event)"
        @preview-line-spacing="$emit('previewLineSpacing', $event)"
        @commit-line-spacing="$emit('commitLineSpacing', $event)"
        @preview-text-size="$emit('previewTextSize', $event)"
        @commit-text-size="$emit('commitTextSize', $event)"
        @fit-page="$emit('fitPage')"
        @reset-layout="$emit('resetLayout')"
      />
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
