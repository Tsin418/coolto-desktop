<script setup lang="ts">
import { Check, Eye, EyeOff, Send } from "@lucide/vue";

import type { FoundJobView } from "@desktop/types";
import { placeLabel, sourceLabel, updatedLabel, yearsLabel } from "./found-job-labels";

defineProps<{ job: FoundJobView; active: boolean; picked: boolean; hideCompany?: boolean }>();
defineEmits<{ open: []; pick: [on: boolean] }>();
</script>

<template>
  <li class="found-job-row" :class="{ active, dismissed: job.dismissed, seen: (job.viewed || job.applied) && !active }">
    <input type="checkbox" tabindex="0" :checked="picked" :disabled="Boolean(job.jdId)" :aria-label="$tf('选择 {title}', { title: job.title })"
      @change="$emit('pick', ($event.target as HTMLInputElement).checked)" />
    <button class="found-job-open" type="button" :data-job="job.id" :aria-current="active ? 'true' : undefined" @click="$emit('open')">
      <span class="found-job-title"><strong>{{ job.title }}</strong><span v-if="job.isNew && !job.jdId" class="found-job-new">{{ $t('新') }}</span></span>
      <small>{{ [hideCompany ? '' : job.company, placeLabel(job)].filter(Boolean).join(' · ') }}</small>
      <span class="found-job-facts">
        <span v-if="job.pay" class="found-job-pay">{{ job.pay }}</span>
        <span v-if="job.years !== null">{{ yearsLabel(job.years) }}</span>
        <span v-if="job.match === 'text'">{{ $t('只在内容里提到') }}</span>
        <span>{{ updatedLabel(job.updatedAt) }}</span>
        <span>{{ sourceLabel(job) }}</span>
        <span v-if="job.applied" class="found-job-saved"><Send :size="11" aria-hidden="true" />{{ $t('已投') }}</span>
        <span v-else-if="job.jdId" class="found-job-saved"><Check :size="11" aria-hidden="true" />{{ $t('已存') }}</span>
        <span v-else-if="job.viewed"><Eye :size="11" aria-hidden="true" />{{ $t('看过') }}</span>
        <span v-if="job.dismissed"><EyeOff :size="11" aria-hidden="true" />{{ $t('不感兴趣') }}</span>
      </span>
    </button>
  </li>
</template>
