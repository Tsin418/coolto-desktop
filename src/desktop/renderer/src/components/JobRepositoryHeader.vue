<script setup lang="ts">
import {
  BriefcaseBusiness,
  ClipboardList,
  FileText,
  FileUp,
  Menu,
  Plus,
  RefreshCw,
  Search,
} from "@lucide/vue";

import { MAX_DELIVERY_RESUME_FILES } from "../../../../delivery-resume-files/limits";
import type {
  JobFilter,
  RepositorySort,
  RepositoryView,
  ResumeFilter,
} from "../job-assets/job-repository-filter";
import JobRepositoryFilter from "./JobRepositoryFilter.vue";
import SegmentPillNav from "./SegmentPillNav.vue";

const repositoryViews = [
  { key: "jobs", label: "岗位", icon: BriefcaseBusiness },
  { key: "resumes", label: "简历资产", icon: FileText },
] as const;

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
  "update:view": [value: RepositoryView];
  "update:jobFilter": [value: JobFilter];
  "update:resumeFilter": [value: ResumeFilter];
  "update:sort": [value: RepositorySort];
  addJob: [];
  refresh: [];
  toggleSidebar: [];
  applications: [];
  importDelivery: [];
  clearFilters: [];
}>();
</script>

<template>
  <header class="repository-header window-drag">
    <div class="repository-header-primary">
      <button
        class="repository-sidebar-toggle icon-button no-drag"
        type="button"
        :aria-label="$t('打开侧栏')"
        :title="$t('打开侧栏')"
        @click="$emit('toggleSidebar')"
      >
        <Menu :size="17" aria-hidden="true" />
      </button>
      <div class="repository-heading"><h1>{{ $t('求职仓库') }}</h1></div>
      <SegmentPillNav
        class="repository-view-switcher no-drag"
        :model-value="view"
        :items="repositoryViews"
        layout-id="repository-view-pill"
        :aria-label="$t('求职仓库视角')"
        @update:model-value="$emit('update:view', $event as RepositoryView)"
      />
      <div class="window-controls-slot no-drag" aria-hidden="true" />
    </div>
    <div class="repository-header-toolbar no-drag">
      <div class="repository-toolbar-leading">
        <button
          class="repository-refresh icon-button"
          type="button"
          :disabled="loading"
          :aria-label="$t('刷新求职仓库')"
          :title="$t('刷新求职仓库')"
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
          :disabled="deliveryFileCount >= MAX_DELIVERY_RESUME_FILES"
          :title="deliveryFileCount >= MAX_DELIVERY_RESUME_FILES
            ? $tf('最多保存 {max} 份原始简历', { max: MAX_DELIVERY_RESUME_FILES })
            : $tf('添加原始简历（{count}/{max}）', { count: deliveryFileCount, max: MAX_DELIVERY_RESUME_FILES })"
          :aria-label="$tf('添加原始简历（{count}/{max}）', { count: deliveryFileCount, max: MAX_DELIVERY_RESUME_FILES })"
          @click="$emit('importDelivery')"
        >
          <FileUp :size="14" aria-hidden="true" />
          <span class="repository-toolbar-action-label">{{ $t('添加原始简历') }}</span>
        </button>
        <button
          class="secondary-button icon-label repository-applications"
          type="button"
          :title="$t('投递记录')"
          :aria-label="$t('投递记录')"
          @click="$emit('applications')"
        >
          <ClipboardList :size="14" aria-hidden="true" />
          <span class="repository-toolbar-action-label">{{ $t('投递记录') }}</span>
        </button>
      </div>
    </div>
  </header>
</template>

