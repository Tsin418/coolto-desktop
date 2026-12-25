<script setup lang="ts">
import { computed, ref, watch } from "vue";

import ApplyAnswers from "./ApplyAnswers.vue";
import ApplyDeliveryRules from "./ApplyDeliveryRules.vue";
import ApplyFooter from "./ApplyFooter.vue";
import ApplyJobHeader from "./ApplyJobHeader.vue";
import ApplyMailFields from "./ApplyMailFields.vue";
import ApplyReferralFields from "./ApplyReferralFields.vue";
import ApplyResumePicker from "./ApplyResumePicker.vue";
import ApplyTextEditor from "./ApplyTextEditor.vue";
import ApplyWayPicker from "./ApplyWayPicker.vue";
import { carriedResume, type ApplyCarried } from "./apply-carry";
import { useApplyActions } from "./use-apply-actions";
import { useFillPadLink } from "./use-fill-pad-link";
import { useApplyJob } from "./use-apply-job";
import { useApplyText } from "./use-apply-text";
import "../styles/apply-job.css";
import "../styles/apply-job-fields.css";

/** Everything one application needs in one place: resume, message, common answers, where to apply, and the record. */
const props = defineProps<{ jdId: string; carried?: ApplyCarried | undefined }>();
const emit = defineEmits<{
  close: [];
  /** The application is recorded; the shell shows it. */
  recorded: [applicationId: string, jobName: string];
  /** The resume or way the user picked or applied with, which the next job of a queue starts from. */
  used: [used: ApplyCarried];
  /** Starts a chat about this job, for example to write a resume for it. */
  startChat: [action: "generate" | "match", jdId: string, title: string, company?: string | null];
}>();

const panel = useApplyJob(props.jdId, props.carried, (used) => emit("used", used));
const { error, job, load, loading, ready, resume, resumes, way } = panel;
const jobName = computed(() => `${job.value?.title ?? ""}\n${job.value?.company ?? ""}`);
const text = useApplyText({ jdId: props.jdId, way, ready, jobName, resume: computed(() => resume.value?.choice) });

const typedName = ref<string>();
const attachmentName = computed({
  get: () => typedName.value ?? ready.value?.attachmentName ?? "",
  set: (value: string) => { typedName.value = value; },
});
const pickedRecipient = ref<string>();
const recipient = computed({
  get: () => ready.value?.emails.find((email) => email === pickedRecipient.value) ?? job.value?.delivery.email ?? null,
  set: (value: string | null) => { pickedRecipient.value = value ?? undefined; },
});
const actions = useApplyActions({
  job, way, resume, text, jobName, attachmentName, recipient,
  recorded, referral: panel.sentReferral, saveReferral: panel.saveReferral, filling: () => emit("close"),
});
function recorded(applicationId: string, companyName: string): void {
  const own = carriedResume(resume.value);
  emit("used", { way: way.value, ...(own ? { resume: own } : {}) });
  emit("recorded", applicationId, companyName);
}
watch(way, () => { actions.done.value = ""; actions.error.value = ""; });

const openFillPad = useFillPadLink(panel, text, actions.error);

function writeResume(): void {
  if (job.value) emit("startChat", "generate", job.value.id, job.value.title, job.value.company);
}
</script>

<template>
  <section class="apply-job-panel" data-testid="apply-job-panel" :aria-busy="loading">
    <ApplyJobHeader :job="job" @close="emit('close')" @fill-pad="openFillPad" @open="actions.openJobPage" @open-outside="actions.openOutside" @copy-link="job?.sourceUrl && actions.copy(job.sourceUrl)" />
    <slot name="queue" :applied="Boolean(job?.applications.length)" />
    <div class="apply-scroll app-scrollbar">
      <p v-if="loading && !job" class="apply-note">{{ $t('正在读取…') }}</p>
      <div v-else-if="error || !job || !ready" class="apply-problem" role="alert">
        <p>{{ $t(error || '这个岗位已经不在了，可能刚被删除。') }}</p>
        <button v-if="error" class="secondary-button" type="button" @click="load">{{ $t('重试') }}</button>
      </div>
      <template v-if="job && ready">
        <ApplyDeliveryRules :job="job" :emails="ready.emails" @saved="load" />
        <ApplyWayPicker :model-value="way" @update:model-value="panel.pickWay" />
        <ApplyReferralFields v-if="panel.showReferral.value" :model-value="panel.referral.value"
          @update:model-value="panel.typeReferral" @save="panel.saveReferral" />
        <ApplyResumePicker
          :options="resumes" :chosen="resume" :busy="actions.busy.value === 'export'" :exported="actions.exported.value"
          :describe="job.rawText.trim() ? undefined : job.id"
          @pick="panel.pickResume" @upload="panel.uploadResume" @write="writeResume"
          @export="actions.exportResume" @show="actions.showExport"
        />
        <ApplyMailFields
          v-if="way === 'email'" v-model:recipient="recipient" v-model:attachment-name="attachmentName"
          :subject="text.text.value.subject" :emails="ready.emails" :job-name="jobName" :unnamed="ready.unnamed"
          @update:subject="text.edit({ subject: $event })" @copy="actions.copy"
          :has-resume="Boolean(resume)" :exported="Boolean(actions.exported.value)" :busy="Boolean(actions.busy.value)" @copy-file="actions.copyResumeFile" @show-file="actions.showResumeFile"
        />
        <ApplyTextEditor :key="way" :way="way" :text="text" @copy="actions.copy" />
        <ApplyAnswers v-if="way === 'web'" :url="job.sourceUrl" @copy="actions.copy" />
      </template>
    </div>
    <ApplyFooter v-if="job && ready" :job="job" :way="way" :resume="resume" :actions="actions" @saved="load" />
  </section>
</template>
