<script setup lang="ts">
import { Image, LoaderCircle, ScanText, X } from "@lucide/vue";

defineProps<{ name: string | undefined; reading: boolean; read: boolean; error: string | undefined }>();
defineEmits<{ recognize: []; clear: [] }>();
</script>

<template>
  <div v-if="name" class="notice-picture">
    <Image :size="15" aria-hidden="true" />
    <span class="notice-picture-name">{{ name }}</span>
    <button type="button" class="small-secondary-button" :disabled="reading" data-testid="notice-picture-read"
      @click="$emit('recognize')">
      <component :is="reading ? LoaderCircle : ScanText" :size="14" :class="{ spin: reading }" aria-hidden="true" />
      {{ reading ? $t('正在识别图片里的文字…') : error ? $t('重新识别') : $t('识别图片里的文字') }}</button>
    <button type="button" class="icon-button" :aria-label="reading ? $t('取消识别') : $t('移除图片')" :title="reading ? $t('取消识别') : $t('移除图片')" @click="$emit('clear')">
      <X :size="14" aria-hidden="true" /></button>
    <p class="loop-field-note">{{ $t('在这台电脑上识别，不用连模型，图片不会发送出去。') }}</p>
  </div>
  <p v-else-if="read" class="loop-field-note" role="status">{{ $t('已识别图片里的文字。可能有错字，请先对照图片改一改。') }}</p>
  <p v-if="error" class="form-error" role="alert">{{ error }}</p>
</template>

<style scoped>
.notice-picture {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px;
  border-radius: 10px; background: var(--surface);
}
.notice-picture-name { flex: 1; min-width: 80px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: .8125rem; }
.notice-picture button { display: inline-flex; align-items: center; gap: 6px; }
.notice-picture p { flex-basis: 100%; margin: 0; }
</style>
