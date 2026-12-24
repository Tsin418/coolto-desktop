<script setup lang="ts">
import { BookmarkPlus, ChevronDown, MessageSquare } from "@lucide/vue";

defineProps<{ jobsOpen: boolean }>();
const emit = defineEmits<{ jobs: []; menu: [] }>();
</script>

<template>
  <button class="page-tool" type="button" :aria-expanded="jobsOpen" :title="$t('把这个页面上的岗位存进岗位库')" @click="emit('jobs')">
    <BookmarkPlus :size="16" :stroke-width="1.8" aria-hidden="true" /><span>{{ $t('收下岗位') }}</span>
  </button>
  <button class="page-tool" type="button" aria-haspopup="menu" :aria-label="$t('用对话处理这个页面')" :title="$t('用对话处理这个页面')" @click="emit('menu')">
    <MessageSquare :size="16" :stroke-width="1.8" aria-hidden="true" /><ChevronDown :size="13" :stroke-width="2" aria-hidden="true" />
  </button>
</template>

<style scoped>
.page-tool { display: inline-flex; flex: none; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 9px;
  border: 0; border-radius: 7px; background: transparent; color: var(--text); cursor: pointer; font: 500 13px/1 var(--font-ui); white-space: nowrap; }
.page-tool:hover, .page-tool[aria-expanded="true"] { background: var(--surface-hover); }
.page-tool:focus-visible { outline: 2px solid var(--browser-accent); outline-offset: 1px; }
</style>
