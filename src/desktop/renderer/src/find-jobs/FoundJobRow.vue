<script setup lang="ts">
import { Check, EyeOff } from "@lucide/vue";

import type { FoundJobView } from "@desktop/types";
import { placeLabel, sourceLabel, updatedLabel } from "./found-job-labels";

defineProps<{ job: FoundJobView; active: boolean; picked: boolean; hideCompany?: boolean }>();
defineEmits<{ open: []; pick: [on: boolean] }>();
</script>

<template>
  <li class="found-job-row" :class="{ active, dismissed: job.dismissed }">
    <input type="checkbox" tabindex="0" :checked="picked" :disabled="Boolean(job.jdId)" :aria-label="$tf('选择 {title}', { title: job.title })"
      @change="$emit('pick', ($event.target as HTMLInputElement).checked)" />
    <button class="found-job-open" type="button" :data-job="job.id" :aria-current="active ? 'true' : undefined" @click="$emit('open')">
      <span class="found-job-title"><strong>{{ job.title }}</strong><span v-if="job.isNew && !job.jdId" class="found-job-new">{{ $t('新') }}</span></span>
      <small>{{ [hideCompany ? '' : job.company, placeLabel(job)].filter(Boolean).join(' · ') }}</small>
      <span class="found-job-facts">
        <span v-if="job.pay" class="found-job-pay">{{ job.pay }}</span>
        <span>{{ updatedLabel(job.updatedAt) }}</span>
        <span>{{ sourceLabel(job) }}</span>
        <span v-if="job.jdId" class="found-job-saved"><Check :size="11" aria-hidden="true" />{{ $t('已存') }}</span>
        <span v-if="job.dismissed"><EyeOff :size="11" aria-hidden="true" />{{ $t('不感兴趣') }}</span>
      </span>
    </button>
  </li>
</template>
