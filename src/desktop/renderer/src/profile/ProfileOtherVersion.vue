<script setup lang="ts">
import { computed } from "vue";
import type { ProfileWriteProposal } from "@desktop/types";
import { PROFILE_FORM_FIELDS } from "./profile-form";
import { profileCareerDiffs, profileText } from "./profile-text";

const props = defineProps<{ proposal: ProfileWriteProposal; busy: boolean }>();
defineEmits<{ confirm: []; back: [] }>();

const rows = computed(() => {
  const { current, next } = props.proposal;
  if (!next) return [];
  return [
    ...PROFILE_FORM_FIELDS.filter(({ key }) => current[key] !== next[key])
      .map(({ key, label }) => ({ key: label, before: profileText(current[key]), after: profileText(next[key]) })),
    ...profileCareerDiffs(current, next),
  ];
});
</script>

<template>
  <section class="profile-other-version" aria-live="polite">
    <h3>{{ $t('确认采用另一版本') }}</h3>
    <p class="profile-field-hint">{{ $t('确认后将用另一版本替换当前个人信息。') }}</p>
    <dl class="profile-proposal-changes">
      <div v-for="row in rows" :key="row.key">
        <dt>{{ $t(row.key) }}</dt>
        <dd><span>{{ row.before }}</span><span class="profile-proposal-arrow" aria-hidden="true">→</span><span>{{ row.after }}</span></dd>
      </div>
    </dl>
    <div class="profile-form-actions">
      <button class="secondary-button" type="button" :disabled="busy" @click="$emit('back')">{{ $t('返回修改') }}</button>
      <button class="primary-button" type="button" :disabled="busy" @click="$emit('confirm')">{{ $t(busy ? '正在保存…' : '采用另一版本') }}</button>
    </div>
  </section>
</template>
