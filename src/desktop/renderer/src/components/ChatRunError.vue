<script setup lang="ts">
import { retryHelps } from "../chat/chat-session-helpers";
import { translateLines } from "../i18n/locale";
import { openSettings } from "../settings/open-settings";
import { pointsAtAiSettings } from "../settings/ai-provider-messages";

defineProps<{
  message: string;
  /** The last message was not answered, so it can be sent again. */
  canRetry?: boolean;
}>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <div class="chat-run-error" role="alert">
    <p class="run-error" data-testid="chat-run-error">{{ translateLines(message) }}</p>
    <div v-if="(canRetry && retryHelps(message)) || pointsAtAiSettings(message)" class="chat-run-terminal-actions">
      <button v-if="pointsAtAiSettings(message)" class="secondary-button" type="button" @click="openSettings('ai')">
        {{ $t('打开 AI 设置') }}
      </button>
      <button v-if="canRetry && retryHelps(message)" class="secondary-button" type="button" @click="$emit('retry')">
        {{ $t('重试') }}
      </button>
    </div>
  </div>
</template>
