<script setup lang="ts">
/** What to try when a search finds little: one click for each, and where else to look. */
import { computed } from "vue";

import type { JobKind, JobSearchQuery } from "@desktop/types";
import { jobKindLabels } from "./found-job-labels";

const props = defineProps<{ query: JobSearchQuery; elsewhere: number }>();
defineEmits<{ change: [query: Partial<JobSearchQuery>] }>();

const others = computed(() => (Object.keys(jobKindLabels) as JobKind[]).filter((kind) => kind !== props.query.kind));
</script>

<template>
  <div class="job-search-help" data-testid="search-help">
    <p v-if="elsewhere">{{ $tf('读到的岗位里，还有 {count} 个在别的城市。', { count: elsewhere }) }}</p>
    <p>{{ $t('结果少时：关键词短一点，换个城市或类型，或者点上面的招聘网站接着搜。') }}</p>
    <div>
      <button v-if="query.city" class="small-secondary-button" type="button" @click="$emit('change', { city: '' })">{{ $t('不限城市再搜') }}</button>
      <button v-for="kind in others" :key="kind" class="small-secondary-button" type="button" @click="$emit('change', { kind })">
        {{ $tf('改搜{kind}', { kind: $t(jobKindLabels[kind]) }) }}
      </button>
    </div>
  </div>
</template>
