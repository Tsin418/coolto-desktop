<script setup lang="ts">
import { Plus, Star, Trash2 } from "@lucide/vue";
import type { ProfileTargetDraft } from "../profile/profile-form";

type TargetField = "role" | "industries" | "locations";
defineProps<{
  targets: ProfileTargetDraft[];
  disabled?: boolean;
  error?: string | undefined;
}>();
const emit = defineEmits<{
  add: [];
  remove: [id: string];
  primary: [id: string];
  update: [id: string, field: TargetField, value: string];
}>();
const FIELDS: ReadonlyArray<{ key: TargetField; label: string; example: string }> = [
  { key: "role", label: "目标岗位", example: "例如：产品经理" },
  { key: "locations", label: "城市", example: "先写最想去的，用逗号隔开" },
  { key: "industries", label: "行业", example: "可不填，用逗号隔开" },
];
</script>

<template>
  <div class="profile-targets">
    <div v-for="target in targets" :key="target.id" class="profile-target-row">
      <div class="profile-target-fields">
        <label v-for="field in FIELDS" :key="field.key" class="profile-form-field">
          <span>{{ $t(field.label) }}</span>
          <input
            :value="target[field.key]" :maxlength="field.key === 'role' ? 120 : 600" :placeholder="$t(field.example)"
            autocomplete="off" :disabled="disabled" :aria-invalid="Boolean(error)"
            @input="emit('update', target.id, field.key, ($event.target as HTMLInputElement).value)"
          >
        </label>
      </div>
      <small v-if="!target.role.trim() && (target.locations.trim() || target.industries.trim())" class="profile-field-hint">
        {{ $t('还没填目标岗位。补上后，找岗位和匹配才知道找什么。') }}</small>
      <div v-if="targets.length > 1" class="profile-target-actions">
        <span v-if="target.isPrimary" class="profile-primary-label icon-label"><Star :size="14" :stroke-width="1.8" aria-hidden="true" />{{ $t('主要目标') }}</span>
        <button v-else class="small-secondary-button" type="button" :disabled="disabled" @click="emit('primary', target.id)">{{ $t('设为主要目标') }}</button>
        <button class="icon-button" type="button" :disabled="disabled" :aria-label="$tf('删除目标 {role}', { role: target.role || $t('未命名') })" :title="$tf('删除目标 {role}', { role: target.role || $t('未命名') })" @click="emit('remove', target.id)">
          <Trash2 :size="15" :stroke-width="1.8" aria-hidden="true" />
        </button>
      </div>
    </div>
    <button class="small-secondary-button icon-label" type="button" :disabled="disabled || targets.length >= 20" @click="emit('add')">
      <Plus :size="14" :stroke-width="1.9" aria-hidden="true" />
      <span>{{ $t('再加一个方向') }}</span>
    </button>
    <small v-if="error" class="profile-field-error" role="alert">{{ $t(error) }}</small>
  </div>
</template>
