<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed } from "vue";

import { DATE_STYLES, formatDate } from "../../../../fill-pad/date-styles";
import type { FillPadSection, FillPadWindowApi } from "../../../shared/types/fill-pad";
import { joinWords, translate, translateFormat } from "../i18n/locale";
import PadAnswers from "./PadAnswers.vue";
import PadItem from "./PadItem.vue";
import PadJob from "./PadJob.vue";
import PadRecord from "./PadRecord.vue";
import { useFillPad } from "./use-fill-pad";

const props = defineProps<{ api: FillPadWindowApi }>();
const pad = useFillPad(props.api);
const { dateStyle, error, pickDateStyle, said, view } = pad;
const mac = props.api.platform === "darwin";
const dated = computed(() => view.value?.sections.some(({ groups }) => groups.some(({ items }) => items.some((item) => item.date))));
const missingText = ({ missing }: FillPadSection): string => missing?.fields
  ? translateFormat(missing.text, { fields: joinWords(missing.fields.map((field) => translate(field))) })
  : translate(missing?.text ?? "");
</script>

<template>
  <div class="pad" :class="{ 'pad-mac': mac }">
    <header class="pad-header window-drag">
      <h1>{{ $t('填表小窗') }}</h1>
      <label v-if="dated" class="pad-dates no-drag">
        <span>{{ $t('日期写法') }}</span>
        <select :value="dateStyle" :aria-label="$t('日期写法')" @change="pickDateStyle(($event.target as HTMLSelectElement).value)">
          <option v-for="style in DATE_STYLES" :key="style" :value="style">{{ formatDate('2022-09', style) }}</option>
        </select>
      </label>
      <button v-if="!mac" type="button" class="icon-button no-drag pad-close" :aria-label="$t('关闭')" :title="$t('关闭')" @click="api.close()">
        <X :size="15" aria-hidden="true" />
      </button>
    </header>
    <p v-if="error" class="pad-error" role="alert">{{ $t(error) }}</p>
    <main class="pad-scroll app-scrollbar">
      <p v-if="!view && !error" class="pad-note" role="status">{{ $t('正在读取…') }}</p>
      <template v-if="view">
        <PadJob v-if="view.job" :job="view.job" :api="api" :pad="pad" />
        <section v-for="section in view.sections" :key="section.id" class="pad-section" :aria-label="$t(section.title)">
          <h2>{{ $t(section.title) }}</h2>
          <div v-for="group in section.groups" :key="group.id" class="pad-group" role="group" :aria-label="group.title || $t(section.title)">
            <h3 v-if="group.title">{{ group.title }}</h3>
            <ul class="pad-list">
              <PadItem v-for="item in group.items" :key="item.id" :item="item" :label="$t(item.label)" :pad="pad" />
            </ul>
          </div>
          <p v-if="section.missing" class="pad-missing">
            <span>{{ missingText(section) }}</span>
            <button type="button" class="small-secondary-button" @click="api.showPage(section.missing.page)">{{ $t('去补') }}</button>
          </p>
        </section>
        <PadAnswers :view="view" :api="api" :pad="pad" />
      </template>
    </main>
    <PadRecord v-if="view" :view="view" :api="api" :pad="pad" />
    <p class="pad-said" role="status" aria-live="polite">{{ said }}</p>
  </div>
</template>
