<script setup lang="ts">
import type { usePageJobs } from "./use-page-jobs";

const props = defineProps<{ jobs: ReturnType<typeof usePageJobs> }>();
const { busy, failures } = props.jobs;
</script>

<template>
  <template v-if="failures.length">
    <ul class="job-panel-failures app-scrollbar" data-testid="save-failures">
      <li v-for="{ url, title, message } in failures" :key="url"><strong>{{ title }}</strong> {{ message }}</li>
    </ul>
    <div class="job-panel-actions">
      <button class="job-panel-primary" type="button" :disabled="Boolean(busy)" data-testid="retry-saving" @click="jobs.retry()">
        {{ $tf('重试没存成的 {count} 个', { count: failures.length }) }}</button>
      <button type="button" :disabled="Boolean(busy)" @click="jobs.forget()">{{ $t('不用了') }}</button>
    </div>
  </template>
</template>
