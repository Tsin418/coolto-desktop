<script setup lang="ts">
/** The jobs of one pasted text: check what was read for each, open one, or save the ticked ones at once. */
import { computed, useTemplateRef } from "vue";

import { payInPosting } from "../../../../apply/posting-delivery";
import { formOfListed, type ListedPart } from "../job-assets/jd-form";
import { useSavePostings } from "../job-assets/use-save-postings";

const props = defineProps<{ parts: readonly ListedPart[]; chosen?: number | undefined; leftOut: ReadonlySet<string>; reading: boolean }>();
const emit = defineEmits<{ choose: [index: number]; toggle: [index: number]; whole: []; saved: []; done: [] }>();
const { saving, result, save } = useSavePostings();
const ticked = computed(() => props.parts.filter(({ text }) => !props.leftOut.has(text)));
const count = computed(() => ticked.value.length);
/** What each job will be saved with. */
const rows = computed(() => props.parts.map((part) => {
  const form = formOfListed(part);
  return { title: form.title || part.title, company: form.company, location: form.location, pay: payInPosting(form.rawText), link: form.sourceUrl, on: !props.leftOut.has(part.text) };
}));

async function saveAll(): Promise<void> {
  if (!count.value || props.reading) return;
  const outcome = await save(ticked.value);
  if (outcome.saved) emit("saved");
  // With nothing new to save, the list stays up to say that they were all there.
  if (outcome.saved && !outcome.failed) emit("done");
}

const saveButton = useTemplateRef<HTMLButtonElement>("saveButton");
defineExpose({ focus: () => saveButton.value?.focus(), save: saveAll });
</script>

<template>
  <div class="jd-batch">
    <ul class="jd-source-choices jd-parts app-scrollbar" :aria-label="$t('选择岗位')">
      <li v-for="(row, index) in rows" :key="index" class="jd-batch-row">
        <input type="checkbox" :checked="row.on" :disabled="reading || saving" data-testid="jd-tick-part"
          :aria-label="$tf('选中“{title}”', { title: row.title })" @change="emit('toggle', index)" />
        <button type="button" :aria-pressed="index === chosen" :disabled="reading || saving" @click="emit('choose', index)">
          <span>{{ row.title }}</span>
          <small><template v-if="row.company">{{ row.company }}</template><em v-else>{{ $t('没认出公司') }}</em>{{
            [row.location, row.pay].filter(Boolean).map((fact) => ` · ${fact}`).join('') }}</small>
          <small v-if="row.link" class="jd-part-link" :title="row.link">{{ row.link }}</small>
        </button>
      </li>
    </ul>
    <div class="jd-batch-actions">
      <button ref="saveButton" :class="chosen === undefined ? 'primary-button' : 'secondary-button'" type="button"
        :disabled="saving || reading || !count" data-testid="jd-save-parts" @click="saveAll">
        {{ saving ? $t('正在保存…') : count === parts.length ? $tf('全部存下（{count} 个）', { count }) : count ? $tf('保存选中的 {count} 个', { count }) : $t('保存选中的岗位') }}
      </button>
      <span role="status">{{ result }}</span>
      <button v-if="chosen === undefined" class="repository-link-action jd-as-one" type="button" :disabled="saving || reading" @click="emit('whole')">{{ $t('其实是一个岗位') }}</button>
    </div>
  </div>
</template>
