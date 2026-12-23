<script setup lang="ts">
import { Menu, Plus, RefreshCw, Search } from "@lucide/vue";

import type { ExperienceKind } from "../../../../experience/experience-kind";
import ExperienceFilterPopover from "./ExperienceFilterPopover.vue";

/** v-model waits for the end of a composition: the list does not filter by half-typed pinyin. */
const queryText = defineModel<string>("query", { required: true });

defineProps<{
  category: ExperienceKind | "";
  status: "active" | "archived";
  tags: string[];
  availableTags: string[];
  filterCount: number;
  loading: boolean;
}>();
defineEmits<{
  "update:category": [value: ExperienceKind | ""];
  "update:status": [value: "active" | "archived"];
  toggleTag: [tag: string];
  clearFilters: [];
  newExperience: [];
  refresh: [];
  toggleSidebar: [];
}>();
</script>

<template>
  <header class="experience-header window-drag">
    <button
      class="experience-sidebar-toggle icon-button no-drag"
      type="button"
      :aria-label="$t('打开侧栏')"
      :title="$t('打开侧栏')"
      @click="$emit('toggleSidebar')"
    >
      <Menu :size="17" aria-hidden="true" />
    </button>
    <h1>{{ $t('经历仓库') }}</h1>
    <div class="experience-header-tools no-drag">
      <button
        class="primary-button icon-label experience-new-button"
        type="button"
        @click="$emit('newExperience')"
      >
        <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />
        {{ $t('新建经历') }}
      </button>
      <label class="experience-search">
        <Search :size="15" aria-hidden="true" />
        <input
          v-model="queryText"
          :placeholder="$t('搜索经历、组织、标签或正文')"
          :aria-label="$t('搜索经历')"
        />
      </label>
      <ExperienceFilterPopover
        :category="category"
        :status="status"
        :tags="tags"
        :available-tags="availableTags"
        :count="filterCount"
        @update:category="$emit('update:category', $event)"
        @update:status="$emit('update:status', $event)"
        @toggle-tag="$emit('toggleTag', $event)"
        @clear="$emit('clearFilters')"
      />
      <button
        class="experience-refresh icon-button"
        type="button"
        :disabled="loading"
        :aria-label="$t('刷新经历仓库')"
        :title="$t('刷新经历仓库')"
        @click="$emit('refresh')"
      >
        <RefreshCw :size="16" :class="{ spin: loading }" aria-hidden="true" />
      </button>
    </div>
    <div class="window-controls-slot no-drag" aria-hidden="true" />
  </header>
</template>
