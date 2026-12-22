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
import ApplicationEditorFields from "./ApplicationEditorFields.vue";
import ApplicationProposalSummary from "./ApplicationProposalSummary.vue";

const props = defineProps<{
  references: ApplicationReferenceOptions;
  initial?: Partial<ApplicationCreateInput> | undefined;
  proposal?: ApplicationWriteProposal | undefined;
  busy?: boolean;
  error?: string | undefined;
}>();

const emit = defineEmits<{
  close: [];
  review: [input: ApplicationCreateInput];
  confirm: [proposalId: string];
  back: [];
  referencesChanged: [];
}>();

const form = ref(prefilledApplicationForm(props.initial));
// The chosen job already says the company and the role; what was typed is kept.
watch([() => form.value.jdId, () => props.references.jds], ([jdId, jds]) => {
  const jd = jds.find((item) => item.id === jdId);
  if (!jd) return;
  form.value.companyName ||= (jd.company ?? "").slice(0, 240);
  form.value.roleName ||= jd.title.slice(0, 240);
}, { immediate: true });
const untouched = JSON.stringify(form.value);

/** A click beside the dialog is easily made by accident; it must not throw away input. */
function closeFromOutside(): void {
  if (props.busy || props.proposal || JSON.stringify(form.value) !== untouched) return;
  emit("close");
}

const valid = computed(
  () => Boolean(
    form.value.companyName.trim()
    && form.value.roleName.trim()
    && form.value.appliedAt
    && form.value.jdId
    && (form.value.resumeId || form.value.resumeFileId),
  ),
);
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
        : emit('review', toCreateInput(form))"
    >
      <h2>{{ $t('记录一次投递') }}</h2>
      <p v-if="proposal">{{ $t('请核对关联的岗位和简历，再确认。') }}</p>
      <p v-else>{{ $t('投递完成后记录；岗位和实际投递的简历都要选。') }}</p>
      <p v-if="!proposal && !references.jds.length">{{ $t('还没有保存的岗位，请先在下面添加岗位。') }}</p>
      <ApplicationProposalSummary v-if="proposal" :proposal="proposal" />
      <ApplicationEditorFields
        v-else
        v-model="form"
        :references="references"
        require-references
        @references-changed="$emit('referencesChanged')"
      />
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button
          class="secondary-button"
          type="button"
          :disabled="busy"
          @click="proposal ? $emit('back') : $emit('close')"
        >
          {{ proposal ? $t('返回修改') : $t('取消') }}
        </button>
        <button class="primary-button" type="submit" :disabled="busy || !valid">
          {{ busy ? $t('正在处理…') : proposal ? $t('确认并保存') : $t('检查投递信息') }}
        </button>
      </div>
    </form>
  </div>
</template>
