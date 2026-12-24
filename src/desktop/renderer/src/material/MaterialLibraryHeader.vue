<script setup lang="ts">
import { Plus, RefreshCw, Search } from "@lucide/vue";

import type { MaterialView } from "@desktop/types/material";
import MaterialLibraryStatusFilter from "./MaterialLibraryStatusFilter.vue";

/** v-model waits for the end of a composition: the list does not filter by half-typed pinyin. */
const queryText = defineModel<string>("query", { required: true });

defineProps<{
  status: MaterialView["status"] | "";
  loading: boolean;
  busy: boolean;
  apiReady: boolean;
}>();
defineEmits<{
  "update:status": [value: MaterialView["status"] | ""];
  importFiles: [];
  refresh: [];
  clearFilters: [];
}>();
</script>

<template>
  <div class="pane-toolbar material-library-header">
    <button
      class="icon-button"
      type="button"
      :disabled="loading"
      :aria-label="$t('刷新材料列表')"
      :title="$t('刷新材料列表')"
      @click="$emit('refresh')"
    >
      <RefreshCw :size="16" :class="{ spin: loading }" aria-hidden="true" />
    </button>
    <label class="material-library-search">
      <Search :size="15" aria-hidden="true" />
      <input
        v-model="queryText"
        :placeholder="$t('搜索材料')"
        :aria-label="$t('搜索材料')"
      />
    </label>
    <MaterialLibraryStatusFilter
      :status="status"
      @update:status="$emit('update:status', $event)"
      @clear="$emit('clearFilters')"
    />
    <button
      class="primary-button icon-label material-import-button"
      type="button"
      :disabled="busy || !apiReady"
      @click="$emit('importFiles')"
    >
      <Plus :size="15" aria-hidden="true" />{{ $t('导入材料') }}
    </button>
  </div>
</template>
