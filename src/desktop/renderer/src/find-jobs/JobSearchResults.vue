<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type { FoundJobView, JobSearchQuery, JobSearchResult } from "@desktop/types";
import { COMPANY_SITE, FOLLOWED_SOURCES } from "../../../../job-search/types";
import DialogSelect from "../components/DialogSelect.vue";
import { translate, translateFormat } from "../i18n/locale";
import FilteredOut from "./FilteredOut.vue";
import FoundJobList from "./FoundJobList.vue";
import { PAY_STEPS, payCurrency } from "./found-job-pay";
import { apartFromPartial, type JobListFilter, type UpdatedWithin, type YearsAsked } from "./job-list-filter";
import SearchHelp from "./SearchHelp.vue";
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
defineEmits<{
  open: [job: FoundJobView]; pick: [id: string, on: boolean]; again: []; openPage: [url: string]; change: [query: Partial<JobSearchQuery>];
}>();
/** So few that the next thing to do is to search differently. */
const FEW = 5;
const yearsOptions = computed(() => [
  { value: "any", label: translate("不限经验") }, { value: "0", label: translate("经验不限的") },
  { value: "1", label: translate("要求 1 年以内") }, { value: "3", label: translate("要求 3 年以内") }, { value: "5", label: translate("要求 5 年以内") },
]);
const statesYears = computed(() => filter.value.years !== "any" || (props.result?.jobs ?? []).some((job) => job.years !== null));

const payOptions = computed(() => {
  const currency = filter.value.pay.split(":")[1] ? filter.value.pay.split(":")[0] as "CNY" | "HKD" : payCurrency(props.result?.jobs ?? []);
  if (!currency) return [];
  const label = currency === "HKD" ? "月薪港币 {amount} 以上" : "月薪 {amount} 元以上";
  return [{ value: "any", label: translate("不限薪资") }, ...PAY_STEPS[currency].map((amount) => ({
    value: `${currency}:${amount}`, label: translateFormat(label, { amount: amount.toLocaleString("en-US") }),
  }))];
});

const shown = ref(60);
const apart = computed(() => apartFromPartial(props.jobs));
const partialOpen = ref(false);
const partialShown = ref(60);
watch(() => JSON.stringify(props.result?.query), () => { shown.value = partialShown.value = 60; partialOpen.value = false; });
/** With no source read, "no job fits" would be untrue; the status above says what happened. */
const trouble = computed(() => sourceTrouble(props.result?.sources ?? []));
const unread = computed(() => trouble.value.allFailed);
/** How many are listed when every one of them was applied for already: nothing here is left to do. */
const allApplied = computed(() => props.jobs.length && props.jobs.every((job) => job.applied) ? props.jobs.length : 0);
const sourceName = computed(() => filter.value.source === FOLLOWED_SOURCES
  ? COMPANY_SITE : props.result?.sources.find(({ id }) => id === filter.value.source)?.name);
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
        <span role="status">{{ searching ? $tf('已找到 {count} 个，还在找…', { count: apart.listed.length }) : $tf('{count} 个岗位', { count: apart.listed.length }) }}</span>
        <button v-if="!searching" type="button" class="repository-link-action" @click="$emit('again')">{{ $t('重新搜索') }}</button>
        <DialogSelect :model-value="filter.updated" :options="updatedOptions" :aria-label="$t('更新时间')"
          @update:model-value="filter.updated = $event as UpdatedWithin" />
        <DialogSelect v-if="statesYears" class="job-search-years" :model-value="filter.years" :options="yearsOptions" :aria-label="$t('经验要求')"
          @update:model-value="filter.years = $event as YearsAsked" />
        <DialogSelect v-if="payOptions.length" class="job-search-pay" :model-value="filter.pay" :options="payOptions" :aria-label="$t('最低薪资')"
          @update:model-value="filter.pay = $event" />
        <label v-if="hidden"><input v-model="filter.dismissed" type="checkbox" />{{ $tf('显示不感兴趣的 {count} 个', { count: hidden }) }}</label>
      </div>
      <p v-if="!unread && filter.pay !== 'any'" class="job-search-pay-note">{{ $t('没写薪资或币种不同的岗位照样保留。') }}</p>
      <SearchHelp v-if="!searching && allApplied" :query="result.query" :elsewhere="result.elsewhere" :applied="allApplied"
        :failed="trouble.failed" @change="$emit('change', $event)" @again="$emit('again')" />
      <template v-if="jobs.length">
        <FoundJobList v-if="apart.listed.length" v-model:shown="shown" :jobs="apart.listed" :selected-id="selectedId" :picked="picked" :label="$t('搜索结果')"
          @open="$emit('open', $event)" @pick="(id, on) => $emit('pick', id, on)" />
        <template v-if="apart.partial.length">
          <button type="button" class="repository-link-action" :aria-expanded="partialOpen" @click="partialOpen = !partialOpen">
            {{ $tf('还有 {count} 个只对上部分关键词', { count: apart.partial.length }) }}</button>
          <FoundJobList v-if="partialOpen" v-model:shown="partialShown" :jobs="apart.partial" :selected-id="selectedId" :picked="picked"
            :label="$t('只对上部分关键词的岗位')" @open="$emit('open', $event)" @pick="(id, on) => $emit('pick', id, on)" />
        </template>
      </template>
      <FilteredOut v-else-if="!searching && !unread && result.jobs.length" v-model:filter="filter" :jobs="result.jobs" :source-name="sourceName" />
      <div v-else-if="!searching && !unread" class="job-search-empty">
        <strong>{{ $t('没有找到符合的岗位') }}</strong>
        <p v-if="!trouble.failed">{{ $tf('查到的来源里，没有和“{keyword}”对得上的岗位。', { keyword: result.query.keyword }) }}</p>
      </div>
      <SearchHelp v-if="!searching && !unread && !allApplied && result.jobs.length < FEW" :query="result.query" :elsewhere="result.elsewhere"
        :failed="trouble.failed" @change="$emit('change', $event)" @again="$emit('again')" />
    </template>
    <div v-else-if="searching" class="job-search-empty" role="status"><p>{{ $t('正在问各个公开的岗位来源…') }}</p></div>
    <div v-else-if="!error" class="job-search-empty">
      <strong>{{ $t('填上岗位和城市，点「搜索」') }}</strong>
      <p>{{ $t('由这台电脑直接去查公开的招聘页：不用模型，也不用先有简历。') }}</p>
    </div>
  </div>
</template>
