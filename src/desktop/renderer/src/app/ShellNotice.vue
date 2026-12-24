<script setup lang="ts">
import { AlertTriangle, MessageSquareText } from "@lucide/vue";

import type { AppShell } from "./use-app-shell";

const props = defineProps<{ shell: AppShell }>();
const { chatBusy, pageError, showChat } = props.shell;
</script>

<template>
  <section v-if="chatBusy" class="profile-sync-banner shell-notice" role="status" data-testid="chat-busy-notice">
    <MessageSquareText class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="profile-sync-banner-title">{{ $t('上一个回答还没写完，等它完成或停止后再开始新的') }}</span>
    <button class="profile-sync-banner-link" type="button" @click="shell.closeApply(); showChat()">{{ $t('回到对话') }}</button>
    <button class="profile-sync-banner-link" type="button" @click="chatBusy = false">{{ $t('知道了') }}</button>
  </section>
  <section v-if="pageError" class="profile-sync-banner failed shell-notice" role="alert">
    <AlertTriangle class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span class="profile-sync-banner-title">{{ pageError }}</span>
    <button class="profile-sync-banner-link" type="button" @click="pageError = undefined">{{ $t('知道了') }}</button>
  </section>
</template>
