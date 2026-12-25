<script setup lang="ts">
import { computed, ref } from "vue";

import type { ApplicationJdOption } from "@desktop/types";
import { shortDate } from "../lib/short-date";
import AddCompanyButton from "./AddCompanyButton.vue";

const props = defineProps<{ jobs: ApplicationJdOption[] }>();
defineEmits<{
  /** Opens everything needed to apply for this job. */
  apply: [jdId: string];
  /** Applies for all the jobs of this column one after another. */
  applyMany: [jdIds: string[]];
  /** The user already applied; only the record is missing. */
  record: [job: ApplicationJdOption];
  openJob: [jdId: string];
}>();

const CARDS = 30;
const limit = ref(CARDS);
const shown = computed(() => props.jobs.slice(0, limit.value));
const left = computed(() => props.jobs.length - shown.value.length);
</script>

<template>
  <section class="tracker-column" :aria-label="$t('待投')">
    <header class="tracker-column-header">
      <div>
        <strong role="heading" aria-level="2">{{ $t('待投') }}</strong>
        <span>{{ $t('保存了还没有投的岗位') }}</span>
      </div>
      <b>{{ jobs.length }}</b>
    </header>
    <div v-if="jobs.length > 1" class="to-apply-queue">
      <button class="small-secondary-button" type="button" @click="$emit('applyMany', jobs.map(({ id }) => id))">
        {{ $tf('连续投递 {count} 个', { count: jobs.length }) }}
      </button>
    </div>
    <div class="tracker-column-list app-scrollbar">
      <article v-for="job in shown" :key="job.id" class="tracker-card to-apply-card">
        <button class="tracker-card-open" type="button" :title="$t('查看岗位')" @click="$emit('openJob', job.id)">
          <span class="tracker-card-heading">
            <span>
              <strong>{{ job.company || job.title }}</strong>
              <span v-if="job.company">{{ job.title }}</span>
              <span v-else-if="job.hint">{{ job.hint }}</span>
            </span>
          </span>
          <span v-if="job.savedAt || job.withoutText" class="tracker-card-meta">
            <span v-if="job.savedAt">{{ $tf('{date} 保存', { date: shortDate(job.savedAt) }) }}</span>
            <span v-if="job.withoutText">{{ $t('描述待补') }}</span>
          </span>
        </button>
        <footer class="to-apply-actions">
          <button class="to-apply-main" type="button"
            :aria-label="$tf('去投递“{job}”', { job: job.title })" @click="$emit('apply', job.id)">{{ $t('去投递') }}</button>
          <button type="button"
            :aria-label="$tf('记录“{job}”的投递', { job: job.title })" @click="$emit('record', job)">{{ $t('记录投递') }}</button>
          <AddCompanyButton v-if="!job.company" :jd-id="job.id" :title="job.title" />
        </footer>
      </article>
      <button v-if="left > 0" class="tracker-column-more" type="button" @click="limit += CARDS">
        {{ $tf('显示更多（还有 {count} 条）', { count: left }) }}
      </button>
      <p v-if="!jobs.length" class="tracker-column-empty">{{ $t('没有待投的岗位。保存岗位后会出现在这里。') }}</p>
    </div>
  </section>
</template>
