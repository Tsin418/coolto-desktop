<script setup lang="ts">
import { Globe, Handshake, Mail, MapPin, MessageCircle } from "@lucide/vue";

import type { ApplyWay } from "@desktop/types";
import { WAY_LABELS, WAY_ORDER } from "./apply-ways";

defineProps<{ modelValue: ApplyWay }>();
defineEmits<{ "update:modelValue": [way: ApplyWay] }>();

const ICONS = { web: Globe, chat: MessageCircle, email: Mail, referral: Handshake, offline: MapPin };
</script>

<template>
  <fieldset class="apply-section apply-ways">
    <legend>{{ $t('怎么投') }}</legend>
    <label v-for="way in WAY_ORDER" :key="way" :class="{ chosen: way === modelValue }">
      <input type="radio" name="apply-way" :value="way" :checked="way === modelValue" @change="$emit('update:modelValue', way)">
      <component :is="ICONS[way]" :size="15" aria-hidden="true" />{{ $t(WAY_LABELS[way]) }}
    </label>
  </fieldset>
</template>
