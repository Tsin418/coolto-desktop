<script setup lang="ts">
import { ChevronDown, ChevronUp, GitCompareArrows, RotateCcw } from "@lucide/vue";
import { computed, ref } from "vue";

import type { ExperienceRevision } from "@desktop/types";
import { experienceRevisionSourceLabel } from "../../../../experience/history-model";
import { stripMaterialMarkers } from "../../../../experience/material-content";
import { compareTexts } from "../../../../experience/text-comparison";
import { localeCode, translate } from "../i18n/locale";

const props = defineProps<{
  revision: ExperienceRevision;
  current?: boolean;
  currentContent: string;
  restoreDisabled?: string | undefined;
}>();
defineEmits<{ restore: [revision: ExperienceRevision] }>();
const expanded = ref(false);
const comparing = ref(false);
const content = computed(() => stripMaterialMarkers(props.revision.content));
const sameText = computed(() => content.value === stripMaterialMarkers(props.currentContent));
const parts = computed(() => comparing.value && !sameText.value
  ? compareTexts(content.value, stripMaterialMarkers(props.currentContent)) : []);

function formatDate(value: string): string {
  return new Date(value).toLocaleString(localeCode(), {
    year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}
</script>

<template>
  <article class="experience-revision-item" :class="{ current }">
    <header>
      <div>
        <strong v-if="current">{{ $t('当前版本') }}</strong>
        <time :datetime="revision.createdAt">{{ formatDate(revision.createdAt) }}</time>
        <span>{{ translate(experienceRevisionSourceLabel(revision.source)) }}</span>
      </div>
      <button
        v-if="!parts.length"
        type="button"
        class="experience-revision-expand"
        :aria-expanded="expanded"
        @click="expanded = !expanded"
      >
        {{ expanded ? $t('收起') : $t('展开') }}
        <ChevronUp v-if="expanded" :size="14" aria-hidden="true" />
        <ChevronDown v-else :size="14" aria-hidden="true" />
      </button>
    </header>
    <template v-if="parts.length">
      <p class="experience-revision-legend">
        <del>{{ $t('删除线') }}</del> {{ $t('只在这个旧版本里') }}
        <ins>{{ $t('下划线') }}</ins> {{ $t('只在当前正文里') }}
      </p>
      <p class="experience-revision-content expanded">
        <component
          :is="part.in === 'both' ? 'span' : part.in === 'earlier' ? 'del' : 'ins'"
          v-for="(part, index) in parts"
          :key="index"
        >{{ part.text }}</component>
      </p>
    </template>
    <p v-else class="experience-revision-content" :class="{ expanded }">{{ content }}</p>
    <footer v-if="!current">
      <button
        class="secondary-button icon-label"
        type="button"
        :disabled="Boolean(restoreDisabled)"
        :title="restoreDisabled"
        @click="$emit('restore', revision)"
      >
        <RotateCcw :size="14" :stroke-width="1.8" aria-hidden="true" />
        {{ restoreDisabled || $t('恢复为当前正文') }}
      </button>
      <button
        v-if="!sameText"
        class="secondary-button icon-label"
        type="button"
        :aria-pressed="comparing"
        @click="comparing = !comparing"
      >
        <GitCompareArrows :size="14" :stroke-width="1.8" aria-hidden="true" />
        {{ comparing ? $t('结束对比') : $t('与当前正文对比') }}
      </button>
    </footer>
  </article>
</template>
