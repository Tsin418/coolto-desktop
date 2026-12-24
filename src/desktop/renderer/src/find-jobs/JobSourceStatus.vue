<script setup lang="ts">
import { computed } from "vue";

import type { JobSearchResult, JobSourceReport } from "@desktop/types";
import { joinWords, translate, translateFormat } from "../i18n/locale";
import { sourceStateLabel } from "./found-job-labels";

const props = defineProps<{ result: JobSearchResult }>();
const source = defineModel<string>("source", { required: true });
defineEmits<{ open: [url: string] }>();

/** Several sources often have the same reason, which is said once. */
const troubled = computed(() => {
  const byReason = new Map<string, string[]>();
  for (const { state, message, name } of props.result.sources) {
    if (state !== "failed" && state !== "skipped") continue;
    byReason.set(message ?? "", [...byReason.get(message ?? "") ?? [], translate(name)]);
  }
  return [...byReason].map(([reason, names]) => ({ reason, names: joinWords(names) }));
});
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
    <div class="job-search-source-chips" role="group" :aria-label="$t('岗位来源')">
      <button v-for="item in result.sources" :key="item.id" type="button" :class="[item.state, { active: source === item.id }]"
        :aria-pressed="source === item.id" :disabled="!canPick(item)" :title="item.message ? $t(item.message) : undefined" @click="pick(item)">
        {{ $t(item.name) }}<span>{{ sourceStateLabel(item) }}</span>
      </button>
    </div>
    <p v-for="{ reason, names } in troubled" :key="reason" class="job-search-source-note">
      {{ $tf('{sources}：{reason}', { sources: names, reason: $t(reason) }) }}
    </p>
    <p v-if="chosen && hasMore(chosen)" class="job-search-source-note">
      {{ extent(chosen) }}
      <button type="button" class="repository-link-action" @click="$emit('open', chosen!.moreUrl!)">{{ $t('去网站看全部') }}</button>
    </p>
  </div>
</template>
