<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, nextTick, useTemplateRef, watch } from "vue";

import type { usePageJobs } from "./use-page-jobs";
import BrowserJobFailures from "./BrowserJobFailures.vue";
import BrowserJobPanelList from "./BrowserJobPanelList.vue";
import { fieldNames } from "./filled-fields";

const props = defineProps<{ jobs: ReturnType<typeof usePageJobs> }>();
const emit = defineEmits<{ openJob: [jdId: string]; analyze: []; close: [] }>();
const { busy, view, form, message, savedJob, listing, progress, added } = props.jobs;
const fills = computed(() => added.value.length ? [] : view.value?.job?.saved?.fills ?? []);

const panel = useTemplateRef<HTMLElement>("panel");
const titleInput = useTemplateRef<HTMLInputElement>("titleInput");
// The button that opened the panel keeps the focus until there is something to do here.
watch(busy, async (now, before) => {
  if (now || !before) return;
  await nextTick();
  ((savedJob.value ? undefined : titleInput.value) ?? panel.value)?.focus();
}, { immediate: true });
</script>

<template>
  <section ref="panel" class="job-panel no-drag app-scrollbar" tabindex="-1" :aria-label="$t('收下岗位')" :aria-busy="Boolean(busy)" @keydown.esc.stop="emit('close')">
    <button class="job-panel-close" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="emit('close')">
      <X :size="16" :stroke-width="1.9" aria-hidden="true" />
    </button>
    <p v-if="busy === 'reading'" role="status">{{ $t('正在读取这个页面…') }}</p>
    <template v-else-if="view">
      <form v-if="view.job && !listing" class="job-panel-form" @submit.prevent="jobs.save()">
        <div class="job-panel-fields">
          <label><span>{{ $t('岗位名称') }}</span><input ref="titleInput" v-model="form.title" maxlength="300" required :readonly="Boolean(savedJob)" :placeholder="savedJob ? undefined : $t('没认出，请填上')" /></label>
          <label><span>{{ $t('公司') }}</span><input v-model="form.company" maxlength="300" :readonly="Boolean(savedJob)" :placeholder="savedJob ? undefined : $t('没认出，可以补上')" /></label>
          <label><span>{{ $t('地点') }}</span><input v-model="form.location" maxlength="300" :readonly="Boolean(savedJob)" /></label>
        </div>
        <p class="job-panel-facts">
          {{ view.job.requirementLines ? $tf('认出 {count} 条职责和要求，会和岗位描述一起保存。', { count: view.job.requirementLines }) : $t('没有认出单独的岗位要求，岗位描述会原样保存。') }}
          <template v-if="view.job.companyFrom && form.company === view.job.company">{{ $t('公司是按你之前存的岗位填的，请核对。') }}</template>
          <template v-if="view.job.notice">{{ $t(view.job.notice) }}</template>
        </p>
        <div class="job-panel-actions">
          <button v-if="!savedJob" class="job-panel-primary" type="submit" :disabled="Boolean(busy) || !form.title.trim()">
            {{ busy ? $t('正在保存…') : view.job.saved ? $t('补全已保存的岗位') : $t('保存岗位') }}
          </button>
          <template v-else>
            <button v-if="fills.length" class="job-panel-primary" type="button" data-testid="job-fill" :disabled="Boolean(busy)"
              @click="jobs.fill('missing')">{{ $tf('补上{fields}', { fields: fieldNames(fills) }) }}</button>
            <button v-if="added.length" type="button" data-testid="job-fill-undo" :disabled="Boolean(busy)" @click="jobs.fill('undo')">{{ $t('撤销') }}</button>
            <button type="button" @click="emit('openJob', savedJob)">{{ $t('在岗位库中查看') }}</button>
          </template>
          <button v-if="view.jobs.length" type="button" :disabled="Boolean(busy)" @click="listing = true">{{ $tf('选择页面上的其他岗位（{count}）', { count: view.jobs.length }) }}</button>
          <span v-if="savedJob && !message" role="status">{{ $t('这个岗位已经保存过') }}</span>
        </div>
      </form>
      <BrowserJobPanelList v-else-if="view.jobs.length" :jobs="jobs" />
      <div v-else class="job-panel-actions">
        <p role="status">{{ $t('没有在这个页面上认出岗位。请打开某个岗位的详情页，再点一次「收下岗位」。') }}</p>
        <button type="button" @click="emit('analyze')">{{ $t('让助手看看这个页面') }}</button>
      </div>
    </template>
    <div v-if="progress" class="job-panel-actions job-panel-progress">
      <span role="status" data-testid="save-progress">{{ $tf('已存 {done} / {total}', { done: progress.done, total: progress.total }) }}<template
        v-if="progress.failed"> · {{ $tf('{count} 个没存成', { count: progress.failed }) }}</template></span>
      <progress :value="progress.done + progress.failed" :max="progress.total" />
      <small>{{ $t('要在浏览器里才显示的页面会在后台打开，稍等几秒。') }}</small>
      <button type="button" :disabled="progress.stopping" data-testid="stop-saving" @click="jobs.stop()">{{ progress.stopping ? $t('正在停下…') : $t('停下') }}</button>
    </div>
    <BrowserJobFailures v-if="!progress" :jobs="jobs" />
    <p v-if="message" class="job-panel-message" :class="{ failed: message.failed }" :role="message.failed ? 'alert' : 'status'">{{ message.text }}</p>
  </section>
</template>

<style src="./browser-job-panel.css"></style>
