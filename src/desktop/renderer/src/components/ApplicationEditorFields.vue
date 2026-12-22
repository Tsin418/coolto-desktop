<script setup lang="ts">
import { Plus } from "@lucide/vue";
import { computed } from "vue";
import type { ApplicationRecord, ApplicationReferenceOptions } from "@desktop/types";
import {
  jdSelectOptions,
  resumeChoiceOf,
  resumeFieldsOf,
  resumeSelectOptions,
} from "../tracker/application-asset-options";
import type { ApplicationFormModel } from "../tracker/application-form";
import { useApplicationFormAssets } from "../tracker/use-application-form-assets";
import DialogSelect from "./DialogSelect.vue";
import JobRepositoryJdDialog from "./JobRepositoryJdDialog.vue";
import type { DialogSelectOption } from "./dialog-select-types";
import { translate } from "../i18n/locale";

const props = defineProps<{
  references: ApplicationReferenceOptions;
  /** The application being edited: what it already names stays selectable. */
  current?: ApplicationRecord | undefined;
  includeRejectionReason?: boolean;
  requireReferences?: boolean;
}>();
/** A job or a resume file was added from here. */
const emit = defineEmits<{ referencesChanged: [] }>();

const model = defineModel<ApplicationFormModel>({ required: true });
const assets = useApplicationFormAssets(model, () => props.references, () => emit("referencesChanged"));

const deliveryMethodOptions: DialogSelectOption[] = [
  { value: "manual", label: translate("手动记录") },
  { value: "form_fill", label: translate("网页表单") },
  { value: "email_fill", label: translate("邮件投递") },
  { value: "other", label: translate("其他方式") },
];

const jdOptions = computed<DialogSelectOption[]>(() => [
  { value: "", label: translate(props.requireReferences ? "请选择 JD" : "不关联") },
  ...jdSelectOptions(assets.available.value, model.value.jdId, props.current),
]);
const resumeOptions = computed<DialogSelectOption[]>(() => [
  { value: "", label: translate(props.requireReferences ? "请选择实际投递的简历" : "不关联") },
  ...resumeSelectOptions(assets.available.value, props.current),
]);
const resumeChoice = computed({
  get: () => resumeChoiceOf(model.value),
  set: (choice) => { Object.assign(model.value, resumeFieldsOf(choice)); },
});
</script>

<template>
  <div class="tracker-form-grid">
    <label>
      <span>{{ $t('公司') }}</span>
      <input v-model="model.companyName" maxlength="240" required />
    </label>
    <label>
      <span>{{ $t('岗位') }}</span>
      <input v-model="model.roleName" maxlength="240" required />
    </label>
    <label>
      <span>{{ $t('投递时间') }}</span>
      <input v-model="model.appliedAt" type="datetime-local" required />
    </label>
    <label>
      <span>{{ $t('投递方式') }}</span>
      <DialogSelect v-model="model.deliveryMethod" :options="deliveryMethodOptions" />
    </label>
    <div class="tracker-form-field">
      <label>
        <span>{{ $t('关联 JD') }}</span>
        <DialogSelect v-model="model.jdId" :options="jdOptions" />
      </label>
      <button class="tracker-form-add tracker-form-add-jd" type="button" @click="assets.jd.openCreate()">
        <Plus :size="13" aria-hidden="true" />{{ $t('添加岗位') }}
      </button>
    </div>
    <div class="tracker-form-field">
      <label>
        <span>{{ $t('投递简历') }}</span>
        <DialogSelect v-model="resumeChoice" :options="resumeOptions" />
      </label>
      <button class="tracker-form-add tracker-form-add-file" type="button"
        :disabled="assets.adding.value" @click="assets.addFile">
        <Plus :size="13" aria-hidden="true" />{{ $t('添加 PDF 或 Word 文件') }}
      </button>
    </div>
    <p v-if="assets.error.value" class="tracker-dialog-error tracker-form-wide" role="alert">
      {{ assets.error.value }}
    </p>
    <label class="tracker-form-wide">
      <span>{{ $t('岗位链接') }}</span>
      <input
        v-model="model.targetUrl"
        type="url"
        maxlength="4096"
        placeholder="https://"
      />
    </label>
  </div>

  <details class="tracker-form-more">
    <summary>{{ $t('补充信息') }}</summary>
    <div class="tracker-form-stack">
      <label>
        <span>{{ $t('公司业务') }}</span>
        <textarea v-model="model.companyBusiness" rows="2" maxlength="20000" />
      </label>
      <label>
        <span>{{ $t('岗位摘要') }}</span>
        <textarea v-model="model.roleSummary" rows="2" maxlength="20000" />
      </label>
      <label>
        <span>{{ $t('公司文化') }}</span>
        <textarea v-model="model.companyCulture" rows="2" maxlength="20000" />
      </label>
      <label v-if="includeRejectionReason">
        <span>{{ $t('拒绝原因') }}</span>
        <textarea v-model="model.rejectionReason" rows="2" maxlength="20000" />
      </label>
    </div>
  </details>
  <Teleport v-if="assets.jd.editing.value" to="body">
    <JobRepositoryJdDialog
      :proposal="assets.jd.proposal.value"
      :busy="assets.jd.busy.value"
      :error="assets.jd.error.value"
      @close="assets.jd.close"
      @back="assets.jd.back"
      @save="assets.jd.save"
      @confirm="assets.jd.confirm"
      @existing="assets.jd.openExisting"
    />
  </Teleport>
</template>
