<script setup lang="ts">
import { Plus, X } from "@lucide/vue";
import { onMounted } from "vue";

import type { JobBoardView } from "@desktop/types";
import { joinWords, translateFormat } from "../i18n/locale";
import { isImeComposing } from "../lib/ime-keyboard";
import "./job-source-fields.css";
import type { useJobSources } from "./use-job-sources";

const props = defineProps<{ sources: ReturnType<typeof useJobSources> }>();
const { companies, offered, address, busy, error, full, add, remove } = props.sources;
onMounted(props.sources.load);

function facts(company: JobBoardView): string {
  return [
    company.open === null ? "" : translateFormat("在招 {count} 个", { count: company.open }),
    company.applyHosts.length ? translateFormat("在 {sites} 申请", { sites: joinWords(company.applyHosts) }) : "",
  ].filter(Boolean).join(" · ");
}
</script>

<template>
  <fieldset class="job-source-fields">
    <legend>{{ $t('去哪些公司的招聘页找') }}</legend>
    <ul v-if="companies.length">
      <li v-for="company in companies" :key="company.pageUrl">
        <div><strong>{{ $t(company.company) }}</strong><small>{{ facts(company) }}</small></div>
        <button class="icon-button" type="button" :aria-label="$tf('去掉 {company}', { company: $t(company.company) })" :title="$t('去掉')" @click="remove(company.pageUrl)">
          <X :size="14" aria-hidden="true" /></button>
      </li>
    </ul>
    <div v-if="!full" class="job-source-add">
      <input v-model="address" maxlength="2000" :placeholder="$t('粘贴公司招聘页的网址')" :aria-label="$t('公司招聘页的网址')"
        data-testid="job-source-address" @keydown.enter.prevent="isImeComposing($event) || add()" />
      <button class="secondary-button" type="button" :disabled="busy || !address.trim()" @click="add()">{{ busy ? $t('正在读取…') : $t('加上') }}</button>
    </div>
    <div v-if="!full && offered.length" class="job-source-offered" role="group" :aria-label="$t('关注的公司')">
      <span>{{ $t('关注的公司') }}</span>
      <button v-for="company in offered" :key="company.id" type="button" :disabled="busy" @click="add(company.pageUrl)">
        <Plus :size="11" aria-hidden="true" />{{ $t(company.company) }}</button>
    </div>
    <p v-if="error" class="form-error" role="alert">{{ $t(error) }}</p>
  </fieldset>
</template>
