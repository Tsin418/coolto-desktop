<script setup lang="ts">
import {
  Archive, ArchiveRestore, ClipboardList, ClipboardPlus, FileSearch, Pencil, Send, Sparkles, Trash2,
} from "@lucide/vue";

import JobDescriptionMissing from "./JobDescriptionMissing.vue";
import RepositoryActionMenu from "./RepositoryActionMenu.vue";

/** `noApply`: the tour, where writing the resume is the next step and nothing else would answer. */
defineProps<{ archived: boolean; noApply?: boolean; describe?: string | undefined }>();
defineEmits<{
  apply: [];
  generate: [];
  match: [];
  record: [];
  tracker: [];
  edit: [];
  archive: [archived: boolean];
  delete: [];
}>();
</script>

<template>
  <div class="repository-detail-actions">
    <button v-if="!noApply" class="primary-button icon-label" type="button" @click="$emit('apply')">
      <Send :size="14" aria-hidden="true" />{{ $t('去投递') }}
    </button>
    <JobDescriptionMissing v-if="describe" :jd-id="describe" />
    <button v-if="!describe" :class="[noApply ? 'primary-button' : 'secondary-button', 'icon-label']" type="button" @click="$emit('generate')">
      <Sparkles :size="14" aria-hidden="true" />{{ $t('准备岗位简历') }}
    </button>
    <button v-if="!noApply && !describe" class="secondary-button icon-label" type="button" @click="$emit('match')">
      <FileSearch :size="14" aria-hidden="true" />{{ $t('匹配经历') }}
    </button>
    <RepositoryActionMenu v-if="!noApply" :label="$t('更多岗位操作')">
      <button class="icon-label" type="button" @click="$emit('record')">
        <ClipboardPlus :size="14" aria-hidden="true" />{{ $t('记录投递') }}
      </button>
      <button class="icon-label" type="button" @click="$emit('tracker')">
        <ClipboardList :size="14" aria-hidden="true" />{{ $t('查看全部投递') }}
      </button>
      <button class="icon-label" type="button" @click="$emit('edit')">
        <Pencil :size="14" aria-hidden="true" />{{ $t('编辑岗位') }}
      </button>
      <button class="icon-label" type="button" @click="$emit('archive', !archived)">
        <component :is="archived ? ArchiveRestore : Archive" :size="14" aria-hidden="true" />{{ archived ? $t('取消归档') : $t('归档岗位') }}
      </button>
      <button class="icon-label danger-text" type="button" @click="$emit('delete')">
        <Trash2 :size="14" aria-hidden="true" />{{ $t('删除岗位') }}
      </button>
    </RepositoryActionMenu>
  </div>
</template>
