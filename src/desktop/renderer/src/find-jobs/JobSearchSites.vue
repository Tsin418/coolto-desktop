<script setup lang="ts">
import { ExternalLink } from "@lucide/vue";

import { computed } from "vue";

import type { JobSiteLink } from "@desktop/types";
import { overseasFirst } from "./overseas-first";

const props = defineProps<{ sites: readonly JobSiteLink[]; keyword: string }>();
const OVERSEAS: readonly string[] = ["linkedin", "indeed", "jobsdb"];
const ordered = computed(() => overseasFirst(props.sites, ({ id }) => OVERSEAS.includes(id)));
defineEmits<{ open: [siteId: string] }>();
</script>

<template>
  <div v-if="sites.length" class="job-search-sites" role="group" :aria-label="$t('去招聘网站搜')">
    <span class="job-search-sites-label">{{ $t('去招聘网站搜') }}</span>
    <button v-for="site in ordered" :key="site.id" type="button" :disabled="!keyword.trim()"
      :title="site.cityFilled ? $tf('在内置浏览器里打开 {site}，已带上关键词和城市', { site: $t(site.name) }) : $tf('在内置浏览器里打开 {site}，已带上关键词，城市要在页面上选', { site: $t(site.name) })"
      :data-testid="`job-site-${site.id}`" @click="$emit('open', site.id)">
      {{ $t(site.name) }}<ExternalLink :size="11" aria-hidden="true" />
    </button>
    <span v-if="!keyword.trim()" class="job-search-sites-first">{{ $t('先填岗位关键词') }}</span>
    <span v-else class="job-search-sites-hint">{{ $t('看到合适的点「收下岗位」') }}</span>
  </div>
</template>
