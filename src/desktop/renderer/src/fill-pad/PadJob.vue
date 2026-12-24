<script setup lang="ts">
import { FileText } from "@lucide/vue";
import { ref, watch } from "vue";

import type { FillPadJob, FillPadWindowApi } from "../../../shared/types/fill-pad";
import { joinWords, translate } from "../i18n/locale";
import { WAY_LABELS } from "../apply/apply-ways";
import PadItem from "./PadItem.vue";
import type { FillPad } from "./use-fill-pad";

/** The job being applied to, above everything about the user. */
const props = defineProps<{ job: FillPadJob; api: FillPadWindowApi; pad: FillPad }>();
const { attempt, say, step } = props.pad;
const copiedFile = ref<{ filename: string; shown: boolean }>();
watch(() => [props.job.jdId, props.job.resumeTitle].join(), () => { copiedFile.value = undefined; });

async function copyResume(event: Event): Promise<void> {
  const button = event.currentTarget as HTMLElement;
  const { jdId } = props.job;
  const result = await attempt(() => props.api.copyResume(jdId));
  if (!result || jdId !== props.job.jdId) return;
  copiedFile.value = result;
  say(translate("简历文件已备好"));
  step(button, 1);
}
</script>

<template>
  <section class="pad-section pad-job" :aria-label="$t('这个岗位')">
    <h2>{{ job.title }}</h2>
    <p class="pad-note">{{ [job.company, $t(WAY_LABELS[job.way])].filter(Boolean).join(' · ') }}</p>
    <div v-if="job.resumeTitle" class="pad-resume">
      <button type="button" class="secondary-button icon-label" data-pad-copy :title="job.resumeTitle" @click="copyResume">
        <FileText :size="14" aria-hidden="true" />{{ $t('复制简历文件') }}
      </button>
      <span>{{ job.resumeTitle }}</span>
    </div>
    <p v-if="copiedFile" class="pad-note">{{ $tf(copiedFile.shown ? '已在文件夹里选中 {name}。'
      : '{name} 已复制。网页不能粘贴时，到「下载」里的 Coolto 文件夹选它。', { name: copiedFile.filename }) }}</p>
    <ul class="pad-list">
      <PadItem v-for="item in job.items" :key="item.id" :item="item" :label="$t(item.label)" :pad="pad" />
    </ul>
    <p v-if="job.unfilled.length" class="pad-note pad-warning">{{ $tf('还有要补上的内容：{parts}', { parts: joinWords(job.unfilled) }) }}</p>
    <p v-if="job.doubts.length" class="pad-note pad-warning">
      {{ $tf('这些内容在你的资料里没找到，发送前请核对：{items}', { items: joinWords(job.doubts) }) }}
    </p>
  </section>
</template>
