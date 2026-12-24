<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type { FoundJobView, JobSearchResult } from "@desktop/types";
import DialogSelect from "../components/DialogSelect.vue";
import { translate } from "../i18n/locale";
import FoundJobList from "./FoundJobList.vue";
import type { JobListFilter, UpdatedWithin } from "./job-list-filter";
import JobSourceStatus from "./JobSourceStatus.vue";
import { sourceTrouble } from "./source-trouble";

const filter = defineModel<JobListFilter>("filter", { required: true });
const props = defineProps<{
  result: JobSearchResult | undefined;
  jobs: readonly FoundJobView[];
  hidden: number;
  searching: boolean;
  error: string | undefined;
  selectedId: string | undefined;
  picked: ReadonlySet<string>;
}>();
defineEmits<{ open: [job: FoundJobView]; pick: [id: string, on: boolean]; again: []; openPage: [url: string] }>();

const shown = ref(60);
watch(() => JSON.stringify(props.result?.query), () => { shown.value = 60; });
/** With no source read, "no job fits" would be untrue; the status above says what happened. */
const unread = computed(() => sourceTrouble(props.result?.sources ?? []).allFailed);
const updatedOptions = computed(() => [
  { value: "any", label: translate("不限更新时间") }, { value: "7", label: translate("7 天内更新") }, { value: "30", label: translate("30 天内更新") },
]);
</script>

<template>
  <div class="job-search-results" :aria-busy="searching">
    <p v-if="error" class="form-error" role="alert">{{ $t(error) }}</p>
    <template v-if="result">
      <JobSourceStatus v-model:source="filter.source" :result="result" @open="$emit('openPage', $event)" @again="$emit('again')" />
      <div v-if="!unread" class="job-search-tools">
        <span role="status">{{ searching ? $tf('已找到 {count} 个，还在找…', { count: jobs.length }) : $tf('{count} 个岗位', { count: jobs.length }) }}</span>
        <button v-if="!searching" type="button" class="repository-link-action" @click="$emit('again')">{{ $t('重新搜索') }}</button>
        <DialogSelect :model-value="filter.updated" :options="updatedOptions" :aria-label="$t('更新时间')"
          @update:model-value="filter.updated = $event as UpdatedWithin" />
        <label v-if="hidden"><input v-model="filter.dismissed" type="checkbox" />{{ $tf('显示不感兴趣的 {count} 个', { count: hidden }) }}</label>
      </div>
      <FoundJobList v-if="jobs.length" v-model:shown="shown" :jobs="jobs" :selected-id="selectedId" :picked="picked" :label="$t('搜索结果')"
        @open="$emit('open', $event)" @pick="(id, on) => $emit('pick', id, on)" />
      <div v-else-if="!searching && !unread" class="job-search-empty">
        <strong>{{ $t('没有找到符合的岗位') }}</strong>
        <p>{{ $t('换个说法、去掉城市再试，或者用上面的招聘网站搜。') }}</p>
      </div>
    </template>
    <div v-else-if="searching" class="job-search-empty" role="status"><p>{{ $t('正在问各个公开的岗位来源…') }}</p></div>
    <div v-else-if="!error" class="job-search-empty">
      <strong>{{ $t('填上岗位和城市，点「搜索」') }}</strong>
      <p>{{ $t('由这台电脑直接去查公开的招聘页：不用模型，也不用先有简历。') }}</p>
    </div>
  </div>
</template>
