<script setup lang="ts">
import { computed, nextTick, ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import { JOB_TYPE_LABELS } from "../../../../profile/profile-extra-labels";
import { PROFILE_JOB_TYPES } from "../../../../profile/profile-extras";
import DialogSelect from "../components/DialogSelect.vue";
import ProfileSyncBanner from "../components/ProfileSyncBanner.vue";
import ProfileTargetEditor from "../components/ProfileTargetEditor.vue";
import { joinWords, translate } from "../i18n/locale";
import type { ProfileFormSection } from "./open-profile-dialog";
import { PROFILE_FORM_FIELDS, type ProfileFormDraft } from "./profile-form";
import { useProfileSelectOptions } from "./profile-select-options";
import { missingResumeFields } from "./profile-text";
import ProfileEducation from "./ProfileEducation.vue";
import ProfileOtherVersion from "./ProfileOtherVersion.vue";
import ProfileTextField from "./ProfileTextField.vue";
import type { useProfileForm } from "./use-profile-form";

const props = defineProps<{
  api: DesktopApi;
  state: ReturnType<typeof useProfileForm>;
  /** Opened because a resume needs them: then they cannot stay empty. */
  contactRequired?: boolean;
  openExperiences?: (() => void) | undefined;
}>();
const emit = defineEmits<{ saved: [] }>();
const {
  profile, draft, errors, busy, error, otherVersion,
  load, set, addTarget, updateTarget, removeTarget, setPrimary, save, showOtherVersion, takeOtherVersion,
} = props.state;
const form = ref<HTMLFormElement>();
const { careerStageOptions, languageOptions, resumeStyleOptions, workModeOptions, bulletStyleOptions } = useProfileSelectOptions(draft);
const missing = computed(() => profile.value ? missingResumeFields(profile.value) : []);
const missingNames = computed(() => joinWords(missing.value.map((field) => translate(field.label))));

const setText = (field: keyof ProfileFormDraft, value: string): void => set(field, value as never);
function toggleJobType(type: string): void {
  const chosen = draft.value!.jobTypes;
  set("jobTypes", chosen.includes(type) ? chosen.filter((item) => item !== type) : [...chosen, type]);
}

async function submit(): Promise<void> {
  if (await save(props.contactRequired === true)) return emit("saved");
  await nextTick();
  form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}
function focusField(field: string | undefined): void {
  const found = field ? form.value?.querySelector<HTMLElement>(`[data-profile-field="${field}"]`) : undefined;
  (found?.querySelector<HTMLElement>("input, button") ?? found)?.focus();
}
function showSection(section: ProfileFormSection): void {
  const found = form.value?.querySelector<HTMLElement>(`[data-profile-section="${section}"]`);
  found?.scrollIntoView({ block: "start" });
  found?.querySelector<HTMLElement>("input, button")?.focus({ preventScroll: true });
}
defineExpose({ focusField, showSection });
</script>

<template>
  <form ref="form" class="profile-form page-fields" novalidate :aria-label="$t('个人信息')" @submit.prevent="submit">
    <p v-if="error" class="profile-form-error" role="alert">
      {{ $t(error) }} <button v-if="!draft" class="profile-link" type="button" :disabled="busy" @click="load">{{ $t('重试') }}</button>
    </p>
    <p v-if="!draft && !error" class="profile-field-hint" role="status">{{ $t('正在加载个人信息…') }}</p>
    <ProfileOtherVersion v-if="otherVersion" :proposal="otherVersion" :busy="busy" @confirm="takeOtherVersion" @back="otherVersion = undefined" />
    <template v-else-if="draft && profile">
      <ProfileSyncBanner
        v-if="profile.syncStatus === 'conflict' || profile.syncStatus === 'failed'"
        :status="profile.syncStatus" :busy="busy" @accept-server="showOtherVersion"
      />
      <p v-if="missing.length" class="profile-missing" role="note">
        <span>{{ $tf('生成简历前还需要填写：{fields}', { fields: missingNames }) }}</span>
        <button class="small-secondary-button" type="button" @click="focusField(missing[0]!.key)">{{ $t('去填写') }}</button>
      </p>

      <section class="profile-section" data-profile-section="contact">
        <h3>{{ $t('基本信息') }}</h3>
        <p class="profile-field-hint">{{ $t('姓名、电话和邮箱会写在每份简历的开头，也用来填网申表。') }}</p>
        <div class="profile-form-grid">
          <ProfileTextField
            v-for="field in PROFILE_FORM_FIELDS" :key="field.key" :field="field.key" :label="field.label"
            :value="draft[field.key]" :disabled="busy" :error="errors[field.key]" :type="field.type ?? 'text'"
            :autocomplete="field.autocomplete" :required="field.required && contactRequired" @update="setText"
          />
        </div>
      </section>

      <section class="profile-section" data-profile-section="job">
        <h3>{{ $t('求职条件') }}</h3>
        <p class="profile-field-hint">{{ $t('找岗位时会用这些条件开始，填表时也会用到。') }}</p>
        <div data-profile-field="careerTargets">
          <ProfileTargetEditor :targets="draft.careerTargets" :disabled="busy" :error="errors.careerTargets" @add="addTarget" @update="updateTarget" @remove="removeTarget" @primary="setPrimary" />
        </div>
        <fieldset class="profile-choices" :disabled="busy">
          <legend>{{ $t('求职类型') }}</legend>
          <label v-for="type in PROFILE_JOB_TYPES" :key="type">
            <input type="checkbox" :checked="draft.jobTypes.includes(type)" @change="toggleJobType(type)">
            <span>{{ $t(JOB_TYPE_LABELS[type]) }}</span>
          </label>
        </fieldset>
        <div class="profile-form-grid">
          <label class="profile-form-field"><span>{{ $t('工作方式') }}</span><DialogSelect :model-value="draft.workMode" :options="workModeOptions" :disabled="busy" @update:model-value="set('workMode', $event)" /></label>
          <ProfileTextField field="expectedSalary" label="期望薪资" placeholder="例如：25-30K × 14 薪" hint="只写期望值，不要写现在的薪资" :maxlength="120" :value="draft.expectedSalary" :disabled="busy" :error="errors.expectedSalary" @update="setText" />
          <ProfileTextField field="availability" label="到岗时间" placeholder="例如：两周内" :maxlength="120" :value="draft.availability" :disabled="busy" :error="errors.availability" @update="setText" />
        </div>
      </section>

      <section class="profile-section" data-profile-section="application">
        <h3>{{ $t('网申资料') }}</h3>
        <p class="profile-field-hint">{{ $t('网申表里常要填的内容。证件号码、性别、生日这些不会保存，由你在网页上填写。') }}</p>
        <div class="profile-form-grid">
          <ProfileTextField field="currentTitle" label="当前职位" :maxlength="120" :value="draft.currentTitle" :disabled="busy" @update="setText" />
          <ProfileTextField field="currentCompany" label="当前公司" :maxlength="120" :value="draft.currentCompany" :disabled="busy" @update="setText" />
          <ProfileTextField field="yearsOfExperience" label="工作年限" type="number" :value="draft.yearsOfExperience" :disabled="busy" :error="errors.yearsOfExperience" @update="setText" />
          <label class="profile-form-field"><span>{{ $t('职业阶段') }}</span><DialogSelect :model-value="draft.careerStage" :options="careerStageOptions" :disabled="busy" @update:model-value="set('careerStage', $event)" /></label>
          <ProfileTextField field="languages" label="语言能力" placeholder="例如：英语 CET-6，粤语" hint="多个内容用逗号隔开。" :value="draft.languages" :disabled="busy" :error="errors.languages" @update="setText" />
          <ProfileTextField field="certificates" label="证书" placeholder="例如：注册会计师，PMP" hint="多个内容用逗号隔开。" :value="draft.certificates" :disabled="busy" :error="errors.certificates" @update="setText" />
        </div>
        <ProfileEducation :api="api" :open-experiences="openExperiences" />
      </section>

      <section class="profile-section" data-profile-section="writing">
        <h3>{{ $t('简历写法') }}</h3>
        <p class="profile-field-hint">{{ $t('之后生成的简历默认使用。在对话里说一声，就可以只改这一次。') }}</p>
        <div class="profile-form-grid">
          <label class="profile-form-field"><span>{{ $t('默认语言') }}</span><DialogSelect :model-value="draft.preferredLanguage" :options="languageOptions" :disabled="busy" @update:model-value="set('preferredLanguage', $event)" /></label>
          <label class="profile-form-field"><span>{{ $t('默认风格') }}</span><DialogSelect :model-value="draft.resumeStyle" :options="resumeStyleOptions" :disabled="busy" @update:model-value="set('resumeStyle', $event)" /></label>
          <label class="profile-form-field"><span>{{ $t('要点写法') }}</span><DialogSelect :model-value="draft.resumeBulletStyle" :options="bulletStyleOptions" :disabled="busy" @update:model-value="set('resumeBulletStyle', $event)" /></label>
          <ProfileTextField field="resumeAvoidTerms" label="避用词" placeholder="例如：赋能，抓手" hint="这些词不会出现在新简历里，多个用逗号隔开。" :value="draft.resumeAvoidTerms" :disabled="busy" :error="errors.resumeAvoidTerms" @update="setText" />
        </div>
      </section>
      <footer class="profile-form-footer"><slot name="footer" /></footer>
    </template>
  </form>
</template>
