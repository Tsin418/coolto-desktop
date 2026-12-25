<script setup lang="ts">
import { ExternalLink, RefreshCw, X } from "@lucide/vue";
import { computed, ref } from "vue";

import type { FollowedCompanyView, FoundJobView } from "@desktop/types";
import { localeCode, translate, translateFormat } from "../i18n/locale";
import FoundJobList from "./FoundJobList.vue";

const props = defineProps<{ company: FollowedCompanyView; busy: boolean; locked: boolean; selectedId: string | undefined; picked: ReadonlySet<string> }>();
defineEmits<{ check: []; unfollow: []; seen: []; openPage: []; open: [job: FoundJobView]; pick: [id: string, on: boolean] }>();

/** Ours is written in both languages. */
const name = computed(() => translate(props.company.company));
const FIRST = 5;
const shown = ref(FIRST);
const jobs = computed(() => props.company.jobs.filter((job) => !job.dismissed)
  .sort((left, right) => Number(right.isNew) - Number(left.isNew)));
const facts = computed(() => {
  if (!props.company.checkedAt) return translate("还没查看");
  return [
    props.company.open === null ? "" : translateFormat("在招 {count} 个", { count: props.company.open }),
    props.company.fitting > props.company.jobs.length
      ? translateFormat("符合 {count} 个，列出 {shown} 个", { count: props.company.fitting, shown: jobs.value.length })
      : translateFormat("符合 {count} 个", { count: jobs.value.length }),
    translateFormat("{time} 看过", { time: new Date(props.company.checkedAt)
      .toLocaleString(localeCode(), { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) }),
  ].filter(Boolean).join(" · ");
});
</script>

<template>
  <section class="followed-company" :aria-label="name">
    <header>
      <div>
        <h3>{{ name }}<span v-if="company.newCount" class="found-job-new">{{ $tf('{count} 个新', { count: company.newCount }) }}</span></h3>
        <small>{{ facts }}</small>
      </div>
      <button v-if="company.newCount" class="repository-link-action" type="button" @click="$emit('seen')">{{ $t('标为看过') }}</button>
      <button class="icon-button" type="button" :disabled="locked" :aria-label="$tf('检查 {company}', { company: name })" :title="$t('现在检查')" @click="$emit('check')">
        <RefreshCw :size="14" :class="{ spin: busy }" aria-hidden="true" /></button>
      <button class="icon-button" type="button" :aria-label="$tf('打开 {company} 的招聘页', { company: name })" :title="$tf('打开 {company} 的招聘页', { company: name })" @click="$emit('openPage')">
        <ExternalLink :size="14" aria-hidden="true" /></button>
      <button class="icon-button" type="button" :aria-label="$tf('取消关注 {company}', { company: name })" :title="$t('取消关注')" @click="$emit('unfollow')">
        <X :size="14" aria-hidden="true" /></button>
    </header>
    <p v-if="company.problem" class="job-search-source-note" role="alert">{{ $tf('这次没读到：{reason}', { reason: $t(company.problem) }) }}</p>
    <FoundJobList v-if="jobs.length" v-model:shown="shown" :jobs="jobs" :selected-id="selectedId" :picked="picked" hide-company
      :label="$tf('{company} 的岗位', { company: name })" @open="$emit('open', $event)" @pick="(id, on) => $emit('pick', id, on)" />
    <p v-else-if="!company.problem && company.checkedAt" class="job-search-source-note">{{ $t('没有符合「只看」条件的岗位') }}</p>
  </section>
</template>
