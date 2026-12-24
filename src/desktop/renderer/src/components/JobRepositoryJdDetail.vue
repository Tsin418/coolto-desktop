<script setup lang="ts">
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ClipboardList,
  ExternalLink,
  FileSearch,
  FileText,
  Link2Off,
  Pencil,
  Send,
  Sparkles,
  Trash2,
} from "@lucide/vue";
import { computed } from "vue";

import type {
  JobRepositoryJd,
  JobRepositoryResume,
} from "@desktop/types";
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
import JobRepositoryApplicationList from "./JobRepositoryApplicationList.vue";
import RepositoryActionMenu from "./RepositoryActionMenu.vue";

const props = defineProps<{
  jd: JobRepositoryJd;
  resumes: readonly JobRepositoryResume[];
}>();

defineEmits<{
  back: [];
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
        </div>
        <span
          v-if="jd.syncStatus !== 'clean'"
          class="tracker-sync-state"
          :class="jd.syncStatus"
        >
          {{ assetSyncLabel(jd.syncStatus) }}
        </span>
      </div>
      <div class="repository-detail-actions">
        <button class="primary-button icon-label" type="button" @click="$emit('generate')">
          <Sparkles :size="14" aria-hidden="true" />{{ $t('准备岗位简历') }}
        </button>
        <button class="secondary-button icon-label" type="button" @click="$emit('record')">
          <Send :size="14" aria-hidden="true" />{{ $t('记录投递') }}
        </button>
        <button class="secondary-button icon-label" type="button" @click="$emit('match')">
          <FileSearch :size="14" aria-hidden="true" />{{ $t('匹配经历') }}
        </button>
        <RepositoryActionMenu :label="$t('更多岗位操作')">
          <button class="icon-label" type="button" @click="$emit('edit')">
            <Pencil :size="14" aria-hidden="true" />{{ $t('编辑岗位') }}
          </button>
          <button class="icon-label" type="button" @click="$emit('archive', !jd.archived)">
            <component :is="jd.archived ? ArchiveRestore : Archive" :size="14" aria-hidden="true" />{{ jd.archived ? $t('取消归档') : $t('归档岗位') }}
          </button>
          <button class="icon-label" type="button" @click="$emit('tracker')">
            <ClipboardList :size="14" aria-hidden="true" />{{ $t('查看全部投递') }}
          </button>
          <button class="icon-label danger-text" type="button" @click="$emit('delete')">
            <Trash2 :size="14" aria-hidden="true" />{{ $t('删除岗位') }}
          </button>
        </RepositoryActionMenu>
      </div>
    </header>

    <div class="repository-detail-scroll app-scrollbar">
      <div class="repository-overview" role="group" :aria-label="$t('岗位概览')">
        <span>{{ $tf('{count} 份关联简历', { count: relatedResumeCount(jd) }) }}</span>
        <span>{{ $tf('{count} 次投递', { count: jd.applicationSummary.total }) }}</span>
        <span v-if="jd.applicationSummary.latest">
          {{ $tf('最近 {status}', { status: STATUS_LABELS[jd.applicationSummary.latest.status] }) }}
          · {{ shortDate(jd.applicationSummary.latest.occurredAt) }}
        </span>
        <span>{{ $tf('来源：{source}', { source: jdSourceLabel(jd.sourceKind, jd.sourceUrl) }) }}</span>
        <button v-if="jd.sourceUrl" class="repository-link-action icon-label" type="button" :title="jd.sourceUrl" @click="desktopApi.shell.openExternal(jd.sourceUrl)">
          <ExternalLink :size="12" aria-hidden="true" />{{ $t('打开岗位链接') }}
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
                v-if="!['synced', 'cloud_only'].includes(resume.entry.syncStatus)"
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
            <h4>{{ $t('JD 原始内容') }}</h4>
            <p>{{ jd.rawText }}</p>
          </div>
        </div>
      </details>
    </div>
  </article>
</template>
