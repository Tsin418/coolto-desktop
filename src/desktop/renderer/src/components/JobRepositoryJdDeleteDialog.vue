<script setup lang="ts">
import type { JobRepositoryJd } from "@desktop/types";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { jobOptionLabel } from "../job-assets/job-repository-labels";

defineProps<{ jd: JobRepositoryJd; busy?: boolean; error?: string | undefined }>();
const emit = defineEmits<{ close: []; confirm: []; archive: [] }>();

useEscapeLayer(() => true, () => emit("close"), { dialog: true });
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="emit('close')">
    <section class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="jd-delete-title">
      <template v-if="jd.applicationSummary.total">
        <h2 id="jd-delete-title">{{ $t('这个岗位有投递记录') }}</h2>
        <p>{{ $tf('“{title}”已有 {count} 条投递记录，不能删除。归档后它不再出现在列表和选择项里，投递记录会保留。', { title: jobOptionLabel(jd), count: jd.applicationSummary.total }) }}</p>
      </template>
      <template v-else>
        <h2 id="jd-delete-title">{{ $t('删除这个岗位？') }}</h2>
        <p>{{ $tf('“{title}”会从这台电脑上删除，不能恢复。', { title: jobOptionLabel(jd) }) }}</p>
        <p v-if="jd.targetedResumeEntryIds.length">{{ $tf('为它准备的 {count} 份简历会保留，但不能再按这个岗位修改。', { count: jd.targetedResumeEntryIds.length }) }}</p>
      </template>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" autofocus :disabled="busy" @click="emit('close')">{{ $t('取消') }}</button>
        <button v-if="jd.applicationSummary.total" class="primary-button" type="button" :disabled="busy || jd.archived" @click="emit('archive')">{{ jd.archived ? $t('已归档') : $t('归档岗位') }}</button>
        <button v-else class="primary-button danger" type="button" :disabled="busy" @click="emit('confirm')">{{ busy ? $t('正在删除…') : $t('删除岗位') }}</button>
      </div>
    </section>
  </div>
</template>
