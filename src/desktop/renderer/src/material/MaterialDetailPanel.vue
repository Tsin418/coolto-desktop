<script setup lang="ts">
import { ArrowLeft, FileText, Trash2 } from "@lucide/vue";

import type { MaterialApi, MaterialView } from "@desktop/types/material";
import { computed } from "vue";
import { translate } from "../i18n/locale";
import { materialTypeLabel } from "./material-labels";
import OriginalFileCopy from "../components/OriginalFileCopy.vue";
import MaterialOcrReview from "./MaterialOcrReview.vue";
import MaterialRelationComposer from "./MaterialRelationComposer.vue";
import type { MaterialExperiences } from "./use-material-experiences";

const props = defineProps<{
  material: MaterialView;
  experiences: MaterialExperiences;
  api?: MaterialApi;
  busy?: boolean;
  /** The user just asked for the text of this image or scan to be recognized. */
  recognizing?: boolean;
  /** Why it cannot be opened: only deleting it is left. */
  unreadable?: string | undefined;
}>();
const emit = defineEmits<{
  back: [];
  ocr: [];
  cancelOcr: [];
  confirmOcr: [text?: string];
  delete: [];
  changed: [];
  error: [message: string];
}>();

const waiting = computed(() => props.recognizing
  || props.material.status === "queued" || props.material.status === "processing");
const canRecognize = computed(() => ["failed", "expired", "needs_confirmation"].includes(props.material.status));
const emptyText = computed(() => translate(waiting.value
  ? "正在识别文字，完成后会显示在这里。"
  : canRecognize.value ? "还没有识别出文字。" : "这份材料没有可显示的文字。"));

function statusLabel(status: MaterialView["status"]): string {
  return translate({
    unclassified: "未归类", queued: "等待 OCR", processing: "处理中", needs_confirmation: "待确认",
    ready: "已整理", failed: "处理失败", expired: "OCR 已过期",
  }[status]);
}

const SOURCE_LABELS: Record<string, string> = {
  user_upload: "你上传的文件", user_text: "你输入的文字", delivery_resume: "投递用简历",
};
function sourceLabel(kind: string | undefined): string {
  return translate(SOURCE_LABELS[kind ?? ""] ?? "本地材料");
}
</script>

<template>
  <aside class="material-detail-panel app-scrollbar" :aria-label="$t('材料详情')">
    <button class="material-detail-back" type="button" @click="emit('back')">
      <ArrowLeft :size="15" aria-hidden="true" />{{ $t('返回列表') }}
    </button>
    <header class="material-detail-header">
      <div class="material-detail-title">
        <FileText :size="17" aria-hidden="true" />
        <div><h2>{{ material.title }}</h2><small>{{ material.originalFilename || $t('本地材料') }}</small></div>
      </div>
      <button class="icon-button" type="button" :aria-label="$t('删除材料')" :title="$t('删除材料')" @click="emit('delete')">
        <Trash2 :size="16" aria-hidden="true" />
      </button>
    </header>
    <dl class="material-meta-grid">
      <dt>{{ $t('状态') }}</dt><dd>{{ statusLabel(recognizing ? 'processing' : material.status) }}</dd>
      <dt>{{ $t('类型') }}</dt><dd>{{ materialTypeLabel(material.mediaKind) }}</dd>
      <dt>{{ $t('来源') }}</dt><dd>{{ material.sourceLabel || sourceLabel(material.sourceKind) }}</dd>
      <dt>{{ $t('关联经历') }}</dt>
      <dd v-if="material.relatedExperienceIds.length">
        <ul class="material-related-experiences">
          <li v-for="experienceId in material.relatedExperienceIds" :key="experienceId">
            {{ experiences.title(experienceId) }}
            <small v-if="experiences.dates(experienceId)">{{ experiences.dates(experienceId) }}</small>
          </li>
        </ul>
      </dd>
      <dd v-else class="material-muted">{{ $t('尚未关联') }}</dd>
    </dl>
    <p v-if="unreadable" class="material-detail-error" role="alert">{{ unreadable }}</p>
    <template v-else>
      <OriginalFileCopy :key="material.materialId" kind="material" :id="material.materialId" />
      <section v-if="!material.needsUserConfirmation" class="material-preview-section">
        <h3>{{ $t('文字内容') }}</h3>
        <!-- Keyboard users scroll it too, and the text can be selected and copied. -->
        <p v-if="material.text" class="material-text" tabindex="0">{{ material.text }}</p>
        <p v-else class="material-muted">{{ emptyText }}</p>
      </section>
      <MaterialOcrReview
        v-if="material.ocrConfidence !== null || material.status === 'needs_confirmation'"
        :key="material.materialId"
        :material="material"
        :busy="busy"
        @confirm="emit('confirmOcr', $event)"
      />
      <button v-if="canRecognize" class="secondary-button" type="button" :disabled="busy || recognizing" @click="emit('ocr')">
        {{ recognizing ? $t('正在处理…') : $t('重新识别文字') }}
      </button>
      <!-- Below the retry button, so a double click on that one does not land here. -->
      <button v-if="waiting" class="secondary-button" type="button" @click="emit('cancelOcr')">
        {{ $t('取消识别') }}
      </button>
      <MaterialRelationComposer
        v-if="api && (material.status === 'ready' || material.status === 'unclassified')"
        :key="material.materialId"
        :api="api"
        :material="material"
        :experiences="experiences"
        :busy="busy"
        @changed="emit('changed')"
        @error="emit('error', $event)"
      />
      <p v-if="material.lastError" class="material-detail-error" role="alert">{{ $t(material.lastError) }}</p>
    </template>
  </aside>
</template>
