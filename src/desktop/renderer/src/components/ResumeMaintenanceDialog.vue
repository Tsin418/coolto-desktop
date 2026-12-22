<script setup lang="ts">
import { ref } from "vue";

import { useEscapeLayer } from "../composables/use-escape-layer";
import type { ResumeSubject } from "../job-assets/use-resume-maintenance";

const props = defineProps<{
  mode: "rename" | "delete";
  subject: ResumeSubject;
  applications: number;
  busy?: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{ close: []; rename: [title: string]; delete: []; archive: [] }>();
const title = ref(props.subject.title);

useEscapeLayer(() => true, () => emit("close"), { dialog: true });

function submit(): void {
  if (props.mode === "rename") emit("rename", title.value);
  else if (props.applications) emit("archive");
  else emit("delete");
}
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="(mode === 'delete' || title === subject.title) && emit('close')">
    <form class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="resume-maintenance-title" @submit.prevent="submit">
      <template v-if="mode === 'rename'">
        <h2 id="resume-maintenance-title">{{ $t('重命名简历') }}</h2>
        <p>{{ $t('只改名称，简历内容不变。') }}</p>
        <input v-model="title" autofocus maxlength="120" :aria-label="$t('简历名称')" />
      </template>
      <template v-else-if="applications">
        <h2 id="resume-maintenance-title">{{ $t('这份简历已用于投递') }}</h2>
        <p>{{ $tf('“{title}”已有 {count} 条投递记录，不能删除。归档后它不再出现在列表和选择项里，投递记录会保留。', { title: subject.title, count: applications }) }}</p>
      </template>
      <template v-else>
        <h2 id="resume-maintenance-title">{{ $t('删除这份简历？') }}</h2>
        <p>{{ $tf('“{title}”和它的历史版本会从这台电脑上删除，不能恢复。已导出的 PDF 不受影响。', { title: subject.title }) }}</p>
      </template>
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button class="secondary-button" type="button" :autofocus="mode === 'delete'" :disabled="busy" @click="emit('close')">{{ $t('取消') }}</button>
        <button v-if="mode === 'rename'" class="primary-button" type="submit" :disabled="busy || !title.trim()">{{ $t('保存') }}</button>
        <button v-else-if="applications" class="primary-button" type="submit" :disabled="busy || subject.archived">{{ subject.archived ? $t('已归档') : $t('归档简历') }}</button>
        <button v-else class="primary-button danger" type="submit" :disabled="busy">{{ busy ? $t('正在删除…') : $t('删除简历') }}</button>
      </div>
    </form>
  </div>
</template>
