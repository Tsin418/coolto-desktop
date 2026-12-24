<script setup lang="ts">
/** A batch the last quit cut off: how many are left, and one click to go on. Nothing is asked before that click. */
defineProps<{ count: number; busy: boolean }>();
defineEmits<{ resume: []; forget: [] }>();
</script>

<template>
  <div class="job-search-picked" role="group" data-testid="unsaved-jobs" :aria-label="$t('上次没存完的岗位')">
    <span>{{ $tf('上次还有 {count} 个岗位没存完', { count }) }}</span>
    <button class="small-primary-button" type="button" :disabled="busy" data-testid="resume-saving" @click="$emit('resume')">
      {{ $t('接着存') }}</button>
    <button class="repository-link-action" type="button" :disabled="busy" @click="$emit('forget')">{{ $t('不存了') }}</button>
  </div>
</template>
