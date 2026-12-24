<script setup lang="ts">
import { FileSearch, Send, Sparkles } from "@lucide/vue";

import type { JobStep } from "../chat/job-steps";
import JobDescriptionMissing from "./JobDescriptionMissing.vue";

/** What can be done next with a job, offered where the last step ended. */
defineProps<{
  steps: readonly JobStep[];
  /** The Agent is at work and takes no new request; applying does not need it. */
  busy?: boolean | undefined;
  /** Set for a job without a description: matching and writing wait until it has one. */
  describe?: string | undefined;
}>();
defineEmits<{ step: [step: JobStep] }>();

const STEPS = {
  match: { icon: FileSearch, label: "匹配经历" },
  generate: { icon: Sparkles, label: "准备岗位简历" },
  apply: { icon: Send, label: "去投递" },
} as const;
</script>

<template>
  <div class="job-next-steps" role="group" :aria-label="$t('下一步')">
    <JobDescriptionMissing v-if="describe" :jd-id="describe" />
    <button
      v-for="step in describe ? steps.filter((one) => one === 'apply') : steps"
      :key="step"
      class="small-secondary-button icon-label"
      type="button"
      :data-testid="`job-step-${step}`"
      :disabled="busy && step !== 'apply'"
      @click="$emit('step', step)"
    >
      <component :is="STEPS[step].icon" :size="13" :stroke-width="1.8" aria-hidden="true" />{{ $t(STEPS[step].label) }}
    </button>
  </div>
</template>
