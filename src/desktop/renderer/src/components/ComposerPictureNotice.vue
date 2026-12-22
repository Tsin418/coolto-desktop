<script setup lang="ts">
import { LoaderCircle, X } from "@lucide/vue";

defineProps<{ reading: boolean; notice?: string | undefined; error?: string | undefined }>();
defineEmits<{ cancel: [] }>();
</script>

<template>
  <div v-if="reading" class="composer-attachment chrome-enter" role="status" data-testid="chat-composer-picture">
    <LoaderCircle :size="15" class="spin" aria-hidden="true" />
    <span class="composer-attachment-copy">{{ $t('正在识别图片里的文字…') }}</span>
    <button type="button" :aria-label="$t('取消识别')" :title="$t('取消识别')" @click="$emit('cancel')">
      <X :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
  <p v-else-if="error" class="composer-attachment-error" role="alert">{{ error }}</p>
  <p v-else-if="notice" class="composer-picture-notice" role="status">{{ notice }}</p>
</template>
