<script setup lang="ts">
import { BookmarkPlus, ChevronDown, MessageSquare, SquareArrowOutUpRight, SquarePen } from "@lucide/vue";

defineProps<{ jobsOpen: boolean; form: "main" | "quiet" | null; embedded?: string | undefined }>();
const emit = defineEmits<{ jobs: []; menu: []; fill: []; openForm: [] }>();
</script>

<template>
  <button v-if="form" class="page-tool" :class="form" type="button" :title="$t('用你的资料填写这张申请表，每一项由你核对，提交由你自己点')" @click="emit('fill')">
    <SquarePen :size="16" :stroke-width="1.8" aria-hidden="true" /><span>{{ $t('帮我填这张表') }}</span>
  </button>
  <button v-if="embedded && !form" class="page-tool main" type="button" :title="$tf('这张申请表属于 {site}，单独打开后才能帮你填', { site: embedded })" @click="emit('openForm')">
    <SquareArrowOutUpRight :size="16" :stroke-width="1.8" aria-hidden="true" /><span>{{ $t('打开这张表') }}</span>
  </button>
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
.page-tool.main { background: var(--browser-solid); color: var(--browser-on-solid); }
.page-tool.main:hover { background: color-mix(in srgb, var(--browser-solid) 86%, var(--muted)); }
.page-tool:focus-visible { outline: 2px solid var(--browser-accent); outline-offset: 1px; }
</style>
