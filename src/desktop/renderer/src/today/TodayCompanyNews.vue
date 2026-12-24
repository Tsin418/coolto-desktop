<script setup lang="ts">
/** One line when followed companies have new jobs; it is gone once they were looked at. */
import { Building2, ChevronRight } from "@lucide/vue";
import { onBeforeUnmount, ref } from "vue";

import { openCompanyNews, readCompanyNews } from "../find-jobs/company-news";
import { desktopApi } from "../lib/desktop-api";

const emit = defineEmits<{ open: [] }>();
const count = ref(0);
onBeforeUnmount(readCompanyNews(desktopApi, (next) => { count.value = next; }));

function open(): void {
  openCompanyNews();
  emit("open");
}
</script>

<template>
  <button v-if="count" type="button" class="today-news" data-testid="today-company-news" @click="open">
    <Building2 :size="16" aria-hidden="true" />
    <span>{{ $tf('你关注的公司有 {count} 个新岗位', { count }) }}</span>
    <ChevronRight :size="16" aria-hidden="true" />
  </button>
</template>

<style scoped>
.today-news {
  width: 100%; display: flex; align-items: center; gap: 10px; margin-top: 10px; padding: 11px 20px;
  border-radius: 14px; background: var(--surface); color: var(--text); font-size: 13px; text-align: left;
}
.today-news:hover { background: var(--surface-hover); }
.today-news span { flex: 1; min-width: 0; }
@media (forced-colors: active) { .today-news { border: 1px solid; } }
</style>
