<script setup lang="ts">
import { Plus, Star } from "@lucide/vue";
import { computed } from "vue";
import type { ApplicationRecord, ApplicationReferenceOptions } from "@desktop/types";
import {
  jdSelectOptions,
  resumeChoiceOf,
  resumeFieldsOf,
  resumeSelectOptions,
} from "../tracker/application-asset-options";
import type { ApplicationFormModel } from "../tracker/application-form";
import { deliveryLabel } from "../tracker/application-labels";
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
}>();
/** A job or a resume file was added from here. */
const emit = defineEmits<{ referencesChanged: [] }>();

const model = defineModel<ApplicationFormModel>({ required: true });
const assets = useApplicationFormAssets(model, () => props.references, () => emit("referencesChanged"));

const deliveryMethodOptions: DialogSelectOption[] = (["manual", "platform_chat", "form_fill", "email_fill",
  "referral", "headhunter", "offline", "other"] as const)
  .map((value) => ({ value, label: deliveryLabel(value) }));

// Without a saved job, company and role are kept as one; a linked job cannot be taken away again.
const jdOptions = computed<DialogSelectOption[]>(() => [
  ...props.current?.jdId ? [] : [{ value: "", label: translate("不选，按填写的公司和岗位保存") }],
  ...jdSelectOptions(assets.available.value, model.value.jdId, props.current),
]);
const resumeOptions = computed<DialogSelectOption[]>(() => [
  { value: "", label: translate("没有用到简历") },
  ...resumeSelectOptions(assets.available.value, props.current),
]);
const withReferral = computed(() =>
  model.value.deliveryMethod === "referral" || Boolean(model.value.referralCode));
/** Offered, never chosen on its own: what was sent is for the user to say. */
const preferred = computed(() => props.current ? undefined
  : assets.available.value.files?.find((file) => file.preferred && file.id !== model.value.resumeFileId));
const usePreferred = (): void => {
  Object.assign(model.value, { resumeId: "", resumeFileId: preferred.value!.id });
};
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
      <!-- A record made from a notice or a table may have no date; nobody should have to invent one. -->
      <input v-model="model.appliedAt" type="datetime-local" max="9999-12-31T23:59" :required="current?.appliedAt !== null" />
    </label>
    <label>
      <span>{{ $t('投递方式') }}</span>
      <DialogSelect v-model="model.deliveryMethod" :options="deliveryMethodOptions" />
    </label>
    <div class="tracker-form-field">
      <label>
        <span>{{ $t('已保存的岗位') }}</span>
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
      <button v-if="preferred" class="tracker-form-add tracker-form-use-preferred" type="button"
        :title="preferred.title" @click="usePreferred">
        <Star :size="13" aria-hidden="true" />{{ $t('用首选简历') }}
      </button>
      <button class="tracker-form-add tracker-form-add-file" type="button"
        :disabled="assets.adding.value" @click="assets.addFile">
        <Plus :size="13" aria-hidden="true" />{{ $t('添加 PDF 或 Word 文件') }}
      </button>
    </div>
    <p v-if="assets.error.value" class="tracker-dialog-error tracker-form-wide" role="alert">
      {{ assets.error.value }}
    </p>
    <label :class="{ 'tracker-form-wide': !withReferral }">
      <span>{{ $t('联系人') }}</span>
      <input v-model="model.contact" maxlength="240" :placeholder="$t('招聘方、猎头或内推人')" />
    </label>
    <label v-if="withReferral">
      <span>{{ $t('内推码') }}</span>
      <input v-model="model.referralCode" maxlength="240" />
    </label>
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
