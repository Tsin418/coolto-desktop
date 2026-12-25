<script setup lang="ts">
/** The jobs of one pasted text: check what was read for each, drop one, or save them all at once. */
import { X } from "@lucide/vue";
import { computed } from "vue";

import { payInPosting } from "../../../../apply/posting-delivery";
import type { PostingPart } from "../../../../jd/several-postings";
import { jdFormOfPart } from "../job-assets/jd-form";
import { useSavePostings } from "../job-assets/use-save-postings";

const props = defineProps<{ parts: readonly PostingPart[]; chosen?: number | undefined; reading: boolean }>();
const emit = defineEmits<{ choose: [index: number]; drop: [index: number]; saved: []; done: [] }>();
const { saving, result, save } = useSavePostings();
const count = computed(() => props.parts.length);
/** What each job will be saved with. */
const rows = computed(() => props.parts.map((part) => {
  const form = jdFormOfPart(part, part.sourceUrl ?? "");
  return { title: part.title, company: form.company, location: form.location, pay: payInPosting(part.text), link: form.sourceUrl };
}));

async function saveAll(): Promise<void> {
  const outcome = await save(props.parts);
  if (outcome.saved) emit("saved");
  if (!outcome.failed) emit("done");
}
</script>

<template>
  <ul class="jd-source-choices app-scrollbar" :aria-label="$t('选择岗位')">
    <li v-for="(row, index) in rows" :key="index" class="jd-part">
      <button type="button" :aria-pressed="index === chosen" :disabled="reading || saving" @click="emit('choose', index)">
        <span>{{ row.title }}</span>
        <span class="jd-part-facts"><template v-if="row.company">{{ row.company }}</template><em v-else>{{ $t('没认出公司') }}</em>{{
          [row.location, row.pay].filter(Boolean).map((fact) => ` · ${fact}`).join('') }}</span>
        <span v-if="row.link" class="jd-part-link" :title="row.link">{{ row.link }}</span>
      </button>
      <button v-if="count > 1" class="icon-button" type="button" :disabled="reading || saving" data-testid="jd-drop-part"
        :aria-label="$tf('不要“{title}”', { title: row.title })" :title="$t('不要这个')" @click="emit('drop', index)">
        <X :size="14" aria-hidden="true" />
      </button>
    </li>
  </ul>
  <div class="jd-batch-actions">
    <button class="secondary-button" type="button" :disabled="saving || reading" data-testid="jd-save-parts" @click="saveAll">
      {{ saving ? $t('正在保存…') : count > 1 ? $tf('全部存下（{count} 个）', { count }) : $t('存下这个岗位') }}
    </button>
    <span role="status">{{ result }}</span>
  </div>
</template>
