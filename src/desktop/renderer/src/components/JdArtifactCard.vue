<script setup lang="ts">
import { ArrowUpRight, Briefcase, CheckCircle, XCircle } from "@lucide/vue";

import type { JdArtifactData } from "../../../../desktop/shared/types";
import type { JobStep } from "../chat/job-steps";
import { translate } from "../i18n/locale";
import { jdSourceLabel } from "../job-assets/jd-source-label";
import JobNextSteps from "./JobNextSteps.vue";

defineProps<{
  artifact: JdArtifactData;
  busy?: boolean;
  /** The tour shows the card only. */
  locked?: boolean | undefined;
}>();

defineEmits<{
  open: [proposalId: string];
  step: [step: JobStep];
}>();

function statusLabel(status: JdArtifactData["status"]): string {
  if (status === "saved") return translate("已保存");
  if (status === "rejected") return translate("已拒绝");
  return translate("等待确认");
}
</script>

<template>
  <div class="card-with-steps">
  <button
    class="jd-artifact-card"
    :class="{ 'jd-rejected': artifact.status === 'rejected' }"
    type="button"
    @click="$emit('open', artifact.proposalId)"
  >
    <span class="jd-artifact-icon" aria-hidden="true">
      <Briefcase :size="18" :stroke-width="1.6" />
    </span>
    <span class="jd-artifact-copy">
      <strong>{{ artifact.title }}</strong>
      <span class="icon-label">
        <CheckCircle
          v-if="artifact.status === 'saved'"
          :size="12"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        <XCircle
          v-else-if="artifact.status === 'rejected'"
          :size="12"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        <Briefcase v-else :size="12" :stroke-width="1.8" aria-hidden="true" />
        {{ statusLabel(artifact.status) }}
        <template v-if="artifact.company"> · {{ artifact.company }}</template>
        · {{ jdSourceLabel(artifact.sourceKind, artifact.sourceUrl) }}
      </span>
    </span>
    <ArrowUpRight
      class="jd-artifact-open"
      :size="16"
      :stroke-width="1.8"
      aria-hidden="true"
    />
  </button>
  <JobNextSteps
    v-if="artifact.status === 'saved' && artifact.jdId && !locked"
    :steps="['match', 'generate', 'apply']"
    :busy="busy"
    @step="$emit('step', $event)"
  />
  </div>
</template>
