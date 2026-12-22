<script setup lang="ts">
import { BriefcaseBusiness, Clock3, ExternalLink, FileText, MessageSquareText, NotebookText } from "@lucide/vue";
import { computed } from "vue";

import type { ApplicationRecord, ApplicationReferenceOptions } from "@desktop/types";
import { deliveryResumeFileEntryId } from "../job-assets/use-delivery-resume-files";

const props = defineProps<{
  application: ApplicationRecord;
  references: ApplicationReferenceOptions;
  hasUpcomingInterview: boolean;
  loopsEnabled?: boolean;
}>();
defineEmits<{
  openUrl: [url: string];
  openAsset: [kind: "jd" | "resume", id: string];
  startLoop: [kind: "follow_up" | "briefing"];
  prepareInterview: [];
}>();

// A file can be deleted later; the application keeps its title and content hash.
const fileMissing = computed(() => Boolean(props.application.resumeFileId)
  && !props.references.files?.some((file) => file.id === props.application.resumeFileId));
</script>

<template>
  <button
    v-if="application.targetUrl"
    class="tracker-target-link"
    type="button"
    @click="$emit('openUrl', application.targetUrl)"
  >
    <ExternalLink :size="14" aria-hidden="true" />{{ $t('查看岗位链接') }}
  </button>
  <p v-if="fileMissing" class="tracker-child-hint">
    {{ $t('这份原始简历已从这台电脑删除，投递记录仍保留它的名称和内容指纹。') }}
  </p>
  <div class="tracker-asset-links app-scrollbar">
    <button
      v-if="application.jdId"
      class="secondary-button icon-label"
      type="button"
      @click="$emit('openAsset', 'jd', application.jdId)"
    >
      <BriefcaseBusiness :size="14" aria-hidden="true" />{{ $t('查看 JD') }}
    </button>
    <button
      v-if="application.resumeId"
      class="secondary-button icon-label"
      type="button"
      @click="$emit('openAsset', 'resume', application.resumeId)"
    >
      <FileText :size="14" aria-hidden="true" />{{ $t('查看简历') }}
    </button>
    <button
      v-else-if="application.resumeFileId && !fileMissing"
      class="secondary-button icon-label"
      type="button"
      @click="$emit('openAsset', 'resume', deliveryResumeFileEntryId(application.resumeFileId))"
    >
      <FileText :size="14" aria-hidden="true" />{{ $t('查看原始简历') }}
    </button>
    <button v-if="loopsEnabled && !['offer', 'rejected'].includes(application.status)"
      class="secondary-button icon-label" type="button" @click="$emit('startLoop', 'follow_up')">
      <Clock3 :size="14" aria-hidden="true" />{{ $t('安排跟进') }}
    </button>
    <button
      v-if="application.jdId || application.roleName"
      class="secondary-button icon-label" type="button"
      @click="$emit('prepareInterview')">
      <MessageSquareText :size="14" aria-hidden="true" />{{ $t('准备面试问题') }}
    </button>
    <button v-if="loopsEnabled && hasUpcomingInterview"
      class="secondary-button icon-label" type="button" @click="$emit('startLoop', 'briefing')">
      <NotebookText :size="14" aria-hidden="true" />{{ $t('准备面试简报') }}
    </button>
  </div>
</template>
