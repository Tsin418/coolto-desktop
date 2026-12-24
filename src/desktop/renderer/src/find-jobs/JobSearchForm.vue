<script setup lang="ts">
import { MapPin, Plus, Search } from "@lucide/vue";

import type { JobKind, JobSearchQuery } from "@desktop/types";
import { jobKindLabels } from "./found-job-labels";

const form = defineModel<JobSearchQuery>({ required: true });
defineProps<{ searching: boolean }>();
defineEmits<{ search: []; changed: []; addJob: [] }>();

const kinds = Object.keys(jobKindLabels) as JobKind[];
</script>

<template>
  <form class="job-search-form" role="search" @submit.prevent="$emit('search')">
    <label class="job-search-field keyword">
      <Search :size="15" aria-hidden="true" />
      <input v-model="form.keyword" maxlength="100" :placeholder="$t('岗位或关键词，如 产品经理')" :aria-label="$t('岗位或关键词')"
        data-testid="job-search-keyword" @change="$emit('changed')" />
    </label>
    <label class="job-search-field city">
      <MapPin :size="15" aria-hidden="true" />
      <input v-model="form.city" maxlength="100" :placeholder="$t('城市，可留空')" :aria-label="$t('城市，可留空')"
        data-testid="job-search-city" @change="$emit('changed')" />
    </label>
    <div class="job-search-kinds" role="radiogroup" :aria-label="$t('岗位类型')">
      <label v-for="kind in kinds" :key="kind" :class="{ active: form.kind === kind }">
        <input v-model="form.kind" type="radio" name="job-search-kind" :value="kind" @change="$emit('changed')" />{{ $t(jobKindLabels[kind]) }}
      </label>
    </div>
    <button class="primary-button" type="submit" :aria-busy="searching" data-testid="job-search-submit">
      {{ searching ? $t('正在搜索…') : $t('搜索') }}
    </button>
    <button class="secondary-button icon-label job-search-add" type="button" @click="$emit('addJob')">
      <Plus :size="14" aria-hidden="true" />{{ $t('添加岗位') }}
    </button>
  </form>
</template>
