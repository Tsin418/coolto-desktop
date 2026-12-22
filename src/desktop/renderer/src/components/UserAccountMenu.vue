<script setup lang="ts">
import {
  Ellipsis,
  IdCard,
  Languages,
  Moon,
  Settings,
  Sun,
} from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import type { AppUpdateState } from "@desktop/types";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { appLocale, toggleLocale } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import { loadProfileName, profileName } from "../profile/profile-name";
import AppUpdateMenu from "./AppUpdateMenu.vue";

const props = defineProps<{
  dark: boolean;
  open: boolean;
  updateState: AppUpdateState;
}>();

const emit = defineEmits<{
  toggle: [];
  close: [];
  toggleTheme: [];
  openProfile: [trigger: HTMLElement];
  openSettings: [];
  checkUpdate: [];
  downloadUpdate: [];
  installUpdate: [];
}>();

const userMenuTrigger = ref<HTMLButtonElement>();
const identity = ref<HTMLButtonElement>();

// An accepted resume import fills in the name as well; the row still asked for it afterwards.
let stopListening: (() => void) | undefined;
onMounted(() => {
  void loadProfileName(desktopApi);
  stopListening = desktopApi.agent.onEvent((_conversationId, event) => {
    if (event.type === "approval.completed") void loadProfileName(desktopApi);
  });
});
onBeforeUnmount(() => stopListening?.());
watch(() => props.open, (open) => { if (open) void loadProfileName(desktopApi); });

/** The dialog gives focus back to the button it was opened from. */
function openProfile(trigger: HTMLElement | undefined): void {
  if (!trigger) return;
  emitClose();
  emit("openProfile", trigger);
}

function emitClose(): void {
  emit("close");
}

useEscapeLayer(() => props.open, () => {
  emitClose();
  userMenuTrigger.value?.focus();
});
</script>

<template>
  <div class="user-row">
    <button ref="identity" class="user-identity" type="button" :title="$t('个人信息')" @click="openProfile(identity)">
      <span class="user-avatar" aria-hidden="true">
        <template v-if="profileName">{{ [...profileName][0]!.toUpperCase() }}</template>
        <IdCard v-else :size="15" :stroke-width="1.8" />
      </span>
      <span class="user-copy">
        <span class="user-name">{{ profileName || $t('个人信息') }}</span>
        <span>{{ profileName ? $t('个人信息') : $t('填写姓名和联系方式') }}</span>
      </span>
    </button>
    <button
      class="user-menu-trigger"
      ref="userMenuTrigger"
      type="button"
      :aria-label="$t('账户菜单')"
      :title="$t('账户菜单')"
      :aria-expanded="open"
      @click.stop="$emit('toggle')"
    >
      <Ellipsis :size="17" :stroke-width="1.8" aria-hidden="true" />
      <span
        v-if="updateState.phase === 'downloaded'"
        class="user-menu-badge"
        aria-hidden="true"
      />
    </button>
    <div v-if="open" class="popover user-menu" @click.stop>
      <button class="menu-row icon-label" type="button" @click="$emit('toggleTheme')">
        <Sun v-if="dark" :size="16" :stroke-width="1.8" aria-hidden="true" />
        <Moon v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ dark ? $t('切换浅色模式') : $t('切换深色模式') }}</span>
      </button>
      <button class="menu-row icon-label" type="button" @click="toggleLocale(); emitClose()">
        <Languages :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ appLocale === "zh-CN" ? $t('切换到英文') : 'Switch to Chinese' }}</span>
      </button>
      <button class="menu-row icon-label" type="button" @click="openProfile(userMenuTrigger)">
        <IdCard :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('个人信息') }}</span>
      </button>
      <button class="menu-row icon-label" type="button" @click="emitClose(); $emit('openSettings')">
        <Settings :size="16" :stroke-width="1.8" aria-hidden="true" />
        <span>{{ $t('设置') }}</span>
      </button>
      <AppUpdateMenu
        :state="updateState"
        @check="$emit('checkUpdate')"
        @download="$emit('downloadUpdate')"
        @install="$emit('installUpdate')"
      />
    </div>
  </div>
</template>
