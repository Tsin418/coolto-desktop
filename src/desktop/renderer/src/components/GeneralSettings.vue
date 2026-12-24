<script setup lang="ts">
import type { DesktopApi } from "@desktop/types";
import { appLocale, setLocale } from "../i18n/locale";
import { useAppUpdates } from "../updates/use-app-updates";
import AppUpdateMenu from "./AppUpdateMenu.vue";
import WindowSettings from "./WindowSettings.vue";

defineProps<{ api: DesktopApi; dark: boolean; guided?: boolean }>();
defineEmits<{ toggleTheme: []; openTasks: [] }>();
/** Each language is called what its speakers call it. */
const languages = [{ locale: "zh-CN", name: "中文" }, { locale: "en-US", name: "English" }] as const;
const { updateState, checkUpdate, downloadUpdate, installUpdate } = useAppUpdates();
</script>

<template>
  <div class="settings-choice" role="group" :aria-label="$t('外观')">
    <span>{{ $t('外观') }}</span>
    <div class="tracker-view-switcher">
      <button
        v-for="choice in [{ dark: false, label: '浅色' }, { dark: true, label: '深色' }]"
        :key="choice.label"
        type="button"
        :data-testid="choice.dark ? 'theme-dark' : 'theme-light'"
        :class="{ active: dark === choice.dark }"
        :aria-pressed="dark === choice.dark"
        @click="dark !== choice.dark && $emit('toggleTheme')"
      >{{ $t(choice.label) }}</button>
    </div>
  </div>
  <div class="settings-choice" role="group" :aria-label="$t('语言')">
    <span>{{ $t('语言') }}</span>
    <div class="tracker-view-switcher">
      <button
        v-for="language in languages"
        :key="language.locale"
        type="button"
        :lang="language.locale"
        :class="{ active: appLocale === language.locale }"
        :aria-pressed="appLocale === language.locale"
        @click="setLocale(language.locale)"
      >{{ language.name }}</button>
    </div>
  </div>
  <WindowSettings :api="api" />
  <section class="settings-section settings-update">
    <h4>{{ updateState.currentVersion ? $tf('Coolto {version}', { version: updateState.currentVersion }) : 'Coolto' }}</h4>
    <div>
      <AppUpdateMenu :state="updateState" @check="checkUpdate" @download="downloadUpdate" @install="installUpdate" />
    </div>
  </section>
  <section class="settings-section settings-tasks">
    <h4>{{ $t('后台任务') }}</h4>
    <p class="settings-section-desc">
      {{ $t('你交给 Coolto 在后台继续做的事都在这里，包括已经结束的。运行中或等你确认时，侧栏底部也会出现一行提示。') }}
    </p>
    <button class="secondary-button settings-section-action" type="button" data-testid="settings-open-tasks"
      :disabled="guided" :title="guided ? $t('完成或跳过引导后就能打开') : undefined" @click="$emit('openTasks')">
      {{ $t('查看后台任务') }}
    </button>
  </section>
</template>
