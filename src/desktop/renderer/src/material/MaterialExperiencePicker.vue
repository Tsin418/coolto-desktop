<script setup lang="ts">
import { computed, ref } from "vue";

import type { ExperienceSummary } from "@desktop/types";
import { experienceSubtitle } from "../../../../experience/timeline-labels";
import { experienceDates, linkableExperiences } from "./use-material-experiences";

const SEARCH_FROM = 8;

const props = defineProps<{
  experiences: readonly ExperienceSummary[];
  linkedIds: readonly string[];
  modelValue: readonly string[];
  disabled?: boolean;
}>();
const emit = defineEmits<{ "update:modelValue": [experienceIds: string[]] }>();

const query = ref("");
const open = computed(() => linkableExperiences(props.experiences, props.linkedIds, ""));
const visible = computed(() => linkableExperiences(props.experiences, props.linkedIds, query.value));

function toggle(experienceId: string): void {
  emit("update:modelValue", props.modelValue.includes(experienceId)
    ? props.modelValue.filter((id) => id !== experienceId)
    : [...props.modelValue, experienceId]);
}
</script>

<template>
  <p v-if="!open.length" class="material-muted">
    {{ experiences.length ? $t('所有在用经历都已关联。') : $t('我的经历里还没有在用经历。') }}
  </p>
  <fieldset v-else class="material-experience-picker" :disabled="disabled" :aria-label="$t('选择经历')">
    <input
      v-if="open.length > SEARCH_FROM"
      v-model="query"
      type="search"
      :placeholder="$t('搜索经历')"
      :aria-label="$t('搜索经历')"
    />
    <div class="material-experience-options">
      <label v-for="experience in visible" :key="experience.id" class="material-experience-option">
        <input
          type="checkbox"
          :checked="modelValue.includes(experience.id)"
          @change="toggle(experience.id)"
        />
        <span class="material-experience-copy">
          <strong>{{ experience.title }}</strong>
          <small v-if="experienceSubtitle(experience)">{{ experienceSubtitle(experience) }}</small>
        </span>
        <small class="material-experience-dates">{{ experienceDates(experience) }}</small>
      </label>
      <p v-if="!visible.length" class="material-muted">{{ $t('没有找到相符的经历') }}</p>
    </div>
  </fieldset>
</template>

<style scoped>
.material-experience-picker { display: grid; gap: 8px; min-width: 0; margin: 0; padding: 0; border: 0; }
.material-experience-picker > input { width: 100%; box-sizing: border-box; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg); color: var(--text); font: inherit; font-size: 12px; }
.material-experience-options { display: grid; max-height: 240px; overflow-y: auto; border-radius: 8px; background: var(--surface); }
.material-experience-option { display: flex; align-items: flex-start; gap: 9px; padding: 8px 10px; font-size: 12px; }
.material-experience-option:hover { background: var(--surface-strong); }
.material-experience-option input { flex: none; margin: 2px 0 0; accent-color: var(--text); }
.material-experience-copy { display: grid; flex: 1; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
.material-experience-copy strong { font-weight: 500; }
.material-experience-option small { color: var(--muted); font-size: 11px; }
.material-experience-dates { flex: none; max-width: 45%; text-align: right; }
.material-experience-options > p { margin: 0; padding: 10px; font-size: 12px; }
</style>
