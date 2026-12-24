<script setup lang="ts">
import { Download, FolderOpen, Sparkles, Upload } from "@lucide/vue";
import { computed } from "vue";

import DialogSelect from "../components/DialogSelect.vue";
import JobDescriptionMissing from "../components/JobDescriptionMissing.vue";
import { translate } from "../i18n/locale";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import type { ApplyResumeKind, ApplyResumeOption } from "./apply-resume-options";

const props = defineProps<{
  options: readonly ApplyResumeOption[];
  chosen: ApplyResumeOption | undefined;
  busy: boolean;
  /** The name of the copy made last. */
  exported: string;
  /** Set for a job without a description, for which no resume can be written yet. */
  describe?: string | undefined;
}>();
defineEmits<{ pick: [value: string]; upload: []; write: []; export: []; show: [] }>();

const KINDS: Record<ApplyResumeKind, string> = {
  targeted: "针对本岗位", preferred: "首选原始简历", generic: "通用简历", original: "其他原始简历", other: "写给别的岗位",
};
const choices = computed(() => props.options.map((option) => ({
  value: option.value,
  label: [
    resumeHostLabel(option.title), translate(KINDS[option.kind]), option.forJob,
    option.belowStandard ? translate("还可以完善") : undefined,
  ].filter(Boolean).join(" · "),
})));
</script>

<template>
  <section class="apply-section" aria-labelledby="apply-resume-title">
    <h3 id="apply-resume-title">{{ $t('用哪份简历') }}</h3>
    <DialogSelect
      v-if="options.length" :model-value="chosen?.value ?? ''" :options="choices" :aria-label="$t('用哪份简历')"
      :placeholder="$t('选一份简历')" @update:model-value="$emit('pick', $event)"
    />
    <p v-else class="apply-note">{{ $t('还没有简历。上传你现有的简历就能投，也可以让 AI 写一份。') }}</p>
    <div class="apply-row">
      <button v-if="chosen" class="small-secondary-button icon-label" type="button" :disabled="busy" @click="$emit('export')">
        <Download :size="14" aria-hidden="true" />{{ $t(busy ? '正在导出…' : chosen.choice.kind === 'file' ? '导出文件' : '导出 PDF') }}
      </button>
      <button v-if="exported" class="small-secondary-button icon-label" type="button" @click="$emit('show')">
        <FolderOpen :size="14" aria-hidden="true" />{{ $t('在文件夹中显示') }}
      </button>
      <button class="small-secondary-button icon-label" type="button" @click="$emit('upload')">
        <Upload :size="14" aria-hidden="true" />{{ $t('上传简历') }}
      </button>
      <button v-if="chosen?.kind !== 'targeted' && !describe" class="small-secondary-button icon-label" type="button" @click="$emit('write')">
        <Sparkles :size="14" aria-hidden="true" />{{ $t('针对这个岗位写一份') }}
      </button>
    </div>
    <JobDescriptionMissing v-if="describe && chosen?.kind !== 'targeted'" :jd-id="describe" />
  </section>
</template>
