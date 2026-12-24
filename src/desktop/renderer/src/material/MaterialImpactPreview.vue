<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { computed } from "vue";

import type { MaterialDeleteImpact } from "@desktop/types/material";
import { useEscapeLayer } from "../composables/use-escape-layer";
import type { MaterialExperiences } from "./use-material-experiences";

const props = defineProps<{
  impact: MaterialDeleteImpact;
  experiences: MaterialExperiences;
  title: string;
  busy?: boolean;
}>();
const emit = defineEmits<{ cancel: []; confirm: [] }>();
// One entry for each link; an experience linked twice is named once.
const linkedIds = computed(() => [...new Set(props.impact.affectedExperiences.map((item) => item.experienceId))]);
useEscapeLayer(() => true, () => { if (!props.busy) emit("cancel"); }, { dialog: true });
</script>

<template>
  <section class="material-impact-preview" role="dialog" aria-modal="true" aria-labelledby="material-impact-title">
    <div class="material-section-heading"><AlertTriangle :size="17" aria-hidden="true" /><h2 id="material-impact-title">{{ $t('确认删除本地材料？') }}</h2></div>
    <p>{{ $tf('“{name}”会从这台电脑的「附件与材料」中删除，无法恢复。', { name: title }) }}</p>
    <template v-if="linkedIds.length">
      <p>{{ $t('它关联了这些经历，经历的文字会保留：') }}</p>
      <ul><li v-for="experienceId in linkedIds" :key="experienceId">{{ experiences.title(experienceId) }}</li></ul>
    </template>
    <p>{{ $t('删除不会修改已发布的简历、投递或历史记录。') }}</p>
    <div class="material-action-row">
      <button class="secondary-button" type="button" :disabled="busy" @click="emit('cancel')">{{ $t('取消') }}</button>
      <button class="primary-button" type="button" :disabled="busy" @click="emit('confirm')">{{ busy ? $t('正在删除…') : $t('确认删除') }}</button>
    </div>
  </section>
</template>

<style scoped>
.material-impact-preview { display: grid; gap: 12px; max-width: 480px; max-height: calc(100vh - 40px); overflow-y: auto; box-sizing: border-box; padding: 20px; border: 1px solid var(--border); border-radius: 14px; background: var(--bg); box-shadow: var(--shadow-menu); }
.material-section-heading, .material-action-row { display: flex; align-items: center; gap: 8px; }
.material-section-heading h2 { margin: 0; font-size: 15px; }
.material-impact-preview p { margin: 0; color: var(--muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.material-impact-preview ul { margin: 0; padding-left: 18px; color: var(--text-soft); font-size: 12px; }
.material-action-row { justify-content: flex-end; }
</style>
