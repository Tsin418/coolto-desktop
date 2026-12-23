<script setup lang="ts">
import {
  Archive, ArchiveRestore, ArrowLeft, ClipboardList, Copy, Eye, Link, Link2Off, Pencil, Search, Send, Trash2,
} from "@lucide/vue";
import { computed } from "vue";

import type { JobRepositoryResume, ResumeLibraryEntry } from "@desktop/types";
import { STATUS_LABELS } from "../tracker/application-labels";
import {
  jobOptionLabel,
  resumeSyncLabel,
  resumeTargetLabel,
  shortDate,
} from "../job-assets/job-repository-labels";
import { belowStandardReasons, belowStandardSummary } from
  "../resume-workspace/resume-quality-mark";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import JobRepositoryApplicationList from "./JobRepositoryApplicationList.vue";
import RepositoryActionMenu from "./RepositoryActionMenu.vue";

const props = defineProps<{ resume: JobRepositoryResume }>();
defineEmits<{
  back: [];
  open: [entry: ResumeLibraryEntry];
  record: [];
  tracker: [];
  automate: [];
  jd: [id: string];
  rename: [];
  copy: [];
  archive: [archived: boolean];
  delete: [];
}>();

const showPrimaryJd = computed(
  () => props.resume.kind !== "generic" && props.resume.primaryJd.state !== "empty",
);
const primaryJdId = computed(() =>
  props.resume.primaryJd.state === "linked" ? props.resume.primaryJd.id : null,
);
const primaryWasApplied = computed(() =>
  props.resume.appliedJds.some((jd) =>
    jd.state === "linked" && jd.id === primaryJdId.value,
  ),
);
const otherAppliedJds = computed(() =>
  props.resume.appliedJds.filter((jd) =>
    jd.state !== "linked" || jd.id !== primaryJdId.value,
  ),
);
const relatedJobCount = computed(
  () => (showPrimaryJd.value ? 1 : 0) + otherAppliedJds.value.length,
);
const recentApplications = computed(() => props.resume.applications.slice(0, 3));
const belowStandard = computed(() => belowStandardReasons(props.resume.entry.cloud));
const archived = computed(() => props.resume.entry.cloud?.status === "archived");
const canAutomate = computed(() => props.resume.entry.cloud?.status === "active" &&
  props.resume.entry.cloud.qualityStatus === "passed");
</script>

<template>
  <article class="repository-detail">
    <header class="repository-detail-header">
      <button class="repository-detail-back" type="button" @click="$emit('back')">
        <ArrowLeft :size="16" aria-hidden="true" />{{ $t('返回简历列表') }}
      </button>
      <div class="repository-detail-title">
        <div>
          <h2>{{ resumeHostLabel(resume.entry.displayTitle) }}</h2>
          <p>
            {{ resumeTargetLabel(resume) }}<template v-if="archived"> · {{ $t('已归档') }}</template>
          </p>
        </div>
        <span
          v-if="!['synced', 'cloud_only'].includes(resume.entry.syncStatus)"
          class="library-sync-badge"
          :class="resume.entry.syncStatus"
        >
          {{ resumeSyncLabel(resume.entry.syncStatus) }}
        </span>
      </div>
      <div class="repository-detail-actions">
        <button
          class="secondary-button icon-label"
          type="button"
          :disabled="!canAutomate"
          :title="canAutomate ? $t('用此简历启动自动找岗') : $t('需要已保存、未归档且质量检查通过的简历')"
          @click="$emit('automate')"
        >
          <Search :size="14" aria-hidden="true" />{{ $t('自动找岗') }}
        </button>
        <button
          class="secondary-button icon-label"
          type="button"
          @click="$emit('open', resume.entry)"
        >
          <Eye :size="15" :stroke-width="1.8" aria-hidden="true" />{{ $t('预览简历') }}
        </button>
        <button
          class="primary-button icon-label"
          type="button"
          :disabled="!resume.resumeId"
          :title="resume.resumeId ? $t('记录实际投递') : $t('请先将简历保存到简历库')"
          @click="$emit('record')"
        >
          <Send :size="14" aria-hidden="true" />{{ $t('记录投递') }}
        </button>
        <RepositoryActionMenu :label="$t('更多简历操作')">
          <button class="icon-label" type="button" @click="$emit('rename')">
            <Pencil :size="14" aria-hidden="true" />{{ $t('重命名') }}
          </button>
          <button class="icon-label" type="button" @click="$emit('copy')">
            <Copy :size="14" aria-hidden="true" />{{ $t('复制一份') }}
          </button>
          <template v-if="resume.resumeId">
            <button class="icon-label" type="button" @click="$emit('archive', !archived)">
              <component :is="archived ? ArchiveRestore : Archive" :size="14" aria-hidden="true" />{{ archived ? $t('取消归档') : $t('归档简历') }}
            </button>
            <button class="icon-label" type="button" @click="$emit('tracker')">
              <ClipboardList :size="14" aria-hidden="true" />{{ $t('查看全部投递') }}
            </button>
          </template>
          <button class="icon-label danger-text" type="button" @click="$emit('delete')">
            <Trash2 :size="14" aria-hidden="true" />{{ $t('删除简历') }}
          </button>
        </RepositoryActionMenu>
      </div>
    </header>

    <div class="repository-detail-scroll app-scrollbar">
      <div class="repository-overview" role="group" :aria-label="$t('简历概览')">
        <span>
          <strong>{{ $t('主要目标') }}</strong>
          {{ resumeTargetLabel(resume) }}
        </span>
        <span>{{ $tf('{count} 个投递岗位', { count: resume.appliedJds.length }) }}</span>
        <span v-if="belowStandard">{{ belowStandardSummary(belowStandard) }}</span>
        <span v-if="resume.applicationSummary.latest">
          {{ $tf('最近 {status}', { status: STATUS_LABELS[resume.applicationSummary.latest.status] }) }}
          · {{ shortDate(resume.applicationSummary.latest.occurredAt) }}
        </span>
      </div>

      <section class="repository-section">
        <div class="repository-section-heading">
          <h3>{{ $t('关联岗位') }}</h3>
          <span>{{ relatedJobCount }}</span>
        </div>
        <div v-if="relatedJobCount" class="repository-reference-list">
          <button
            v-if="showPrimaryJd"
            :class="resume.primaryJd.state"
            type="button"
            :disabled="resume.primaryJd.state !== 'linked' || !resume.primaryJd.id"
            @click="resume.primaryJd.id && $emit('jd', resume.primaryJd.id)"
          >
            <Link2Off v-if="resume.primaryJd.state !== 'linked'" :size="15" aria-hidden="true" />
            <Link v-else :size="15" aria-hidden="true" />
            <span>
              <strong>{{ jobOptionLabel(resume.primaryJd) }}</strong>
              <small v-if="resume.primaryJd.state === 'missing'">{{ $t('引用资产已缺失') }}</small>
            </span>
            <span class="repository-relation-badge">
              {{ primaryWasApplied ? $t('主要目标 · 实际投递') : $t('主要目标') }}
            </span>
          </button>
          <button
            v-for="jd in otherAppliedJds"
            :key="`${jd.state}:${jd.id ?? jd.title}`"
            :class="jd.state"
            type="button"
            :disabled="jd.state !== 'linked' || !jd.id"
            @click="jd.id && $emit('jd', jd.id)"
          >
            <Link2Off v-if="jd.state !== 'linked'" :size="15" aria-hidden="true" />
            <Link v-else :size="15" aria-hidden="true" />
            <span>
              <strong>{{ jobOptionLabel(jd) }}</strong>
              <small v-if="jd.state === 'missing'">{{ $t('引用资产已缺失') }}</small>
            </span>
            <span class="repository-relation-badge">{{ $t('实际投递') }}</span>
          </button>
        </div>
        <p v-else class="repository-section-empty">
          {{ resume.kind === 'generic' ? $t('通用简历，尚未用于投递。') : $t('尚未关联岗位。') }}
        </p>
      </section>

      <section class="repository-section">
        <div class="repository-section-heading">
          <h3>{{ $t('最近投递') }}</h3>
          <button
            v-if="resume.applications.length"
            class="repository-link-action"
            type="button"
            @click="$emit('tracker')"
          >
            {{ $t('查看全部') }}
          </button>
        </div>
        <JobRepositoryApplicationList
          :applications="recentApplications"
          context="resume"
        />
      </section>
    </div>
  </article>
</template>
