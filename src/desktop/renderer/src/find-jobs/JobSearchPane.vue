<script setup lang="ts">
/** Searches open jobs and opens the searches of job sites. Saving and applying need no model. */
import { Building2, Search } from "@lucide/vue";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef } from "vue";

import type { FoundJobView, JobSearchQuery } from "@desktop/types";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import SegmentPillNav from "../components/SegmentPillNav.vue";
import { translateFormat } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { companiesWithNews, searchPlace as place } from "./company-news";
import FollowedCompanies from "./FollowedCompanies.vue";
import FoundJobDetail from "./FoundJobDetail.vue";
import JobSearchForm from "./JobSearchForm.vue";
import JobSearchResults from "./JobSearchResults.vue";
import JobSearchSites from "./JobSearchSites.vue";
import UnsavedJobsNote from "./UnsavedJobsNote.vue";
import "./job-search.css";
import "./followed-companies.css";
import { searchSaveRun } from "./save-run";
import { useAppliedJobs } from "./use-applied-jobs";
import { useFollowedCompanies } from "./use-followed-companies";
import { useFoundJobActions } from "./use-found-job-actions";
import { useJobSearch } from "./use-job-search";

const emit = defineEmits<{
  /** Jobs were saved; the list of saved jobs shows them. */
  saved: [jdIds: string[]];
  openJob: [jdId: string];
  apply: [jdId: string];
  applyMany: [jdIds: string[]];
  /** Opens the dialog that adds a job from a link or from pasted text. */
  addJob: [];
}>();

const search = useJobSearch(desktopApi);
const companies = useFollowedCompanies(desktopApi);
const actions = useFoundJobActions({
  api: desktopApi,
  patch: (ids, change) => { search.patch(ids, change); companies.patch(ids, change); },
  saved: (jdIds) => emit("saved", jdIds),
  apply: (jdId) => emit("apply", jdId),
  openInBrowser: (url) => openPresentedBrowser(desktopApi, { url }),
  run: searchSaveRun,
});
const { form, filter, myYears, result, sites, searching, error, jobs, hidden } = search;
const { state, address, filter: companyFilter, busy: companyBusy, error: companyError, removed, newCount } = companies;
const { selected, text, picked, count, busy, notice, progress, failures, batch } = actions;

const applied = useAppliedJobs(desktopApi);
/** The jobs of the batch that are still to be applied to. */
const toApply = computed(() => batch.value.length > 1 ? batch.value.filter((id) => !applied.value.has(id)) : []);

const view = ref(place.view);
const list = useTemplateRef<HTMLElement>("list");
const views = computed(() => [
  { key: "results", label: "搜索结果", icon: Search },
  { key: "companies", label: newCount.value ? translateFormat("关注的公司 · {count} 个新", { count: newCount.value }) : "关注的公司", icon: Building2 },
]);
/** The companies whose news brought the user here. */
let toRead: string[] = [];
onMounted(async () => {
  await Promise.allSettled([search.prepare(), companies.load()]);
  if (place.fromNews && state.value) {
    place.fromNews = false;
    toRead = companiesWithNews(state.value);
    await nextTick();
    list.value?.querySelector(".followed-company .found-job-new")?.scrollIntoView({ block: "nearest" });
  }
  const job = listed().find(({ id }) => id === place.jobId);
  if (!job || selected.value) return;
  void actions.open(job);
  await nextTick();
  list.value?.querySelector(".found-job-row.active")?.scrollIntoView({ block: "center" });
});
onBeforeUnmount(() => {
  Object.assign(place, { view: view.value, jobId: selected.value?.id });
  for (const id of toRead) void companies.seen(id);
});

function show(next: string): void {
  view.value = next === "companies" ? "companies" : "results";
  actions.clear();
}
function start(refresh = false): void {
  show("results");
  void actions.open(undefined);
  void search.search(refresh);
}
/** A search that answers "nothing here": the same words, with one condition changed. */
function searchInstead(change: Partial<JobSearchQuery>): void {
  Object.assign(form, change);
  start();
}
/** The click itself can end the typing, so the address is made again from what the form says now. */
async function openSite(id: string): Promise<void> {
  await search.loadSites();
  const site = sites.value.find((item) => item.id === id);
  if (site) await actions.openPage(site.url);
}
/** A narrow window shows either the list or the job, so the focus goes where the user is looking. */
async function openJob(job: FoundJobView | undefined): Promise<void> {
  const from = selected.value;
  void actions.open(job);
  await nextTick();
  const pane = list.value;
  if (job && pane && !pane.getClientRects().length) pane.parentElement?.querySelector<HTMLElement>(".found-job-back")?.focus();
  if (!job && from) pane?.querySelector<HTMLElement>(`[data-job="${CSS.escape(from.id)}"]`)?.focus();
}
function listed(): FoundJobView[] {
  return view.value === "results" ? result.value?.jobs ?? [] : state.value?.companies.flatMap((company) => company.jobs) ?? [];
}
/** Jobs a batch was cut off from, before this start of the app. */
const unsaved = computed(() => state.value?.unsaved ?? []);
function forgetUnsaved(): void {
  void desktopApi.jobSearch.keep({ jobIds: unsaved.value.map(({ id }) => id), keep: false });
}
function pickedJobs(): FoundJobView[] { return listed().filter(({ id }) => picked.value.has(id)); }
</script>

<template>
  <section class="job-search-pane" :class="{ 'detail-open': selected }" data-testid="job-search-pane">
    <div class="job-search-top">
      <JobSearchForm :model-value="form" :searching="searching" @search="start()" @changed="search.loadSites" @add-job="$emit('addJob')" />
      <JobSearchSites :sites="sites" :keyword="form.keyword" @open="openSite" />
    </div>
    <div class="job-search-body">
      <div ref="list" class="job-search-list-pane app-scrollbar">
        <SegmentPillNav class="job-search-views" :model-value="view" :items="views" layout-id="job-search-view-pill"
          :aria-label="$t('岗位列表')" @update:model-value="show" />
        <UnsavedJobsNote v-if="unsaved.length && !busy" :count="unsaved.length" :busy="busy"
          @resume="actions.save(unsaved)" @forget="forgetUnsaved" />
        <div v-if="progress" class="job-search-picked" role="group" :aria-label="$t('处理选中的岗位')">
          <span role="status" data-testid="save-progress">{{ $tf('已存 {done} / {total}', { done: progress.done, total: progress.total }) }}<template
            v-if="progress.failed"> · {{ $tf('{count} 个没存成', { count: progress.failed }) }}</template></span>
          <progress :value="progress.done + progress.failed" :max="progress.total" />
          <button class="small-secondary-button" type="button" :disabled="progress.stopping" data-testid="stop-saving" @click="actions.stop">
            {{ progress.stopping ? $t('正在停下…') : $t('停下') }}</button>
        </div>
        <div v-else-if="count" class="job-search-picked" role="group" :aria-label="$t('处理选中的岗位')">
          <span>{{ $tf('选中 {count} 个', { count }) }}</span>
          <button class="small-primary-button" type="button" :disabled="busy" data-testid="save-picked" @click="actions.save(pickedJobs())">
            {{ busy ? $t('正在保存…') : $t('存为岗位') }}</button>
          <button class="small-secondary-button" type="button" :disabled="busy" @click="actions.dismiss(pickedJobs(), true)">{{ $t('不感兴趣') }}</button>
          <button class="repository-link-action" type="button" @click="actions.clear">{{ $t('取消选择') }}</button>
        </div>
        <p v-if="notice" class="job-search-notice" :class="{ failed: notice.failed }" role="status">{{ $t(notice.text) }}</p>
        <button v-if="toApply.length && !busy" class="small-primary-button job-search-retry" type="button" data-testid="apply-batch"
          @click="$emit('applyMany', [...toApply])">{{ $tf('连续投递 {count} 个', { count: toApply.length }) }}</button>
        <div v-if="failures.length > 1 && !busy" class="job-search-failures" data-testid="save-failures">
          <ul class="app-scrollbar">
            <li v-for="{ job, message } in failures" :key="job.id"><strong>{{ job.title }}</strong> {{ $t(message) }}</li>
          </ul>
        </div>
        <button v-if="failures.length && !busy" class="small-secondary-button job-search-retry" type="button" @click="actions.retry">
          {{ $tf('重试没存成的 {count} 个', { count: failures.length }) }}</button>
        <JobSearchResults v-if="view === 'results'" :result="result" :jobs="jobs" :hidden="hidden" :filter="filter" :searching="searching"
          :error="error" :selected-id="selected?.id" :picked="picked" @open="openJob" @pick="actions.pick" @again="start(true)" @open-page="actions.openPage"
          @change="searchInstead" />
        <FollowedCompanies v-else v-model:address="address" :filter="companyFilter" :state="state" :busy="companyBusy" :error="companyError"
          :removed="removed" :selected-id="selected?.id" :picked="picked" @follow="companies.follow($event, form)" @unfollow="companies.unfollow" @restore="companies.restore"
          @check="companies.check" @seen="companies.seen" @watch="companies.setWatch" @apply-filter="companies.applyFilter"
          @open="openJob" @pick="actions.pick" @open-page="actions.openPage" />
      </div>
      <div class="job-search-detail-pane">
        <FoundJobDetail v-if="selected" :key="selected.id" :job="selected" :text="text" :busy="busy" :my-years="myYears" @back="openJob(undefined)"
          @save="actions.save([selected!])" @apply="actions.apply(selected!)" @open-saved="$emit('openJob', $event)"
          @open-page="actions.openPage" @dismiss="actions.dismiss([selected!], $event)" @again="actions.open(selected)" />
        <p v-else class="job-search-detail-empty">{{ $t('选一个岗位，在这里看内容。') }}</p>
      </div>
    </div>
  </section>
</template>
