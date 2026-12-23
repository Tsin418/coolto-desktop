<script setup lang="ts">
import { Ellipsis, Menu, Plus, RefreshCw, Search } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";

import type { MaterialView } from "@desktop/types/material";
import { useEscapeLayer } from "../composables/use-escape-layer";
import MaterialLibraryStatusFilter from "./MaterialLibraryStatusFilter.vue";

/** v-model waits for the end of a composition: the list does not filter by half-typed pinyin. */
const queryText = defineModel<string>("query", { required: true });

defineProps<{
  status: MaterialView["status"] | "";
  loading: boolean;
  busy: boolean;
  apiReady: boolean;
}>();
const emit = defineEmits<{
  "update:status": [value: MaterialView["status"] | ""];
  toggleSidebar: [];
  importFiles: [];
  exportPackage: [];
  restorePackage: [];
  refresh: [];
  clearFilters: [];
}>();

const menu = ref<HTMLElement>();
const menuOpen = ref(false);
useEscapeLayer(() => menuOpen.value, () => { menuOpen.value = false; });

function choose(action: "restore" | "export"): void {
  menuOpen.value = false;
  if (action === "restore") emit("restorePackage");
  else emit("exportPackage");
}

function closeOutside(event: MouseEvent): void {
  if (!menu.value?.contains(event.target as Node)) menuOpen.value = false;
}

// Capturing: other menus keep their clicks to themselves.
onMounted(() => window.addEventListener("click", closeOutside, true));
onBeforeUnmount(() => window.removeEventListener("click", closeOutside, true));
</script>

<template>
  <header class="material-library-header window-drag">
    <div class="material-library-header-primary">
      <button
        class="material-sidebar-toggle icon-button no-drag"
        type="button"
        :aria-label="$t('打开侧栏')"
        :title="$t('打开侧栏')"
        @click="$emit('toggleSidebar')"
      >
        <Menu :size="17" aria-hidden="true" />
      </button>
      <h1>{{ $t('材料库') }}</h1>
      <div ref="menu" class="material-more-actions no-drag">
        <button
          class="icon-button"
          type="button"
          :aria-expanded="menuOpen"
          :aria-label="$t('更多材料操作')"
          :title="$t('更多材料操作')"
          @click="menuOpen = !menuOpen"
        >
          <Ellipsis :size="16" aria-hidden="true" />
        </button>
        <div v-if="menuOpen" class="material-more-menu">
          <button type="button" :disabled="busy || !apiReady" @click="choose('restore')">
            {{ $t('恢复备份') }}
          </button>
          <button type="button" :disabled="busy || !apiReady" @click="choose('export')">
            {{ $t('导出备份') }}
          </button>
        </div>
      </div>
      <div class="window-controls-slot no-drag" aria-hidden="true" />
    </div>
    <div class="material-library-header-toolbar no-drag">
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
  </header>
</template>
