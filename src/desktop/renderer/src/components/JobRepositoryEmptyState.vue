<script setup lang="ts">
import { BriefcaseBusiness, FileText } from "@lucide/vue";

import { MAX_DELIVERY_RESUME_FILES } from "../../../../delivery-resume-files/limits";
import type { RepositoryView } from "../job-assets/job-repository-filter";

defineProps<{
  variant: "global" | RepositoryView | "filter" | "archived";
  view?: RepositoryView;
}>();
defineEmits<{
  openChat: [];
  addJob: [];
  showArchived: [];
  importDelivery: [];
  clearFilters: [];
}>();
</script>

<template>
  <div class="repository-page-state repository-empty-state">
    <template v-if="variant === 'global'">
      <BriefcaseBusiness :size="23" aria-hidden="true" />
      <strong>{{ $t('还没有岗位和简历') }}</strong>
      <p>{{ $t('可以在这里添加岗位，也可以在对话里粘贴岗位描述或生成简历。') }}</p>
      <div class="repository-empty-actions">
        <button class="primary-button" type="button" @click="$emit('addJob')">{{ $t('添加岗位') }}</button>
        <button class="secondary-button" type="button" @click="$emit('openChat')">{{ $t('回到对话') }}</button>
      </div>
    </template>
    <template v-else-if="variant === 'jobs'">
      <BriefcaseBusiness :size="23" aria-hidden="true" />
      <strong>{{ $t('还没有岗位') }}</strong>
      <p>{{ $t('可以在这里添加，也可以在对话里粘贴岗位描述。') }}</p>
      <div class="repository-empty-actions">
        <button class="primary-button" type="button" @click="$emit('addJob')">{{ $t('添加岗位') }}</button>
        <button class="secondary-button" type="button" @click="$emit('openChat')">{{ $t('回到对话') }}</button>
      </div>
    </template>
    <template v-else-if="variant === 'archived'">
      <strong>{{ view === 'jobs' ? $t('岗位都已归档') : $t('简历都已归档') }}</strong>
      <button class="secondary-button" type="button" @click="$emit('showArchived')">{{ $t('查看已归档') }}</button>
    </template>
    <template v-else-if="variant === 'resumes'">
      <FileText :size="23" aria-hidden="true" />
      <strong>{{ $t('还没有简历') }}</strong>
      <p>{{ $tf('可从对话生成简历，或先添加最多 {max} 份本机原始简历。', { max: MAX_DELIVERY_RESUME_FILES }) }}</p>
      <div class="repository-empty-actions">
        <button class="primary-button" type="button" @click="$emit('importDelivery')">
          {{ $t('添加原始简历') }}
        </button>
        <button class="secondary-button" type="button" @click="$emit('openChat')">
          {{ $t('回到对话') }}
        </button>
      </div>
    </template>
    <template v-else>
      <strong>
        {{ view === 'jobs'
          ? $t('没有符合当前搜索或筛选条件的岗位')
          : $t('没有符合当前搜索或筛选条件的简历') }}
      </strong>
      <button class="secondary-button" type="button" @click="$emit('clearFilters')">
        {{ $t('清除筛选') }}
      </button>
    </template>
  </div>
</template>
