<script setup lang="ts">
import { ArrowLeft, FileText, Globe, Link2Off } from "@lucide/vue";
import { computed } from "vue";

import type {
  JobRepositoryJd,
  JobRepositoryResume,
} from "@desktop/types";
import { openPresentedBrowser } from "../browser/open-presented-browser";
import { translate } from "../i18n/locale";
import { STATUS_LABELS } from "../tracker/application-labels";
import {
  assetSyncLabel,
  jobSubtitle,
  relatedResumeCount,
  resumeSyncLabel,
  shortDate,
} from "../job-assets/job-repository-labels";
import { jdSourceLabel } from "../job-assets/jd-source-label";
import { desktopApi } from "../lib/desktop-api";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import { belowStandardReasons } from "../resume-workspace/resume-quality-mark";
import AddCompanyButton from "./AddCompanyButton.vue";
import JobRepositoryApplicationList from "./JobRepositoryApplicationList.vue";
import JobRepositoryJdActions from "./JobRepositoryJdActions.vue";

const props = defineProps<{
  jd: JobRepositoryJd;
  resumes: readonly JobRepositoryResume[];
  noApply?: boolean;
}>();

defineEmits<{
  back: [];
  apply: [];
  generate: [];
  match: [];
  record: [];
  tracker: [];
  resume: [entryId: string];
  edit: [];
  archive: [archived: boolean];
  delete: [];
}>();

const targetedResumes = computed(() => {
  const ids = new Set(props.jd.targetedResumeEntryIds);
  return props.resumes.filter((resume) => ids.has(resume.entry.entryId));
});
const recentApplications = computed(() => props.jd.applications.slice(0, 3));

function importanceLabel(value: string | null): string {
  if (value === "must_have") return translate("必须");
  if (value === "preferred") return translate("优先");
  if (value === "optional") return translate("可选");
  return translate("要求");
}

function resumeEntryId(resumeId: string | null): string | undefined {
  return props.resumes.find((resume) => resume.resumeId === resumeId)
    ?.entry.entryId;
}
</script>

<template>
  <article class="repository-detail">
    <header class="repository-detail-header">
      <button class="repository-detail-back" type="button" @click="$emit('back')">
        <ArrowLeft :size="16" aria-hidden="true" />{{ $t('返回岗位列表') }}
      </button>
      <div class="repository-detail-title">
        <div>
          <h2>{{ jd.title }}</h2>
          <p v-if="jobSubtitle(jd) || jd.archived">{{ [jobSubtitle(jd), jd.archived ? $t('已归档') : ''].filter(Boolean).join(' · ') }}</p>
          <AddCompanyButton v-if="!jd.company?.trim()" :key="jd.id" :jd-id="jd.id" :title="jd.title" />
        </div>
        <span
          v-if="assetSyncLabel(jd.syncStatus)"
          class="tracker-sync-state"
          :class="jd.syncStatus"
        >
          {{ assetSyncLabel(jd.syncStatus) }}
        </span>
      </div>
      <JobRepositoryJdActions
        :archived="jd.archived"
        :no-apply="noApply"
        :describe="jd.rawText.trim() ? undefined : jd.id"
        @apply="$emit('apply')"
        @generate="$emit('generate')"
        @match="$emit('match')"
        @record="$emit('record')"
        @tracker="$emit('tracker')"
        @edit="$emit('edit')"
        @archive="$emit('archive', $event)"
        @delete="$emit('delete')"
      />
    </header>

    <div class="repository-detail-scroll app-scrollbar">
      <div class="repository-overview" role="group" :aria-label="$t('岗位概览')">
        <span>{{ $tf('{count} 份关联简历', { count: relatedResumeCount(jd) }) }}</span>
        <span>{{ $tf('{count} 次投递', { count: jd.applicationSummary.total }) }}</span>
        <span v-if="jd.applicationSummary.latest">
          {{ $tf('最近 {status}', { status: STATUS_LABELS[jd.applicationSummary.latest.status] }) }}
          · {{ shortDate(jd.applicationSummary.latest.occurredAt) }}
        </span>
        <span v-if="jd.salary">{{ jd.salary }}</span>
        <span v-if="jd.delivery.deadline">{{ $tf('{day} 截止', { day: jd.delivery.deadline }) }}</span>
        <span>{{ $tf('来源：{source}', { source: jdSourceLabel(jd.sourceKind, jd.sourceUrl) }) }}</span>
        <button v-if="jd.sourceUrl" class="repository-link-action icon-label" type="button" :title="jd.sourceUrl" @click="openPresentedBrowser(desktopApi, { url: jd.sourceUrl })">
          <Globe :size="12" aria-hidden="true" />{{ $t('打开岗位页') }}
        </button>
      </div>

      <section class="repository-section">
        <div class="repository-section-heading">
          <h3>{{ $t('关联简历') }}</h3>
          <span>{{ relatedResumeCount(jd) }}</span>
        </div>
        <div v-if="relatedResumeCount(jd)" class="repository-reference-list">
          <button
            v-for="resume in targetedResumes"
            :key="resume.entry.entryId"
            type="button"
            @click="$emit('resume', resume.entry.entryId)"
          >
            <FileText :size="15" aria-hidden="true" />
            <span>
              <strong>{{ resumeHostLabel(resume.entry.displayTitle) }}</strong>
              <small>{{ resume.entry.cloud?.targetRole ?? resume.entry.local?.targetRole ?? jd.title }}{{ belowStandardReasons(resume.entry.cloud) ? ` · ${$t('还可以完善')}` : '' }}</small>
            </span>
            <span class="repository-reference-badges">
              <span class="repository-relation-badge">{{ $t('针对本岗位') }}</span>
              <span
                v-if="resumeSyncLabel(resume.entry.syncStatus)"
                class="library-sync-badge"
                :class="resume.entry.syncStatus"
              >
                {{ resumeSyncLabel(resume.entry.syncStatus) }}
              </span>
            </span>
          </button>
          <button
            v-for="resume in jd.otherUsedResumes"
            :key="`${resume.state}:${resume.id ?? resume.title}`"
            :class="resume.state"
            type="button"
            :disabled="!resumeEntryId(resume.id)"
            @click="
              resumeEntryId(resume.id) &&
              $emit('resume', resumeEntryId(resume.id)!)
            "
          >
            <Link2Off v-if="resume.state === 'missing'" :size="15" aria-hidden="true" />
            <FileText v-else :size="15" aria-hidden="true" />
            <span>
              <strong>{{ resume.title }}</strong>
              <small v-if="resume.state === 'missing'">{{ $t('引用资产已缺失') }}</small>
            </span>
            <span class="repository-relation-badge">
              {{ resume.state === 'missing' ? $t('引用缺失') : $t('实际使用') }}
            </span>
          </button>
        </div>
        <p v-else class="repository-section-empty">
          {{ $t('暂无关联简历，可先准备这份岗位的简历。') }}
        </p>
      </section>

      <section class="repository-section">
        <div class="repository-section-heading">
          <h3>{{ $t('最近投递') }}</h3>
          <button
            v-if="jd.applications.length"
            class="repository-link-action"
            type="button"
            @click="$emit('tracker')"
          >
            {{ $t('查看全部') }}
          </button>
        </div>
        <JobRepositoryApplicationList :applications="recentApplications" context="jd" />
      </section>

      <details class="repository-collapsible">
        <summary>
          <strong>{{ $t('岗位要求') }}</strong>
          <small>{{ $tf('{count} 条', { count: jd.requirements.length }) }}</small>
        </summary>
        <div class="repository-collapsible-body">
          <div v-if="jd.requirements.length" class="repository-requirements">
            <div v-for="requirement in jd.requirements" :key="requirement.id">
              <p>{{ requirement.text }}</p>
              <span>{{ importanceLabel(requirement.v2Importance) }}</span>
            </div>
          </div>
          <p v-else class="repository-section-empty">{{ $t('暂无结构化岗位要求') }}</p>
          <div v-if="jd.rawText" class="repository-raw-text">
            <h4>{{ $t('岗位描述原文') }}</h4>
            <p>{{ jd.rawText }}</p>
          </div>
        </div>
      </details>
    </div>
  </article>
</template>
