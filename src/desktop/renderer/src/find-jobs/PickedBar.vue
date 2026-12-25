<script setup lang="ts">
/**
 * What to do with the ticked jobs, and how saving them went. It stays at the foot of the list, so that
 * ticking the first job does not move the one the user is about to tick next.
 */
import type { useFoundJobActions } from "./use-found-job-actions";

defineProps<{ actions: ReturnType<typeof useFoundJobActions>; toApply: readonly string[] }>();
defineEmits<{ save: []; dismiss: []; applyMany: [jdIds: string[]] }>();
</script>

<template>
  <div class="job-search-dock">
    <div v-if="actions.progress.value" class="job-search-picked" role="group" :aria-label="$t('处理选中的岗位')">
      <span role="status" data-testid="save-progress">{{ $tf('已存 {done} / {total}', { done: actions.progress.value.done, total: actions.progress.value.total }) }}<template
        v-if="actions.progress.value.failed"> · {{ $tf('{count} 个没存成', { count: actions.progress.value.failed }) }}</template></span>
      <progress :value="actions.progress.value.done + actions.progress.value.failed" :max="actions.progress.value.total" />
      <button class="small-secondary-button" type="button" :disabled="actions.progress.value.stopping" data-testid="stop-saving" @click="actions.stop">
        {{ actions.progress.value.stopping ? $t('正在停下…') : $t('停下') }}</button>
    </div>
    <div v-else-if="actions.count.value" class="job-search-picked" role="group" :aria-label="$t('处理选中的岗位')">
      <span>{{ $tf('选中 {count} 个', { count: actions.count.value }) }}</span>
      <button class="small-primary-button" type="button" :disabled="actions.busy.value" data-testid="save-picked" @click="$emit('save')">
        {{ actions.busy.value ? $t('正在保存…') : $t('存为岗位') }}</button>
      <button class="small-secondary-button" type="button" :disabled="actions.busy.value" @click="$emit('dismiss')">{{ $t('不感兴趣') }}</button>
      <button class="repository-link-action" type="button" @click="actions.clear">{{ $t('取消选择') }}</button>
    </div>
    <p v-if="actions.notice.value" class="job-search-notice" :class="{ failed: actions.notice.value.failed }" role="status">{{ $t(actions.notice.value.text) }}</p>
    <button v-if="toApply.length && !actions.busy.value" class="small-primary-button job-search-retry" type="button" data-testid="apply-batch"
      @click="$emit('applyMany', [...toApply])">{{ $tf('连续投递 {count} 个', { count: toApply.length }) }}</button>
    <div v-if="actions.failures.value.length > 1 && !actions.busy.value" class="job-search-failures" data-testid="save-failures">
      <ul class="app-scrollbar">
        <li v-for="{ job, message } in actions.failures.value" :key="job.id"><strong>{{ job.title }}</strong> {{ $t(message) }}</li>
      </ul>
    </div>
    <button v-if="actions.failures.value.length && !actions.busy.value" class="small-secondary-button job-search-retry" type="button" @click="actions.retry">
      {{ $tf('重试没存成的 {count} 个', { count: actions.failures.value.length }) }}</button>
  </div>
</template>
