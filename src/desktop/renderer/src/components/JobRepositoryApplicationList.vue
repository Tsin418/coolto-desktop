<script setup lang="ts">
import { FileText, Link } from "@lucide/vue";

import type { JobRepositoryApplication } from "@desktop/types";
import { STATUS_LABELS, syncLabel } from "../tracker/application-labels";
import { shortDate } from "../job-assets/job-repository-labels";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";

defineProps<{
  applications: readonly JobRepositoryApplication[];
  context: "jd" | "resume";
}>();
</script>

<template>
  <div v-if="applications.length" class="repository-application-list">
    <article v-for="application in applications" :key="application.id">
      <div class="repository-application-heading">
        <div>
          <strong>{{ application.companyName }}</strong>
          <span>{{ application.roleName }}</span>
        </div>
        <span class="tracker-exact-status" :class="`status-${application.status}`">
          {{ STATUS_LABELS[application.status] }}
        </span>
      </div>
      <div class="repository-application-meta">
        <span>{{ application.appliedAt ? shortDate(application.appliedAt) : $t('投递时间未填') }}</span>
        <Link v-if="context === 'resume'" :size="12" aria-hidden="true" />
        <FileText v-else :size="12" aria-hidden="true" />
        <span>
          {{ context === 'resume'
            ? (application.jdTitleSnapshot ?? $t('未关联岗位'))
          : resumeHostLabel(application.resumeTitleSnapshot ?? $t('未关联简历')) }}
        </span>
        <span
          v-if="['conflict', 'failed'].includes(application.syncStatus)"
          class="tracker-sync-state"
          :class="application.syncStatus"
        >
          {{ syncLabel(application.syncStatus) }}
        </span>
      </div>
    </article>
  </div>
  <p v-else class="repository-section-empty">{{ $t('暂无投递记录') }}</p>
</template>
