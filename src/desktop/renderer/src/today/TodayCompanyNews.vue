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
