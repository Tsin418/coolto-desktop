<script setup lang="ts">
/** The search found jobs and the list is empty: which condition did it, and one click to undo that one. */
import { computed } from "vue";

import type { FoundJobView } from "@desktop/types";
import { joinWords, translate } from "../i18n/locale";
import { clearConditions, type JobListFilter, type Narrowing, whyNoneShown } from "./job-list-filter";

const filter = defineModel<JobListFilter>("filter", { required: true });
const props = defineProps<{ jobs: readonly FoundJobView[]; sourceName?: string | undefined }>();

const NAMES: Record<Narrowing, string> = { updated: "更新时间", years: "经验要求", pay: "最低薪资", source: "岗位来源" };
const why = computed(() => whyNoneShown(props.jobs, filter.value, props.sourceName));
const onlyPay = computed(() => why.value.conditions.length === 1 && why.value.conditions[0] === "pay");
const names = computed(() => joinWords(why.value.conditions.map((key) => translate(NAMES[key]))));
</script>

<template>
  <div class="job-search-empty" data-testid="filtered-out">
    <template v-if="why.putAway">
      <strong>{{ $tf('找到的 {count} 个岗位你都标了「不感兴趣」', { count: jobs.length }) }}</strong>
      <button class="small-secondary-button" type="button" @click="filter.dismissed = true">{{ $t('显示出来') }}</button>
    </template>
    <template v-else>
      <strong v-if="onlyPay">{{ $tf('找到的 {count} 个岗位都低于你选的最低薪资', { count: jobs.length }) }}</strong>
      <strong v-else>{{ $tf('找到的 {count} 个岗位都被这些条件筛掉了：{conditions}', { count: jobs.length, conditions: names }) }}</strong>
      <button class="small-secondary-button" type="button" @click="clearConditions(filter, why.conditions)">
        {{ onlyPay ? $t('不限薪资') : $t('去掉这些条件') }}</button>
    </template>
  </div>
</template>
