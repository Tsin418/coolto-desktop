<script setup lang="ts">
import { ChevronDown } from "@lucide/vue";
import { computed, ref, useId, watch } from "vue";

import type { JobSearchResult, JobSourceReport } from "@desktop/types";
import { COMPANY_SITE, FOLLOWED_SOURCES } from "../../../../job-search/types";
import { joinWords, translate, translateFormat } from "../i18n/locale";
import { sourceStateLabel } from "./found-job-labels";
import { companyReading, sourceTrouble } from "./source-trouble";

const props = defineProps<{ result: JobSearchResult }>();
const source = defineModel<string>("source", { required: true });
defineEmits<{ open: [url: string]; again: [] }>();
const detailsId = useId();

const trouble = computed(() => sourceTrouble(props.result.sources));
/** The followed companies are one chip, however many there are; their names are on a line of their own. */
const companies = computed(() => companyReading(props.result.sources));
const companyJobs = computed(() =>
  props.result.jobs.filter((job) => job.sourceName === COMPANY_SITE || job.alsoOn.includes(COMPANY_SITE)).length);
/** A few names, so that thirty companies do not push the jobs off the page. */
const NAMED = 6;
const few = (names: string[]) => names.length > NAMED
  ? translateFormat("{names} 等 {count} 家", { names: joinWords(names.slice(0, NAMED)), count: names.length }) : joinWords(names);
const open = ref(false);
/** Another search is another story; more news about the same one leaves it as the user had it. */
watch(() => JSON.stringify(props.result.query), () => { open.value = false; });
const chosen = computed(() => props.result.sources.find(({ id }) => id === source.value));
/** Its own site has more to look at, or does not say how much it has. */
const hasMore = ({ state, kept, total, moreUrl }: JobSourceReport) => state === "done" && Boolean(moreUrl) && (total === null || total > kept);
const canPick = (item: JobSourceReport) => item.kept > 0 || hasMore(item);
/** Some sites hand out only their first results, and a fitting job may be among the others. */
function extent({ name, read, total }: JobSourceReport): string {
  const [source, count] = [translate(name), total ?? 0];
  return count > read ? translateFormat("{source} 上共 {count} 个结果，这次只看了前 {read} 个", { source, count, read })
    : translateFormat("{source} 的结果里，这里只列出符合条件的", { source });
}
function pick({ id }: JobSourceReport): void { source.value = source.value === id ? "" : id; }
</script>

<template>
  <div class="job-search-sources">
    <div v-if="!trouble.allFailed" class="job-search-source-chips" role="group" :aria-label="$t('岗位来源')">
      <button v-for="item in trouble.shown.filter(({ followed }) => !followed)" :key="item.id" type="button" :class="[item.state, { active: source === item.id }]"
        :aria-pressed="source === item.id" :disabled="!canPick(item)" @click="pick(item)">
        {{ $t(item.name) }}<span>{{ sourceStateLabel(item) }}</span>
      </button>
      <button v-if="companies" type="button" :class="{ active: source === FOLLOWED_SOURCES }" :aria-pressed="source === FOLLOWED_SOURCES"
        :disabled="!companyJobs" data-testid="source-followed" @click="source = source === FOLLOWED_SOURCES ? '' : FOLLOWED_SOURCES">
        {{ $t('关注的公司') }}<span>{{ companies.reading.length ? $t('正在找…') : companyJobs }}</span>
      </button>
      <button v-if="trouble.reasons.length" type="button" class="job-search-source-toggle" :class="{ failed: trouble.failed }"
        :aria-expanded="open" :aria-controls="detailsId" data-testid="source-trouble" @click="open = !open">
        {{ trouble.failed ? $tf('{total} 个来源里 {count} 个没读到', { total: result.sources.length, count: trouble.failed })
          : $tf('{count} 个来源没有搜', { count: trouble.skipped }) }}<ChevronDown :size="12" aria-hidden="true" />
      </button>
    </div>
    <p v-if="companies?.searched.length" class="job-search-source-note" data-testid="companies-searched">
      {{ $tf('关注的公司里搜了：{names}', { names: few(companies.searched) }) }}</p>
    <p v-if="companies?.reading.length" class="job-search-source-note" role="status">{{ $tf('还在读：{names}', { names: few(companies.reading) }) }}</p>
    <div v-if="trouble.allFailed || (open && trouble.reasons.length)" :id="detailsId" class="job-search-source-details">
      <p v-if="trouble.allFailed" class="job-search-source-none" role="alert">{{ $tf('{count} 个来源都没读到', { count: trouble.failed }) }}</p>
      <p v-for="{ reason, names } in trouble.reasons" :key="reason" class="job-search-source-note">
        {{ $tf('{sources}：{reason}', { sources: names, reason: $t(reason) }) }}
      </p>
      <p v-if="trouble.allFailed" class="job-search-source-note">{{ $t('检查网络后点「重试」；也可以用上面的招聘网站搜。') }}</p>
      <button v-if="trouble.failed" type="button" class="small-secondary-button" data-testid="source-retry" :disabled="!result.done" @click="$emit('again')">
        {{ $t('重试') }}</button>
    </div>
    <p v-if="chosen && hasMore(chosen)" class="job-search-source-note">
      {{ extent(chosen) }}
      <button type="button" class="repository-link-action" @click="$emit('open', chosen!.moreUrl!)">{{ $t('去网站看全部') }}</button>
    </p>
  </div>
</template>
