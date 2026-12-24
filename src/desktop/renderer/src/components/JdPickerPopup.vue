<script setup lang="ts">
import { computed, onMounted, ref } from "vue";

import type { JobRepositoryJd } from "@desktop/types";
import { useLoopDialogFocus } from "../agent-tasks/use-loop-dialog-focus";
import type { ChatJob } from "../chat/job-steps";
import { jobSubtitle } from "../job-assets/job-repository-labels";
import { desktopApi } from "../lib/desktop-api";

const props = defineProps<{ title: string }>();
const emit = defineEmits<{
  select: [job: ChatJob];
  /** Add a job from a link or a pasted text; needs no model. */
  add: [];
  close: [];
}>();
/** A list this short is read faster than it is searched. */
const SEARCH_FROM = 8;
const focus = useLoopDialogFocus(() => emit("close"));
const jobs = ref<JobRepositoryJd[]>([]);
const loading = ref(true);
const failed = ref(false);
const query = ref("");
const shown = computed(() => {
  const words = query.value.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return jobs.value.filter((job) => {
    const text = `${job.title} ${jobSubtitle(job)}`.toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
});

onMounted(async () => {
  try {
    jobs.value = (await desktopApi.jobAssets.get()).jds.filter((job) => !job.archived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
});

function pick({ id, title, company, rawText }: JobRepositoryJd): void {
  emit("select", { jdId: id, title, company, ...(rawText?.trim() === "" ? { lacksText: true } : {}) });
}
</script>

<template>
  <div class="resume-picker-backdrop" @click.self="$emit('close')">
    <div
      ref="dialog"
      class="resume-picker jd-picker"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jd-picker-title"
      data-testid="jd-picker"
      @keydown="focus.keydown"
    >
      <p id="jd-picker-title" class="resume-picker-title" tabindex="-1" data-loop-initial-focus>{{ props.title }}</p>
      <input
        v-if="jobs.length >= SEARCH_FROM"
        v-model="query"
        class="jd-picker-search"
        type="search"
        :placeholder="$t('搜索公司或岗位')"
        :aria-label="$t('搜索公司或岗位')"
      />
      <p v-if="loading" class="resume-picker-loading">{{ $t('加载中…') }}</p>
      <p v-else-if="failed" class="resume-picker-loading" role="alert">{{ $t('岗位没有读取成功，请关闭后重试。') }}</p>
      <p v-else-if="jobs.length === 0" class="resume-picker-loading">{{ $t('还没有保存的岗位。先粘贴一个岗位，再回来选择。') }}</p>
      <p v-else-if="shown.length === 0" class="resume-picker-loading">{{ $t('没有找到匹配的岗位') }}</p>
      <ul v-else class="resume-picker-list app-scrollbar">
        <li v-for="job in shown" :key="job.id">
          <button class="resume-picker-item jd-picker-item" type="button" data-testid="jd-picker-item" @click="pick(job)">
            <span class="resume-picker-item-title">{{ job.title }}</span>
            <span class="resume-picker-item-meta">{{ jobSubtitle(job) }}</span>
          </button>
        </li>
      </ul>
      <button v-if="!loading" class="secondary-button jd-picker-add" type="button" @click="$emit('add')">
        {{ $t('粘贴岗位') }}
      </button>
    </div>
  </div>
</template>
