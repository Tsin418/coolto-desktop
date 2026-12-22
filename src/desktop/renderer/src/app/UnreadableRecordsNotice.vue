<script setup lang="ts">
import { AlertTriangle } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";

import type { DesktopApi, UnreadableRecords } from "@desktop/types";
import { openSettings } from "../settings/open-settings";
import { unreadableRecordsText } from "./unreadable-records-text";

const props = defineProps<{ api: DesktopApi }>();
const records = ref<UnreadableRecords>({});
const text = computed(() => unreadableRecordsText(records.value));

onMounted(async () => {
  records.value = await props.api.data.recovery.unreadable().catch(() => ({}));
});
</script>

<template>
  <section v-if="text" class="profile-sync-banner failed unreadable-records-notice" role="status">
    <AlertTriangle class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <strong class="profile-sync-banner-title">{{ $t('有保存的内容读不出来，列表里没有显示它们') }}</strong>
    <span class="profile-sync-banner-detail">{{ text }}</span>
    <span class="profile-sync-banner-detail">{{ $t('文件没有被删除。有以前的导出文件时，可以用它找回；没有时，请先导出其余内容作为备份。') }}</span>
    <button class="profile-sync-banner-link" type="button" @click="openSettings('privacy')">{{ $t('打开隐私与数据') }}</button>
    <button class="profile-sync-banner-link" type="button" @click="records = {}">{{ $t('知道了') }}</button>
  </section>
</template>
