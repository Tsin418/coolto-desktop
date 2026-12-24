<script setup lang="ts">
import { ArrowUpRight, FileText, HardDrive, RefreshCw } from "@lucide/vue";

import type { ResumeDraftArtifactReference } from "../../../../resume/draft/types";
import { translate } from "../i18n/locale";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import { resumeDraftProgressLabel } from
  "../resume-workspace/resume-draft-status";
import JobNextSteps from "./JobNextSteps.vue";

defineProps<{
  artifact: ResumeDraftArtifactReference;
  cloudState: "local_only" | "synced" | "local_changes" | undefined;
  /** Saved or exported, and written for a job: it can be sent. */
  canApply?: boolean | undefined;
}>();

defineEmits<{
  open: [artifactId: string];
  apply: [];
}>();

function stateLabel(
  artifact: ResumeDraftArtifactReference,
  value?: "local_only" | "synced" | "local_changes",
) {
  const progress = resumeDraftProgressLabel({ ...artifact, cloudState: value });
  if (progress) return progress;
  if (value === "synced") return translate("已加入简历库");
  if (value === "local_changes") return translate("本地草稿有新修改");
  return translate("本地草稿已自动保存");
}
</script>

<template>
  <div class="card-with-steps">
  <button
    class="resume-artifact-card"
    type="button"
    data-testid="resume-draft-status"
    :data-artifact-id="artifact.artifactId"
    :data-revision="artifact.revision ?? ''"
    :data-workspace-status="artifact.workspaceStatus ?? ''"
    :data-page-count="artifact.pageCount ?? ''"
    :data-page-usage-ratio="artifact.usageRatio ?? ''"
    :data-generation-ready="artifact.generationReady === undefined ? '' : String(artifact.generationReady)"
    :data-blocker-codes="artifact.blockerCodes?.join(',') ?? ''"
    @click="$emit('open', artifact.artifactId)"
  >
    <span class="resume-artifact-page" aria-hidden="true">
      <FileText :size="18" :stroke-width="1.6" />
    </span>
    <span class="resume-artifact-copy">
      <strong>{{ resumeHostLabel(artifact.title) }}</strong>
      <span class="icon-label">
        <RefreshCw
          v-if="cloudState === 'local_changes'"
          :size="12"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        <HardDrive v-else :size="12" :stroke-width="1.8" aria-hidden="true" />
        {{ stateLabel(artifact, cloudState) }}
      </span>
    </span>
    <ArrowUpRight
      class="resume-artifact-open"
      :size="16"
      :stroke-width="1.8"
      aria-hidden="true"
    />
  </button>
  <JobNextSteps v-if="canApply" :steps="['apply']" @step="$emit('apply')" />
  </div>
</template>
