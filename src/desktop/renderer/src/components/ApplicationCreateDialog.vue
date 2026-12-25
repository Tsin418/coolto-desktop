<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type {
  ApplicationCreateInput,
  ApplicationReferenceOptions,
  ApplicationWriteProposal,
} from "@desktop/types";
import {
  prefilledApplicationForm,
  toCreateInput,
} from "../tracker/application-form";
import { useApplicationDefaults } from "../tracker/use-application-defaults";
import ApplicationEditorFields from "./ApplicationEditorFields.vue";
import ApplicationProposalSummary from "./ApplicationProposalSummary.vue";
import DialogMissing from "./DialogMissing.vue";

const props = defineProps<{
  references: ApplicationReferenceOptions;
  initial?: Partial<ApplicationCreateInput> | undefined;
  /** Set only when this job already has an application: the user decides about a second one. */
  proposal?: ApplicationWriteProposal | undefined;
  busy?: boolean;
  error?: string | undefined;
}>();

const emit = defineEmits<{
  close: [];
  save: [input: ApplicationCreateInput];
  confirm: [proposalId: string];
  back: [];
  referencesChanged: [];
}>();

const form = ref(prefilledApplicationForm(props.initial));
// The chosen job already says the company, the role and the link; what the user typed instead is kept.
let filled = { companyName: "", roleName: "", targetUrl: "" };
watch([() => form.value.jdId, () => props.references.jds], ([jdId, jds]) => {
  const jd = jds.find((item) => item.id === jdId);
  if (!jd) return;
  const next = { companyName: (jd.company ?? "").slice(0, 240), roleName: jd.title.slice(0, 240), targetUrl: jd.url ?? "" };
  for (const key of ["companyName", "roleName", "targetUrl"] as const) {
    if (!form.value[key] || form.value[key] === filled[key]) form.value[key] = next[key];
  }
  filled = next;
}, { immediate: true });
let untouched = JSON.stringify(form.value);
// Defaults are not something the user typed, so they do not keep a click beside the form from closing it.
useApplicationDefaults(form, () => props.references, (change) => {
  const clean = JSON.stringify(form.value) === untouched;
  change();
  if (clean) untouched = JSON.stringify(form.value);
});

/** A click beside the dialog is easily made by accident; it must not throw away input. */
function closeFromOutside(): void {
  if (props.busy || props.proposal || JSON.stringify(form.value) !== untouched) return;
  emit("close");
}

const missing = computed(() => [
  ...form.value.companyName.trim() ? [] : ["公司"], ...form.value.roleName.trim() ? [] : ["岗位"],
  ...form.value.appliedAt ? [] : ["投递时间"],
]);
const valid = computed(() => !missing.value.length);
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="closeFromOutside">
    <form
      class="dialog-card tracker-create-dialog"
      role="dialog"
      aria-modal="true"
      :aria-label="$t('记录一次投递')"
      @submit.prevent="proposal
        ? emit('confirm', proposal.id)
        : emit('save', toCreateInput(form))"
    >
      <h2>{{ $t('记录一次投递') }}</h2>
      <p v-if="proposal">{{ $t('这个岗位已经有投递记录，确认是又投了一次再保存。') }}</p>
      <p v-else>{{ $t('公司和岗位必填，其他可以之后再补。') }}</p>
      <ApplicationProposalSummary v-if="proposal" :proposal="proposal" />
      <ApplicationEditorFields
        v-else
        v-model="form"
        :references="references"
        @references-changed="$emit('referencesChanged')"
      />
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <DialogMissing v-if="!proposal" :missing="missing" />
        <button
          class="secondary-button"
          type="button"
          :disabled="busy"
          @click="proposal ? $emit('back') : $emit('close')"
        >
          {{ proposal ? $t('返回修改') : $t('取消') }}
        </button>
        <button class="primary-button" type="submit" :disabled="busy || !valid">
          {{ busy ? $t('正在保存…') : proposal ? $t('仍要保存') : $t('保存') }}
        </button>
      </div>
    </form>
  </div>
</template>
