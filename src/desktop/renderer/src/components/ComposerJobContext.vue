<script setup lang="ts">
import { Briefcase, X } from "@lucide/vue";

import type { ChatJob, JobStep } from "../chat/job-steps";
import { jobOptionLabel } from "../job-assets/job-repository-labels";
import JobNextSteps from "./JobNextSteps.vue";

/** The job the next message is about, with what can be done with it without typing. */
defineProps<{ job: ChatJob; busy?: boolean }>();
defineEmits<{ clear: []; step: [step: JobStep] }>();
</script>

<template>
  <div class="composer-resume-reference composer-job-reference" data-testid="composer-job">
    <Briefcase :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span>
      <small>{{ $t('引用的岗位') }}</small>
      <strong>{{ jobOptionLabel(job) }}</strong>
    </span>
    <JobNextSteps :steps="['match', 'generate', 'apply']" :busy="busy" :describe="job.lacksText ? job.jdId : undefined" @step="$emit('step', $event)" />
    <button type="button" :aria-label="$t('移除岗位')" :title="$t('移除岗位')" @click="$emit('clear')">
      <X :size="14" :stroke-width="1.8" aria-hidden="true" />
    </button>
  </div>
</template>
