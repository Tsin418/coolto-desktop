<script setup lang="ts">
import type { Component } from "vue";

withDefaults(defineProps<{
  icon: Component;
  label: string;
  /** Left out: the button has no on and off state. */
  active?: boolean | undefined;
  disabled?: boolean;
  size?: number;
}>(), { active: undefined });

defineEmits<{
  click: [event: MouseEvent];
}>();
</script>

<template>
  <button
    class="icon-button"
    :class="{ active }"
    type="button"
    :aria-label="label"
    :title="label"
    :aria-pressed="active"
    :disabled="disabled"
    @click="$emit('click', $event)"
  >
    <component
      :is="icon"
      :size="size ?? 17"
      :stroke-width="1.8"
      aria-hidden="true"
    />
  </button>
</template>
