<script setup lang="ts">
import { ref, watch } from "vue";

import type { DeliveryResumeFile, DeliveryResumeFilePreview } from "@desktop/types";
import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";

/** The first page of the file, drawn on this computer, so that similar files can be told apart. */
const props = defineProps<{ file: DeliveryResumeFile }>();
const preview = ref<DeliveryResumeFilePreview>();
const loading = ref(false);
const error = ref<string>();

watch(() => props.file.id, async (fileId) => {
  preview.value = undefined;
  error.value = undefined;
  loading.value = props.file.type === "pdf";
  if (!loading.value) return;
  try {
    const shown = await desktopApi.deliveryResumeFiles.preview({ fileId });
    if (props.file.id === fileId) preview.value = shown;
  } catch (cause: unknown) {
    if (props.file.id === fileId) error.value = ipcErrorText(cause);
  } finally {
    if (props.file.id === fileId) loading.value = false;
  }
}, { immediate: true });
</script>

<template>
  <section class="repository-section original-resume-preview" :aria-busy="loading">
    <h3>{{ $t('首页预览') }}</h3>
    <p v-if="file.type !== 'pdf'">{{ $t('Word 文件不能在这里预览。另存一份后可以用 Word 打开查看。') }}</p>
    <p v-else-if="loading" role="status">{{ $t('正在打开预览…') }}</p>
    <p v-else-if="error" role="alert">{{ error }}</p>
    <figure v-else-if="preview">
      <img :src="preview.dataUrl" :alt="$tf('“{title}”的第一页', { title: file.title })" />
      <figcaption>{{ $tf('共 {count} 页，内容保持原样', { count: preview.pageCount }) }}</figcaption>
    </figure>
  </section>
</template>
