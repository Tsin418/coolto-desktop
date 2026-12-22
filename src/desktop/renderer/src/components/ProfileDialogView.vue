<script setup lang="ts">
import { computed } from "vue";

import type { ProfileContactView } from "@desktop/types";
import { PROFILE_FORM_FIELDS } from "../profile/profile-form";
import type { ResumeContactField } from "../../../../resume/contracts/profile-contact";
import {
  careerStageText,
  languageText,
  missingResumeFields,
  profileText,
  profileYearsText,
  resumeStyleText,
  targetsText,
} from "../profile/profile-text";
import { translate, translateFormat } from "../i18n/locale";

const props = defineProps<{ profile: ProfileContactView }>();
const emit = defineEmits<{ close: []; edit: [field?: ResumeContactField] }>();

const missing = computed(() => missingResumeFields(props.profile));
const missingText = computed(() => translateFormat("生成简历前还需要填写：{fields}", {
  fields: missing.value.map((field) => translate(field.label)).join(translate("、")),
}));
</script>

<template>
  <div class="profile-dialog-stage">
    <div class="profile-view profile-dialog-scroll app-scrollbar">
      <p v-if="missing.length" class="profile-missing" role="note">
        <span>{{ missingText }}</span>
        <button class="small-secondary-button" type="button" @click="emit('edit', missing[0]!.key)">{{ $t('去填写') }}</button>
      </p>
      <div class="profile-view-subsection">
        <h3>{{ $t('联系方式') }}</h3>
        <dl><div v-for="field in PROFILE_FORM_FIELDS" :key="field.key"><dt>{{ $t(field.label) }}</dt><dd>{{ profileText(profile[field.key]) }}</dd></div></dl>
      </div>
      <div class="profile-view-subsection">
        <h3>{{ $t('当前职业') }}</h3>
        <dl>
          <div><dt>{{ $t('职位 / 公司') }}</dt><dd>{{ [profile.currentTitle, profile.currentCompany].filter(Boolean).join(' · ') || $t('未填写') }}</dd></div>
          <div><dt>{{ $t('工作年限') }}</dt><dd>{{ profileText(profileYearsText(profile.yearsOfExperience)) }}</dd></div>
          <div><dt>{{ $t('职业阶段') }}</dt><dd>{{ careerStageText(profile.careerStage) }}</dd></div>
        </dl>
      </div>
      <div class="profile-view-subsection">
        <h3>{{ $t('求职目标') }}</h3>
        <p class="profile-view-targets">{{ targetsText(profile.careerTargets ?? null) }}</p>
      </div>
      <div class="profile-view-subsection">
        <h3>{{ $t('简历默认值') }}</h3>
        <dl>
          <div><dt>{{ $t('语言') }}</dt><dd>{{ languageText(profile.preferredLanguage) }}</dd></div>
          <div><dt>{{ $t('风格') }}</dt><dd>{{ resumeStyleText(profile.resumeStyle) }}</dd></div>
        </dl>
      </div>
    </div>
    <footer class="profile-dialog-footer">
      <div class="dialog-actions">
        <button class="secondary-button" type="button" data-profile-initial-focus @click="emit('close')">{{ $t('关闭') }}</button>
        <button class="primary-button" type="button" @click="emit('edit')">{{ $t('编辑') }}</button>
      </div>
    </footer>
  </div>
</template>
