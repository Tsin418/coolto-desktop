<script setup lang="ts">
/** Why a model could not write here, with the same ways on as in the chat. */
import ChatRunError from "../components/ChatRunError.vue";
import { modelErrorReason } from "../chat/model-error-kind";
import { pointsAtAiSettings } from "../settings/ai-provider-messages";

defineProps<{ message: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <ChatRunError v-if="modelErrorReason(message) || pointsAtAiSettings(message)" :message="message" can-retry no-chat
    @retry="$emit('retry')" />
  <p v-else class="form-error" role="alert">{{ $t(message) }}</p>
</template>
