<script setup lang="ts">
import { FilePlus2, FileText, X } from "@lucide/vue";

import type { ResumeChatReference } from "@desktop/types";
import { translate } from "../i18n/locale";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";

const props = defineProps<{
  reference: ResumeChatReference;
  context?: boolean;
  copyRequested?: boolean;
}>();
defineEmits<{ clear: []; createLocalCopy: [] }>();

function contextLabel(): string {
  if (!props.context) return translate("简历引用");
  if (props.reference.source !== "cloud") return translate("正在操作 · 本地工作稿");
  return props.copyRequested
    ? translate("正在操作 · 本地副本待创建")
    : translate("正在操作 · 已保存版本（只读）");
}
</script>

<template>
  <div class="composer-resume-reference">
    <FileText :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span>
      <small>{{ contextLabel() }}</small>
      <strong>{{ resumeHostLabel(reference.label) }}</strong>
    </span>
    <button
      v-if="context && reference.source === 'cloud' && !copyRequested"
      class="resume-context-copy"
      type="button"
      @click="$emit('createLocalCopy')"
    >
      <FilePlus2 :size="13" :stroke-width="1.8" aria-hidden="true" />
      {{ $t('创建本地工作副本') }}
    </button>
    <button
      type="button"
      :aria-label="$t('移除简历上下文')"
      :title="$t('移除简历上下文')"
      @click="$emit('clear')"
    >
      <X :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>
