<script setup lang="ts" generic="Tab extends string">
import { Menu } from "@lucide/vue";

import SegmentPillNav, { type SegmentPillItem } from "./SegmentPillNav.vue";

/** The top row of a page: the way back to a collapsed sidebar, the name, and the tabs of the page. */
defineProps<{
  title: string;
  /** Names the tab row, and keeps its moving mark apart from that of another page. */
  tabsLabel?: string;
  tabs?: ReadonlyArray<SegmentPillItem & { key: Tab }>;
}>();
defineEmits<{ toggleSidebar: [] }>();
const tab = defineModel<Tab>("tab");
</script>

<template>
  <header class="page-header window-drag">
    <button
      class="page-sidebar-toggle icon-button no-drag"
      type="button"
      :aria-label="$t('打开侧栏')"
      :title="$t('打开侧栏')"
      @click="$emit('toggleSidebar')"
    >
      <Menu :size="17" aria-hidden="true" />
    </button>
    <h1>{{ title }}</h1>
    <SegmentPillNav
      v-if="tabs && tab"
      class="page-tabs no-drag"
      :model-value="tab"
      :items="tabs"
      :layout-id="`page-tabs-${tabs[0]?.key}`"
      :aria-label="tabsLabel"
      @update:model-value="tab = $event as Tab"
    />
    <slot />
    <div class="window-controls-slot no-drag" aria-hidden="true" />
  </header>
</template>
