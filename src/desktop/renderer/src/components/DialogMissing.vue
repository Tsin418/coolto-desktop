<script setup lang="ts">
import { computed } from "vue";

import { translate, translateFormat } from "../i18n/locale";

/** Beside a save button: why it cannot be pressed, or what is worth adding first. */
const props = defineProps<{ missing: string[]; note?: string | undefined }>();
const text = computed(() => props.missing.length
  ? translateFormat("还缺：{fields}", { fields: props.missing.map((name) => translate(name)).join(translate("、")) })
  : props.note ? translate(props.note) : "");
</script>

<template>
  <span class="dialog-missing" role="status">{{ text }}</span>
</template>

<style scoped>
.dialog-missing { margin-right: auto; align-self: center; color: var(--muted); font-size: 12px; }
</style>
