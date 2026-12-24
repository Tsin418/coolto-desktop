<script setup lang="ts">
import type { ProfileFormDraft } from "./profile-form";

type TextKey = { [Key in keyof ProfileFormDraft]: ProfileFormDraft[Key] extends string ? Key : never }[keyof ProfileFormDraft];

defineProps<{
  field: TextKey; label: string; value: string; disabled: boolean;
  error?: string | undefined; hint?: string; placeholder?: string; type?: string; autocomplete?: string;
  required?: boolean; maxlength?: number;
}>();
const emit = defineEmits<{ update: [field: TextKey, value: string] }>();
</script>

<template>
  <label class="profile-form-field">
    <span>{{ $t(label) }}<b v-if="required" aria-hidden="true"> *</b></span>
    <input
      :data-profile-field="field" :type="type ?? 'text'" :value="value" :disabled="disabled" :maxlength="maxlength ?? 600"
      :autocomplete="autocomplete ?? 'off'" :placeholder="placeholder && $t(placeholder)" :aria-required="required"
      :aria-invalid="Boolean(error)" :aria-describedby="error ? `profile-error-${field}` : hint ? `profile-hint-${field}` : undefined"
      @input="emit('update', field, ($event.target as HTMLInputElement).value)"
    >
    <small v-if="error" :id="`profile-error-${field}`" class="profile-field-error" aria-hidden="true">{{ $t(error) }}</small>
    <small v-else-if="hint" :id="`profile-hint-${field}`" class="profile-field-hint">{{ $t(hint) }}</small>
  </label>
</template>
