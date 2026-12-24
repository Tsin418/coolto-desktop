<script setup lang="ts">
/** Says how many applied-for jobs without a description the list keeps apart, one click away. */
defineProps<{ count: number; open: boolean }>();
defineEmits<{ show: [open: boolean] }>();
</script>

<template>
  <div class="job-tucked-note" data-testid="tucked-jobs">
    <span>{{ open ? $t('已投过、还没有描述的岗位') : $tf('另有 {count} 个已投过、还没有描述的岗位', { count }) }}</span>
    <button class="repository-link-action" type="button" @click="$emit('show', !open)">
      {{ open ? $t('返回全部岗位') : $t('查看') }}
    </button>
  </div>
</template>
