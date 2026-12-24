<script setup lang="ts">
import { AlertTriangle, MessageSquareText } from "@lucide/vue";

import { computed } from "vue";

import { translateSentences } from "../i18n/host-sentences";
import type { AppShell } from "./use-app-shell";

const props = defineProps<{ shell: AppShell }>();
/** Back to the chat; the page that is open may have something to save. */
defineEmits<{ back: [] }>();
const { activeView, applyingJobId, chatBusy, pageError } = props.shell;
const inChat = computed(() => activeView.value === "chat" && !applyingJobId.value);
</script>

<template>
  <section v-if="chatBusy" class="profile-sync-banner shell-notice" :class="{ 'in-chat': inChat }" role="status" data-testid="chat-busy-notice">
    <MessageSquareText class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="profile-sync-banner-title">{{ $t('上一个回答还没写完，等它完成或停止后再换对话') }}</span>
    <button v-if="!inChat" class="profile-sync-banner-link" type="button" @click="chatBusy = false; $emit('back')">{{ $t('回到对话') }}</button>
    <button class="profile-sync-banner-link" type="button" @click="chatBusy = false">{{ $t('知道了') }}</button>
  </section>
  <section v-if="pageError" class="profile-sync-banner failed shell-notice" role="alert">
    <AlertTriangle class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="profile-sync-banner-title">{{ translateSentences(pageError) }}</span>
    <button class="profile-sync-banner-link" type="button" @click="pageError = undefined">{{ $t('知道了') }}</button>
  </section>
</template>
