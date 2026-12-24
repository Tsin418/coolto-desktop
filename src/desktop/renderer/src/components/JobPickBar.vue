<script setup lang="ts">
import { ListChecks } from "@lucide/vue";

defineProps<{ picking: boolean; count: number }>();
defineEmits<{ start: []; stop: []; selectAll: []; apply: [] }>();
</script>

<template>
  <div class="job-pick-bar" data-testid="job-pick-bar">
    <button v-if="!picking" class="small-secondary-button icon-label" type="button" @click="$emit('start')">
      <ListChecks :size="14" aria-hidden="true" />{{ $t('多选投递') }}
    </button>
    <template v-else>
      <button class="primary-button" type="button" :disabled="!count" @click="$emit('apply')">
        {{ count ? $tf('连续投递 {count} 个', { count }) : $t('连续投递') }}
      </button>
      <button class="small-secondary-button" type="button" @click="$emit('selectAll')">{{ $t('全选') }}</button>
      <button class="small-secondary-button" type="button" @click="$emit('stop')">{{ $t('取消') }}</button>
    </template>
  </div>
</template>
