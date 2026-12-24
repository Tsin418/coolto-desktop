<script setup lang="ts">
import { Clock3, X } from "@lucide/vue";

/** The page the browser handed over while an answer was still being written. */
defineProps<{ title?: string | undefined }>();
defineEmits<{ cancel: [] }>();
</script>

<template>
  <div v-if="title" class="composer-attachment chrome-enter" role="status">
    <Clock3 :size="15" aria-hidden="true" />
    <span class="composer-attachment-copy">{{ $tf('当前回答结束后处理“{title}”', { title }) }}</span>
    <button type="button" :aria-label="$t('不处理这个页面')" :title="$t('不处理这个页面')" @click="$emit('cancel')">
      <X :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>
