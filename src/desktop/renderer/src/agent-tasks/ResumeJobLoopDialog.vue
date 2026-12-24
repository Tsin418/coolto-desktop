<script setup lang="ts">
import { Search, X } from "@lucide/vue";

import type { DesktopApi, JobRepositoryResume } from "@desktop/types";
import DialogSelect from "../components/DialogSelect.vue";
import JobSourceFields from "./JobSourceFields.vue";
import TaskDialogActions from "./TaskDialogActions.vue";
import TaskReview from "./TaskReview.vue";
import { loopExpiry1_7_30Options } from "./loop-select-options";
import { proposalReview } from "./proposal-review";
import { useResumeJobLoopDialog } from "./use-resume-job-loop-dialog";
import { useLoopDialogFocus } from "./use-loop-dialog-focus";

const props = defineProps<{ api: DesktopApi; resume: JobRepositoryResume }>();
const emit = defineEmits<{ close: []; started: [taskId: string] }>();
const state = useResumeJobLoopDialog({
  api: props.api, resume: props.resume, started: (taskId) => emit("started", taskId),
});
const expiryOptions = loopExpiry1_7_30Options();
function dismiss(): void { if (!state.busy.value) emit("close"); }
const focus = useLoopDialogFocus(dismiss);
</script>

<template>
  <div class="dialog-backdrop loop-dialog-backdrop" @mousedown.self="dismiss">
    <section ref="dialog" class="dialog-card loop-dialog app-scrollbar" role="dialog" aria-modal="true"
      aria-labelledby="resume-loop-title" @keydown="focus.keydown">
      <header class="loop-dialog-header">
        <div><span class="loop-dialog-icon"><Search :size="17" aria-hidden="true" /></span>
          <div><h2 id="resume-loop-title">{{ $t('用此简历自动找岗') }}</h2>
            <p>{{ $t('在后台找岗位、比对并填好申请，提交由你自己点。') }}</p></div></div>
        <button class="icon-button" type="button" :aria-label="$t('关闭')" :title="$t('关闭')" @click="dismiss"><X :size="17" aria-hidden="true" /></button>
      </header>

      <form v-if="state.stage.value === 'configure'" class="loop-form" @submit.prevent="state.review">
        <div class="loop-locked-asset"><span>{{ $t('已选简历') }}</span><strong>{{ resume.entry.displayTitle }}</strong>
          <small>{{ $t('任务会一直用这一版简历') }}</small></div>
        <label><span>{{ $t('要做什么') }}</span><input v-model="state.form.goal" data-loop-initial-focus maxlength="4000" required /></label>
        <JobSourceFields :sources="state.sources" />
        <label><span>{{ $t('公司自己的申请网站（可选）') }}</span>
          <input v-model="state.form.applicationDomains" :placeholder="$t('例如 careers.company.com，多个用逗号分隔')" /></label>
        <label><span>{{ $t('最多运行多久') }}</span><DialogSelect
          :model-value="String(state.form.validDays)"
          :options="expiryOptions"
          @update:model-value="state.form.validDays = Number($event)"
        /></label>
      </form>
      <TaskReview v-else-if="state.proposal.value" class="loop-review" :review="proposalReview(state.proposal.value)" />
      <p v-if="state.error.value" class="form-error" role="alert">{{ $t(state.error.value) }}</p>
      <TaskDialogActions :stage="state.stage.value" :busy="state.busy.value"
        @cancel="dismiss" @back="state.edit" @next="state.review" @start="state.start" />
    </section>
  </div>
</template>
