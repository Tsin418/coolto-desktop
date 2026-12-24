<script setup lang="ts">
import { computed } from "vue";

import type { JobSearchResult, JobSourceReport } from "@desktop/types";
import { sourceStateLabel } from "./found-job-labels";

const props = defineProps<{ result: JobSearchResult; searching: boolean }>();
const source = defineModel<string>("source", { required: true });
defineEmits<{ open: [url: string]; again: [] }>();

const troubled = computed(() => props.result.sources.filter(({ state }) => state === "failed" || state === "skipped"));
const chosen = computed(() => props.result.sources.find(({ id }) => id === source.value));
function pick({ id, kept }: JobSourceReport): void {
  if (kept) source.value = source.value === id ? "" : id;
}
</script>

<template>
  <div class="job-search-sources">
    <div class="job-search-source-chips" role="group" :aria-label="$t('岗位来源')">
      <button v-for="item in result.sources" :key="item.id" type="button" :class="[item.state, { active: source === item.id }]"
        :aria-pressed="source === item.id" :disabled="!item.kept" :title="item.message ? $t(item.message) : undefined" @click="pick(item)">
        {{ $t(item.name) }}<span>{{ sourceStateLabel(item) }}</span>
      </button>
    </div>
    <p v-for="item in troubled" :key="item.id" class="job-search-source-note">
      {{ $t(item.name) }}：{{ $t(item.message ?? '') }}
    </p>
    <p v-if="chosen?.total && chosen.total > chosen.kept" class="job-search-source-note">
      {{ $tf('{source} 上共 {count} 个结果，这里只列出符合条件的', { source: $t(chosen.name), count: chosen.total }) }}
      <button v-if="chosen.moreUrl" type="button" class="repository-link-action" @click="$emit('open', chosen.moreUrl)">{{ $t('去网站看全部') }}</button>
    </p>
    <button v-if="!searching && result.done" type="button" class="repository-link-action" @click="$emit('again')">{{ $t('重新搜索') }}</button>
  </div>
</template>
