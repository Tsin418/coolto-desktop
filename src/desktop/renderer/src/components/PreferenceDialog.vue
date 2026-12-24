<script setup lang="ts">
import type { DesktopApi } from "@desktop/types";
import ProfileDialog from "./ProfileDialog.vue";

/** What used to be preferences is the part "简历写法" of the personal information. */
defineProps<{ api: DesktopApi }>();
defineEmits<{ close: [] }>();
</script>

<template>
  <ProfileDialog :api="api" :request="{ section: 'writing' }" @close="$emit('close')" />
</template>
