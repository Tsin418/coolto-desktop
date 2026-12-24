<script setup lang="ts">
import type { QueueState } from "../app/use-apply-queue";
import { firstClick } from "./first-click";

/** Where a queue of jobs stands, above the job that is open. */
defineProps<{
  queue: QueueState;
  /** The open job has an application, so going on is not skipping it. */
  applied: boolean;
  moving: boolean;
}>();
const emit = defineEmits<{ next: []; end: []; view: [applicationId: string] }>();
</script>

<template>
  <section class="apply-queue" :aria-label="$t('连续投递')" data-testid="apply-queue">
    <div class="apply-queue-row">
      <div class="apply-queue-copy">
        <strong class="apply-queue-position" tabindex="-1">{{ $tf('第 {index} 个，共 {count} 个', { index: queue.index + 1, count: queue.ids.length }) }}</strong>
        <span>{{ queue.reasons.get(queue.ids[queue.index]!) }}</span>
      </div>
      <button class="small-secondary-button" type="button" :disabled="moving" @click="firstClick($event, () => emit('next'))">
        {{ $t(applied ? '下一个' : '先跳过') }}
      </button>
      <button class="small-secondary-button" type="button" :disabled="moving" @click="$emit('end')">{{ $t('结束') }}</button>
    </div>
    <p v-if="queue.last" class="apply-queue-last">
      <span>{{ $tf('上一个已记录：{name}', { name: queue.last.name }) }}</span>
      <button type="button" class="apply-link" @click="$emit('view', queue.last.applicationId)">{{ $t('查看投递') }}</button>
    </p>
  </section>
</template>
