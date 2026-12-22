<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { onMounted, ref } from "vue";

import type { DesktopApi, UnfinishedChangeKind } from "@desktop/types";
import { openSettings } from "../settings/open-settings";

const props = defineProps<{ api: DesktopApi }>();
const kind = ref<UnfinishedChangeKind | null>(null);

onMounted(async () => {
  kind.value = await props.api.data.recovery.unfinished().catch(() => null);
});

function dismiss(): void {
  kind.value = null;
  void props.api.data.recovery.dismissUnfinished().catch(() => undefined);
}
</script>

<template>
  <section v-if="kind" class="profile-sync-banner failed unreadable-records-notice" role="status">
    <AlertTriangle class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <strong class="profile-sync-banner-title">{{ kind === 'clear'
      ? $t('Coolto 在清除本机数据时关闭了，没有清除完') : $t('Coolto 在恢复数据时关闭了，没有恢复完') }}</strong>
    <span class="profile-sync-banner-detail">{{ kind === 'clear'
      ? $t('有些内容可能还在这台电脑上，请再清除一次。')
      : $t('有些内容可能还没有回来，请用同一个导出文件再恢复一次。已经恢复的内容不会重复。') }}</span>
    <button class="profile-sync-banner-link" type="button" @click="openSettings('privacy')">{{ $t('打开隐私与数据') }}</button>
    <button class="profile-sync-banner-link" type="button" @click="dismiss">{{ $t('知道了') }}</button>
  </section>
</template>
