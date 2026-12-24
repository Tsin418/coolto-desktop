<script setup lang="ts">
import {
  FileUp,
  Plus,
  RefreshCw,
  Search,
} from "@lucide/vue";

import type {
  JobFilter,
  RepositorySort,
  RepositoryView,
  ResumeFilter,
} from "../job-assets/job-repository-filter";
import JobRepositoryFilter from "./JobRepositoryFilter.vue";

/** v-model waits for the end of a composition: the list does not filter by half-typed pinyin. */
const queryText = defineModel<string>("query", { required: true });

defineProps<{
  view: RepositoryView;
  jobFilter: JobFilter;
  resumeFilter: ResumeFilter;
  sort: RepositorySort;
  hasConflicts: boolean;
  deliveryFileCount: number;
  loading: boolean;
}>();
defineEmits<{
  "update:jobFilter": [value: JobFilter];
  "update:resumeFilter": [value: ResumeFilter];
  "update:sort": [value: RepositorySort];
  addJob: [];
  refresh: [];
  importDelivery: [];
  clearFilters: [];
}>();
</script>

<template>
  <div class="pane-toolbar repository-header-toolbar">
    <div class="repository-toolbar-leading">
      <button
        class="repository-refresh icon-button"
        type="button"
        :disabled="loading"
        :aria-label="$t('刷新列表')"
        :title="$t('刷新列表')"
        @click="$emit('refresh')"
      >
        <RefreshCw :size="16" :class="{ spin: loading }" aria-hidden="true" />
      </button>
      <label class="repository-search">
        <Search :size="15" aria-hidden="true" />
        <input
          v-model="queryText"
          :placeholder="view === 'jobs' ? $t('搜索公司、岗位或 JD') : $t('搜索简历或目标岗位')"
          :aria-label="view === 'jobs' ? $t('搜索岗位') : $t('搜索简历')"
        />
      </label>
      <JobRepositoryFilter
        :view="view"
        :job-filter="jobFilter"
        :resume-filter="resumeFilter"
        :sort="sort"
        :has-conflicts="hasConflicts"
        @update:sort="$emit('update:sort', $event)"
        @update:job-filter="$emit('update:jobFilter', $event)"
        @update:resume-filter="$emit('update:resumeFilter', $event)"
        @clear="$emit('clearFilters')"
      />
      <button
        v-if="view === 'jobs'"
        class="primary-button icon-label"
        type="button"
        :title="$t('添加岗位')"
        :aria-label="$t('添加岗位')"
        @click="$emit('addJob')"
      >
        <Plus :size="14" aria-hidden="true" />
        <span class="repository-toolbar-action-label">{{ $t('添加岗位') }}</span>
      </button>
      <button
        v-if="view === 'resumes'"
        class="primary-button icon-label"
        type="button"
        :disabled="deliveryFileCount >= 3"
        :title="deliveryFileCount >= 3 ? $t('最多保存 3 份原始简历') : $tf('添加原始简历（{count}/3）', { count: deliveryFileCount })"
        :aria-label="$tf('添加原始简历（{count}/3）', { count: deliveryFileCount })"
        @click="$emit('importDelivery')"
      >
        <FileUp :size="14" aria-hidden="true" />
        <span class="repository-toolbar-action-label">{{ $t('添加原始简历') }}</span>
      </button>
    </div>
  </div>
</template>

