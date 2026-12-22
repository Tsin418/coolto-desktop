<script setup lang="ts">
import { AlertTriangle, CheckCircle, XCircle } from "@lucide/vue";
import { computed } from "vue";

const props = defineProps<{
  status: "pending" | "conflict" | "failed";
  busy?: boolean;
}>();
const emit = defineEmits<{ acceptServer: [] }>();

const icon = computed(() => {
  if (props.status === "pending") return CheckCircle;
  if (props.status === "conflict") return AlertTriangle;
  return XCircle;
});

const title = computed(() => {
  if (props.status === "pending") return "已保存";
  if (props.status === "conflict") return "版本冲突";
  return "保存未完成";
});

const detail = computed(() => {
  if (props.status === "pending") return "个人信息保存在这台电脑上";
  if (props.status === "conflict") return "个人信息有两个不同的版本，可重新保存或";
  return "上次修改未能保存，可重新保存或";
});

const showAccept = computed(() => props.status === "conflict" || props.status === "failed");
</script>

<template>
  <section class="profile-sync-banner" :class="status" role="status" aria-live="polite">
    <component :is="icon" class="profile-sync-banner-icon" :size="14" :stroke-width="1.8" aria-hidden="true" />
    <strong class="profile-sync-banner-title">{{ $t(title) }}</strong>
    <span class="profile-sync-banner-sep" aria-hidden="true">·</span>
    <span class="profile-sync-banner-detail">{{ $t(detail) }}</span>
    <button
      v-if="showAccept"
      class="profile-sync-banner-link"
      type="button"
      :disabled="busy"
      @click="emit('acceptServer')"
    >
      {{ $t('采用另一版本') }}
    </button>
  </section>
</template>
