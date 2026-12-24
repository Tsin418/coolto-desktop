<script setup lang="ts">
import type { ApplyReferral } from "@desktop/types";

defineProps<{ modelValue: ApplyReferral }>();
defineEmits<{ "update:modelValue": [value: ApplyReferral]; save: [] }>();
</script>

<template>
  <section class="apply-section apply-fields" data-testid="apply-referral">
    <label class="apply-field">
      <span>{{ $t('内推人') }}</span>
      <input :value="modelValue.contact" maxlength="240" autocomplete="off" :placeholder="$t('可不填')" @change="$emit('save')"
        @input="$emit('update:modelValue', { ...modelValue, contact: ($event.target as HTMLInputElement).value })">
    </label>
    <label class="apply-field">
      <span>{{ $t('内推码') }}</span>
      <input :value="modelValue.code" maxlength="240" autocomplete="off" :placeholder="$t('可不填')" @change="$emit('save')"
        @input="$emit('update:modelValue', { ...modelValue, code: ($event.target as HTMLInputElement).value })">
    </label>
  </section>
</template>
