<script setup lang="ts">
import { Check, Plus } from "@lucide/vue";
import { computed } from "vue";

import type { KnownCompanyView } from "@desktop/types";
import { localeCode } from "../i18n/locale";
import { overseasFirst } from "./overseas-first";

const props = defineProps<{ companies: readonly KnownCompanyView[]; checkedOn: string; busy: boolean; open: boolean }>();
defineEmits<{ follow: [address: string] }>();

const GROUPS = [
  { place: "china", label: "内地有岗位" }, { place: "hongkong", label: "香港有岗位" }, { place: "overseas", label: "海外为主" },
] as const;
const groups = computed(() => overseasFirst(GROUPS, ({ place }) => place === "overseas")
  .map(({ place, label }) => ({ place, label, companies: props.companies.filter(({ hiresIn }) => hiresIn === place) }))
  .filter(({ companies }) => companies.length));
const date = computed(() => new Date(`${props.checkedOn}T00:00:00`).toLocaleDateString(localeCode()));
</script>

<template>
  <details class="known-companies" :open="open">
    <summary>{{ $t('不知道网址？从这些公司里挑') }}</summary>
    <div v-for="group in groups" :key="group.place" class="known-company-group" role="group" :aria-label="$t(group.label)">
      <span>{{ $t(group.label) }}</span>
      <button v-for="company in group.companies" :key="company.pageUrl" type="button" :disabled="busy || company.followed"
        :title="company.followed ? $t('已关注') : $t('关注')" @click="$emit('follow', company.pageUrl)">
        <component :is="company.followed ? Check : Plus" :size="11" aria-hidden="true" />{{ $t(company.name) }}
      </button>
    </div>
    <p>{{ $tf('这些公司的招聘页在 {date} 实际读过。', { date }) }}</p>
  </details>
</template>
