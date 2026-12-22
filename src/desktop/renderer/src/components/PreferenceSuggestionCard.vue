<script setup lang="ts">
import { Lightbulb, X } from "@lucide/vue";
import { useId } from "vue";
import type { PreferenceSuggestionV1 } from "@desktop/types";
import { translateFormat } from "../i18n/locale";
import { keyText, valueText } from "../preference/preference-form";

const props = defineProps<{ suggestion: PreferenceSuggestionV1; busy?: boolean }>();
const emit = defineEmits<{ save: [suggestion: PreferenceSuggestionV1]; reject: [id: string] }>();
const titleId = useId();
const descriptionId = useId();

/** What was seen, in words; the suggestion itself holds no text of the user. */
function reasonText(): string {
  const count = props.suggestion.observationCount;
  if (props.suggestion.key === "job_search.location_priority") {
    return translateFormat("你最近 30 天投递的岗位里，有 {count} 个在这里。", { count });
  }
  if (props.suggestion.key === "job_search.work_mode") {
    return translateFormat("你最近 30 天投递的岗位里，有 {count} 个是远程岗位。", { count });
  }
  return translateFormat("最近 30 天出现过 {count} 次。", { count });
}
</script>

<template>
  <article class="preference-suggestion" role="region" :aria-labelledby="titleId" :aria-describedby="descriptionId" aria-live="polite" :aria-busy="busy">
    <header class="preference-suggestion-heading icon-label"><Lightbulb :size="16" :stroke-width="1.8" aria-hidden="true" /><strong :id="titleId">{{ $tf('{label}：{value}', { label: keyText(suggestion.key), value: valueText(suggestion.proposedValue) }) }}</strong></header>
    <p :id="descriptionId">{{ reasonText() }}</p>
    <div class="preference-suggestion-actions"><button class="primary-button" type="button" :disabled="busy" @click="emit('save', suggestion)">{{ $t('保存为偏好') }}</button><button class="secondary-button icon-label" type="button" :disabled="busy" @click="emit('reject', suggestion.id)"><X :size="14" :stroke-width="1.8" aria-hidden="true" />{{ $t('不再提示') }}</button></div>
  </article>
</template>
