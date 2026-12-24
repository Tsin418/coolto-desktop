<script setup lang="ts">
import { shallowRef } from "vue";

import type { CancelReason } from "../tracker/cancel-reasons";
import type { InterviewOutcome } from "./use-today-actions";

/** The answers to "how did it go", for one interview. `early`: before its time, when nobody can have stayed away. */
defineProps<{ busy: boolean; early?: boolean }>();
defineEmits<{ finish: [outcome: InterviewOutcome]; missed: [reason: CancelReason] }>();

const missing = shallowRef(false);
</script>

<template>
  <button type="button" class="small-secondary-button" :disabled="busy"
    @click="$emit('finish', 'advanced')">{{ $t('通过') }}</button>
  <button type="button" class="small-secondary-button" :disabled="busy"
    @click="$emit('finish', 'rejected')">{{ $t('没通过') }}</button>
  <button type="button" class="small-secondary-button" :disabled="busy"
    @click="$emit('finish', 'waiting')">{{ $t('还在等') }}</button>
  <button v-if="!early" type="button" class="today-text-button" :aria-expanded="missing" @click="missing = !missing">{{ $t('没面成') }}</button>
  <template v-if="missing">
    <button type="button" class="small-secondary-button" :disabled="busy"
      @click="$emit('missed', 'employer_absent')">{{ $t('对方没来') }}</button>
    <button type="button" class="small-secondary-button" :disabled="busy"
      @click="$emit('missed', 'self_absent')">{{ $t('我没去') }}</button>
  </template>
</template>
