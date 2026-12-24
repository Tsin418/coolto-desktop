<script setup lang="ts">
import type { BrowserListedJobView } from "@desktop/types";
import { computed } from "vue";
import type { usePageJobs } from "./use-page-jobs";

const props = defineProps<{ jobs: ReturnType<typeof usePageJobs> }>();
const { busy, view, ticked, waiting, chosen, listing, progress, failures } = props.jobs;

/** After a save the failed jobs have their own button; this one comes back when something else is ticked. */
const onlyFailed = computed(() => failures.value.length > 0 && (!chosen.value.length || chosen.value.length === failures.value.length &&
  failures.value.every(({ url }) => ticked.value.includes(url))));
const about = ({ company, location, facts }: BrowserListedJobView): string => [company, location, facts].filter(Boolean).join(" · ");
</script>

<template>
  <div class="job-panel-form">
    <label class="job-panel-all">
      <input type="checkbox" :checked="waiting.length > 0 && chosen.length === waiting.length" :disabled="Boolean(busy) || !waiting.length" @change="jobs.toggleAll()" />
      {{ $tf('全选这个页面上的 {count} 个岗位', { count: view!.jobs.length }) }}
    </label>
    <ul class="job-panel-list app-scrollbar" :class="{ short: failures.length }" :aria-label="$t('选择岗位')">
      <li v-for="job in view!.jobs" :key="job.url">
        <label>
          <input v-model="ticked" type="checkbox" :value="job.url" :disabled="Boolean(busy) || job.saved" />
          <span class="job-panel-name">{{ job.title }}</span>
          <small>{{ about(job) }}</small>
          <em v-if="job.saved">{{ $t('已保存') }}</em>
        </label>
      </li>
    </ul>
    <div v-if="!progress" class="job-panel-actions">
      <button v-if="!onlyFailed" class="job-panel-primary" type="button" :disabled="Boolean(busy) || !chosen.length" @click="jobs.saveChosen()">
        {{ busy ? $t('正在保存…') : chosen.length ? $tf('保存选中的 {count} 个', { count: chosen.length }) : $t('保存选中的岗位') }}
      </button>
      <button v-if="view!.job" type="button" :disabled="Boolean(busy)" @click="listing = false">{{ $t('返回当前岗位') }}</button>
    </div>
  </div>
</template>
