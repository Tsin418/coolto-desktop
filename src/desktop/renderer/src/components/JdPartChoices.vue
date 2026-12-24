<script setup lang="ts">
/** The jobs of one pasted text: look at one of them, or save them all at once. */
import { computed, ref } from "vue";

import type { PostingPart } from "../../../../jd/several-postings";
import { useSavePostings } from "../job-assets/use-save-postings";

const props = defineProps<{ parts: readonly PostingPart[]; chosen?: number | undefined; reading: boolean }>();
const emit = defineEmits<{ choose: [index: number]; saved: []; done: [] }>();
const { saving, result, save } = useSavePostings();
const count = computed(() => props.parts.length);

async function saveAll(): Promise<void> {
  const outcome = await save(props.parts);
  if (outcome.saved) emit("saved");
  if (!outcome.failed) emit("done");
}
</script>

<template>
  <ul class="jd-source-choices app-scrollbar" :aria-label="$t('选择岗位')">
    <li v-for="(part, index) in parts" :key="index">
      <button type="button" :aria-pressed="index === chosen" :disabled="reading || saving" @click="emit('choose', index)">{{ part.title }}</button>
    </li>
  </ul>
  <div v-if="count > 1" class="jd-batch-actions">
    <button class="secondary-button" type="button" :disabled="saving || reading" data-testid="jd-save-parts" @click="saveAll">
      {{ saving ? $t('正在保存…') : $tf('全部存下（{count} 个）', { count }) }}
    </button>
    <span role="status">{{ result }}</span>
  </div>
</template>
