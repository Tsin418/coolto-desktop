<script setup lang="ts">
import { BriefcaseBusiness, FileText, Link, Square, SquareCheck, Star } from "@lucide/vue";

import type {
  DeliveryResumeFile,
  JobRepositoryJd,
  JobRepositoryResume,
} from "@desktop/types";
import { MAX_DELIVERY_RESUME_FILES } from "../../../../delivery-resume-files/limits";
import { STATUS_LABELS } from "../tracker/application-labels";
import {
  assetSyncLabel,
  jobSubtitle,
  relatedResumeCount,
  resumeKindLabel,
  resumeSyncLabel,
  resumeTargetLabel,
  shortDate,
} from "../job-assets/job-repository-labels";
import { vRoving } from "../lib/roving-list";
import { resumeDraftProgressLabel } from "../resume-workspace/resume-draft-status";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import { belowStandardReasons } from "../resume-workspace/resume-quality-mark";

defineProps<{
  view: "jobs" | "resumes";
  jds: readonly JobRepositoryJd[];
  resumes: readonly JobRepositoryResume[];
  deliveryResumeFiles: readonly DeliveryResumeFile[];
  selectedId: string | undefined;
  /** Ticked jobs while several are being chosen; then a click ticks instead of opening. */
  picked?: ReadonlySet<string> | undefined;
  /** Why a job stands where it does, when the list is in the order to apply in. */
  reasons?: ReadonlyMap<string, string> | undefined;
}>();

defineEmits<{
  selectJd: [id: string];
  pick: [id: string];
  selectResume: [entryId: string];
  selectDeliveryFile: [entryId: string];
}>();
</script>

<template>
  <div v-roving="'.repository-asset-row'" class="repository-asset-list" role="group" :aria-label="view === 'jobs' ? $t('岗位列表') : $t('简历列表')">
    <template v-if="view === 'jobs'">
      <button
        v-for="jd in jds"
        :key="jd.id"
        class="repository-asset-row"
        :class="{ active: selectedId === jd.id, archived: jd.archived }"
        :aria-current="selectedId === jd.id ? 'true' : undefined"
        type="button"
        :role="picked ? 'checkbox' : undefined"
        :aria-checked="picked ? picked.has(jd.id) : undefined"
        :disabled="picked ? jd.archived || jd.applications.length > 0 : false"
        :title="picked && jd.applications.length ? $t('已经投过') : undefined"
        @click="picked ? $emit('pick', jd.id) : $emit('selectJd', jd.id)"
      >
      <component :is="!picked ? BriefcaseBusiness : picked.has(jd.id) ? SquareCheck : Square" :size="17" aria-hidden="true" />
      <span class="repository-asset-copy">
        <strong>{{ jd.title }}</strong>
        <small v-if="jobSubtitle(jd)">{{ jobSubtitle(jd) }}</small>
        <small v-if="reasons?.has(jd.id)" class="repository-row-reason">{{ reasons.get(jd.id) }}</small>
        <span class="repository-row-facts">
          <span>{{ $tf('{count} 份关联简历', { count: relatedResumeCount(jd) }) }}</span>
          <span>{{ $tf('{count} 次投递', { count: jd.applicationSummary.total }) }}</span>
          <span v-if="jd.applicationSummary.latest">
            {{ STATUS_LABELS[jd.applicationSummary.latest.status] }}
            · {{ shortDate(jd.applicationSummary.latest.occurredAt) }}
          </span>
        </span>
      </span>
      <span
        v-if="assetSyncLabel(jd.syncStatus)"
        class="tracker-sync-state"
        :class="jd.syncStatus"
      >
        {{ assetSyncLabel(jd.syncStatus) }}
      </span>
      </button>
    </template>

    <template v-else>
      <button
        v-for="resume in resumes"
        :key="resume.entry.entryId"
        class="repository-asset-row"
        :class="{ active: selectedId === resume.entry.entryId, archived: resume.entry.cloud?.status === 'archived' }"
        :aria-current="selectedId === resume.entry.entryId ? 'true' : undefined"
        type="button"
        @click="$emit('selectResume', resume.entry.entryId)"
      >
      <FileText :size="17" aria-hidden="true" />
      <span class="repository-asset-copy">
        <strong>{{ resumeHostLabel(resume.entry.displayTitle) }}</strong>
        <small>{{ resumeTargetLabel(resume) }}</small>
        <span class="repository-row-facts">
          <span><Link :size="11" aria-hidden="true" />{{ resumeKindLabel(resume) }}</span>
          <span>{{ $tf('{count} 次投递', { count: resume.applicationSummary.total }) }}</span>
          <span v-if="belowStandardReasons(resume.entry.cloud)">{{ $t('还可以完善') }}</span>
          <span v-else-if="!resume.entry.cloud && resume.entry.local && resumeDraftProgressLabel(resume.entry.local)">{{
            resumeDraftProgressLabel(resume.entry.local) }}</span>
          <span v-if="resume.entry.cloud?.status === 'archived'">{{ $t('已归档') }}</span>
        </span>
      </span>
      <span
        v-if="resumeSyncLabel(resume.entry.syncStatus)"
        class="library-sync-badge"
        :class="resume.entry.syncStatus"
      >
        {{ resumeSyncLabel(resume.entry.syncStatus) }}
      </span>
      </button>
      <p v-if="deliveryResumeFiles.length" class="repository-list-group-label">
        {{ $tf('原始简历（{count}/{max}）', { count: deliveryResumeFiles.length, max: MAX_DELIVERY_RESUME_FILES }) }}
      </p>
      <button
        v-for="file in deliveryResumeFiles"
        :key="`delivery:${file.id}`"
        class="repository-asset-row delivery-resume-file-row"
        :class="{ active: selectedId === `delivery:${file.id}` }"
        :aria-current="selectedId === `delivery:${file.id}` ? 'true' : undefined"
        type="button"
        @click="$emit('selectDeliveryFile', `delivery:${file.id}`)"
      >
        <span class="delivery-resume-slot-marker" aria-hidden="true">
          <Star :size="17" fill="currentColor" />
          <b>{{ file.slot ?? '·' }}</b>
        </span>
        <span class="repository-asset-copy">
          <strong>{{ file.title }}</strong>
          <small>{{ file.note || file.originalFilename }}</small>
          <span class="repository-row-facts">
            <span>{{ file.slot ? $tf('原始简历 {slot}', { slot: file.slot }) : $t('历史原始简历') }}</span>
            <span>{{ $t('仅本机') }}</span>
          </span>
        </span>
        <span v-if="file.preferred" class="library-sync-badge">{{ $t('当前首选') }}</span>
      </button>
    </template>

  </div>
</template>
