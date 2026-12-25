<script setup lang="ts">
import { ChevronDown } from "@lucide/vue";
import { computed, ref } from "vue";

import type { ApplicationRecord, ApplicationStatusEvent, InterviewRound, Reminder } from "@desktop/types";
import {
  applicationStats, MIN_FOR_RATE, rate, type ApplicationGroup,
} from "../../../../tracker/application-stats";
import { translate } from "../i18n/locale";
import { deliveryLabel } from "../tracker/application-labels";
import { trackerNow } from "../tracker/tracker-clock";

const props = defineProps<{
  applications: ApplicationRecord[];
  events: ApplicationStatusEvent[];
  interviews: InterviewRound[];
  reminders: Reminder[];
}>();

const open = ref(false);
const stats = computed(() =>
  applicationStats(props.applications, props.events, props.interviews, trackerNow.value, props.reminders));
const summary = computed(() => {
  const { total, thisWeek, heardThisWeek, replied, interviewed, offers } = stats.value;
  return [
    { label: "本周投递", value: String(thisWeek) },
    { label: "本周回音", value: String(heardThisWeek) },
    { label: "累计", value: String(total) },
    share("回复", "回复率", replied, total),
    share("面试", "面试率", interviewed, total),
    { label: "Offer", value: String(offers) },
  ];
});
const funnel = computed(() => {
  const { total, replied, interviewed, offers, funnel: { tested } } = stats.value;
  return [["投递", total], ["有回音", replied], ["笔试", tested], ["面试", interviewed], ["Offer", offers]] as const;
});
const refused = computed(() => {
  const { resume, test, interview } = stats.value.funnel.refusedAfter;
  return [["简历阶段", resume], ["笔试之后", test], ["面试之后", interview]].filter(([, count]) => count);
});
const tables = computed(() => [
  { title: "按渠道", rows: stats.value.channels, name: channelName },
  { title: "按简历", rows: stats.value.resumes, name: resumeName },
]);

/** Few applications make a share meaningless, so they give the plain number. */
function share(count: string, percent: string, part: number, total: number) {
  const value = rate(part, total);
  return value === null ? { label: count, value: String(part) } : { label: percent, value: `${value}%` };
}
function cells(row: ApplicationGroup) {
  return [row.replied, row.interviewed].map((count) => ({ count, percent: rate(count, row.total) }));
}
function channelName(group: ApplicationGroup): string {
  return group.site ? translate(group.site) : deliveryLabel(group.method ?? "other");
}
function resumeName(group: ApplicationGroup): string {
  return group.resume === null ? translate("没有用到简历") : group.resume || translate("未命名简历");
}
</script>

<template>
  <section v-if="stats.total" class="tracker-stats" :aria-label="$t('投递统计')">
    <button class="tracker-stats-summary" type="button" :aria-expanded="open" @click="open = !open">
      <span v-for="item in summary" :key="item.label">{{ $t(item.label) }} <b>{{ item.value }}</b></span>
      <ChevronDown :size="14" :class="{ open }" aria-hidden="true" />
    </button>
    <div v-if="open" class="tracker-stats-tables app-scrollbar">
      <div class="tracker-funnel">
        <ol :aria-label="$t('求职漏斗')">
          <li v-for="[label, count] in funnel" :key="label">{{ $t(label) }} <b>{{ count }}</b></li>
        </ol>
        <span v-if="refused.length">{{ $t('被拒') }} <b>{{ stats.rejected }}</b>{{ $t('：') }}<span
          v-for="[label, count] in refused" :key="label" class="tracker-refused">{{ $t(String(label)) }} {{ count }}</span></span>
      </div>
      <table v-for="table in tables" :key="table.title">
        <thead>
          <tr>
            <th scope="col">{{ $t(table.title) }}</th>
            <th scope="col">{{ $t('投递') }}</th><th scope="col">{{ $t('回复') }}</th>
            <th scope="col">{{ $t('面试') }}</th><th scope="col">Offer</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in table.rows" :key="row.key">
            <th scope="row" :title="table.name(row)">{{ table.name(row) }}</th>
            <td>{{ row.total }}</td>
            <td v-for="(cell, index) in cells(row)" :key="index">{{ cell.count }}<small v-if="cell.percent !== null">{{ cell.percent }}%</small></td>
            <td>{{ row.offers }}</td>
          </tr>
        </tbody>
      </table>
      <p>{{ $tf('回复包含被拒绝；少于 {count} 条时只给数量。只在这台电脑上计算。', { count: MIN_FOR_RATE }) }}</p>
    </div>
  </section>
</template>
