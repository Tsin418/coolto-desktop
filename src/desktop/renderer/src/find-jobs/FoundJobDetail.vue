<script setup lang="ts">
import { ArrowLeft, Bookmark, Check, Eye, EyeOff, Globe, Info, Send } from "@lucide/vue";

import type { FoundJobView } from "@desktop/types";
import { shortDate } from "../job-assets/job-repository-labels";
import { fitNotes, placeLabel, sourceLabel, updatedLabel } from "./found-job-labels";
import type { FoundJobText } from "./use-found-job-actions";

defineProps<{ job: FoundJobView; text: FoundJobText | undefined; busy: boolean; myYears: number | null }>();
defineEmits<{
  back: []; save: []; apply: []; openSaved: [jdId: string]; openPage: [url: string]; dismiss: [dismissed: boolean]; again: [];
}>();
</script>

<template>
  <article class="repository-detail found-job-detail" data-testid="found-job-detail">
    <header class="repository-detail-header">
      <button class="found-job-back icon-label" type="button" @click="$emit('back')">
        <ArrowLeft :size="16" aria-hidden="true" />{{ $t('返回列表') }}
      </button>
      <h2>{{ job.title }}</h2>
      <p>{{ [job.company, placeLabel(job)].filter(Boolean).join(' · ') }}</p>
      <div class="repository-detail-actions">
        <button class="primary-button icon-label" type="button" :disabled="busy" data-testid="found-job-apply" @click="$emit('apply')">
          <Send :size="14" aria-hidden="true" />{{ $t('去投递') }}
        </button>
        <button v-if="job.jdId" class="secondary-button icon-label" type="button" @click="$emit('openSaved', job.jdId)">
          <Bookmark :size="14" fill="currentColor" aria-hidden="true" />{{ $t('查看已存岗位') }}
        </button>
        <button v-else class="secondary-button icon-label" type="button" :disabled="busy" data-testid="found-job-save" @click="$emit('save')">
          <Bookmark :size="14" aria-hidden="true" />{{ busy ? $t('正在保存…') : $t('存为岗位') }}
        </button>
        <button class="secondary-button icon-label" type="button" @click="$emit('openPage', job.url)">
          <Globe :size="14" aria-hidden="true" />{{ $t('打开原网页') }}
        </button>
        <button class="secondary-button icon-label" type="button" @click="$emit('dismiss', !job.dismissed)">
          <component :is="job.dismissed ? Eye : EyeOff" :size="14" aria-hidden="true" />{{ job.dismissed ? $t('恢复显示') : $t('不感兴趣') }}
        </button>
      </div>
    </header>
    <div class="repository-detail-scroll app-scrollbar">
      <div class="repository-overview">
        <strong v-if="job.pay">{{ job.pay }}</strong>
        <span>{{ updatedLabel(job.updatedAt) }}</span>
        <span v-if="job.closesAt">{{ $tf('{date} 截止', { date: shortDate(job.closesAt) }) }}</span>
        <span>{{ $tf('来源：{source}', { source: sourceLabel(job) }) }}</span>
      </div>
      <ul v-if="fitNotes(job, myYears).length" class="found-job-fit" data-testid="found-job-fit">
        <li v-for="note in fitNotes(job, myYears)" :key="note.text" :class="{ warning: note.warning }">
          <component :is="note.warning ? Info : Check" :size="12" aria-hidden="true" />{{ note.text }}
        </li>
      </ul>
      <p v-if="job.unsureOfPlace" class="found-job-notice">{{ $t('岗位没有写明具体城市，投递前先确认工作地点。') }}</p>
      <p v-if="job.notice" class="found-job-notice">{{ $t(job.notice) }}</p>
      <p v-if="!text || (!text.text && !text.error)" class="found-job-loading" role="status">{{ $t('正在读取岗位内容…') }}</p>
      <div v-else-if="text.error" class="found-job-problem" role="alert">
        <p>{{ $t(text.error) }}</p>
        <button class="small-secondary-button" type="button" @click="$emit('again')">{{ $t('重试') }}</button>
      </div>
      <!-- Text of other sites: shown as text only. -->
      <div v-else class="found-job-text" data-testid="found-job-text">{{ text.text }}</div>
    </div>
  </article>
</template>
