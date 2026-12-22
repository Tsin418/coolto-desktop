<script setup lang="ts">
defineProps<{ assetTitle?: string | undefined; query: string; noMatch: boolean }>();
defineEmits<{ clearAsset: []; clearQuery: [] }>();
</script>

<template>
  <div v-if="assetTitle" class="tracker-context-filter">
    <span>{{ $tf('仅显示与 {title} 精确关联的投递', { title: assetTitle }) }}</span>
    <button type="button" @click="$emit('clearAsset')">{{ $t('显示全部') }}</button>
  </div>
  <div v-if="noMatch && query.trim()" class="tracker-context-filter" role="status">
    <span>{{ $tf('没有找到“{query}”的投递', { query: query.trim() }) }}</span>
    <button type="button" @click="$emit('clearQuery')">{{ $t('清除搜索') }}</button>
  </div>
</template>
