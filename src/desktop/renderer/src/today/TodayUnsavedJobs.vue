<script setup lang="ts">
/** One line when a batch of found jobs was cut off before it was saved; going on is done on the search page. */
import { BookmarkPlus, ChevronRight } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";

import { searchSaveRun } from "../find-jobs/save-run";
import { desktopApi } from "../lib/desktop-api";

const emit = defineEmits<{ open: [] }>();
const count = ref(0);
/** While the batch is still running, what is left is not "cut off". */
const running = searchSaveRun.busy;
const stop = desktopApi.jobSearch.onChanged((state) => { count.value = state.unsaved.length; });
onMounted(async () => {
  const state = await desktopApi.jobSearch.state().catch(() => undefined);
  if (state) count.value = state.unsaved?.length ?? 0;
});
onBeforeUnmount(stop);
</script>

<template>
  <button v-if="count && !running" type="button" class="today-news" data-testid="today-unsaved-jobs" @click="emit('open')">
    <BookmarkPlus :size="16" aria-hidden="true" />
    <span>{{ $tf('上次还有 {count} 个岗位没存完', { count }) }}</span>
    <ChevronRight :size="16" aria-hidden="true" />
  </button>
</template>
