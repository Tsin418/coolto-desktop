<script setup lang="ts">
import { nextTick, ref } from "vue";

import ProfileDialog from "../components/ProfileDialog.vue";
import SettingsDialog from "../components/SettingsDialog.vue";
import { createPhase2QaApi } from "./mock-api";

const api = createPhase2QaApi();
const settingsOpen = ref(true);
const profileOpen = ref(false);
const writingOpen = ref(false);

function closeProfile(): void {
  profileOpen.value = false;
  void nextTick(() => {
    if (settingsOpen.value) {
      document.querySelector<HTMLElement>("[data-settings-initial-focus]")?.focus();
    }
  });
}

function closeWriting(): void {
  writingOpen.value = false;
  void nextTick(() => {
    if (settingsOpen.value) {
      document.querySelector<HTMLElement>("[data-settings-initial-focus]")?.focus();
    }
  });
}
</script>

<template>
  <SettingsDialog
    v-if="settingsOpen"
    :api="api"
    :dark="false"
    @close="settingsOpen = false"
  />
  <button type="button" @click="profileOpen = true">编辑个人信息</button>
  <button type="button" @click="writingOpen = true">简历写法</button>
  <ProfileDialog v-if="profileOpen" :api="api" @close="closeProfile" />
  <ProfileDialog v-if="writingOpen" :api="api" :request="{ section: 'writing' }" @close="closeWriting" />
</template>
