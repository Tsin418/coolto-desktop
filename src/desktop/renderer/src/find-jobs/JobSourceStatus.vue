<script setup lang="ts">
import { computed } from "vue";

import type { JobSearchResult, JobSourceReport } from "@desktop/types";
import { joinWords, translate } from "../i18n/locale";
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
/** Also one without a fitting job, when its own site has more to look at. */
function canPick({ kept, total, moreUrl }: JobSourceReport): boolean { return Boolean(kept || (total && moreUrl)); }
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
    <p v-if="chosen?.total && chosen.total > chosen.kept" class="job-search-source-note">
      {{ $tf('{source} 上共 {count} 个结果，这里只列出符合条件的', { source: $t(chosen.name), count: chosen.total }) }}
      <button v-if="chosen.moreUrl" type="button" class="repository-link-action" @click="$emit('open', chosen.moreUrl)">{{ $t('去网站看全部') }}</button>
    </p>
  </div>
</template>
