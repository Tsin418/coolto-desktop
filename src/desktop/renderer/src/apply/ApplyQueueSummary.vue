<script setup lang="ts">
import type { QueueSummary } from "../app/use-apply-queue";

defineProps<{ summary: QueueSummary }>();
defineEmits<{ view: []; close: [] }>();
</script>

<template>
  <section class="apply-summary" data-testid="apply-summary">
    <h2>{{ $t('连续投递结束') }}</h2>
    <p>{{ summary.left
      ? $tf('投了 {applied} 个，跳过 {skipped} 个，还有 {left} 个没看。', { ...summary })
      : $tf('投了 {applied} 个，跳过 {skipped} 个。', { ...summary }) }}</p>
    <div class="apply-row">
      <button class="primary-button" type="button" @click="$emit('view')">{{ $t('看投递记录') }}</button>
      <button class="secondary-button" type="button" @click="$emit('close')">{{ $t('关闭') }}</button>
    </div>
  </section>
</template>
