<script setup lang="ts">
import { Search } from "@lucide/vue";
import { computed, ref } from "vue";

import type { FillPadView, FillPadWindowApi } from "../../../shared/types/fill-pad";
import PadItem from "./PadItem.vue";
import type { FillPad } from "./use-fill-pad";

const props = defineProps<{ view: FillPadView; api: FillPadWindowApi; pad: FillPad }>();
const search = ref("");
const listed = computed(() => {
  const wanted = search.value.trim().toLowerCase();
  return wanted ? props.view.answers.filter((item) => item.search.toLowerCase().includes(wanted)) : props.view.answers;
});
</script>

<template>
  <section class="pad-section" :aria-label="$t('常用回答')">
    <h2>{{ $t('常用回答') }}</h2>
    <label v-if="view.answers.length" class="pad-search">
      <Search :size="14" aria-hidden="true" />
      <input v-model="search" type="search" :placeholder="$t('搜索问题或回答')" :aria-label="$t('搜索常用回答')">
    </label>
    <ul v-if="listed.length" class="pad-list">
      <PadItem v-for="item in listed" :key="item.id" :item="item" :label="item.label" :pad="pad" />
    </ul>
    <p v-else-if="view.answers.length" class="pad-note" role="status">{{ $t('没有找到相关回答，换个词试试。') }}</p>
    <p v-else-if="!view.otherSiteAnswers" class="pad-missing">
      <span>{{ $t('还没有常用回答') }}</span>
      <button type="button" class="small-secondary-button" @click="api.showPage('answers')">{{ $t('去写') }}</button>
    </p>
    <p v-if="view.otherSiteAnswers" class="pad-note">{{ $tf('另有 {count} 条回答只用于别的网站，这里不列出。', { count: view.otherSiteAnswers }) }}</p>
  </section>
</template>
