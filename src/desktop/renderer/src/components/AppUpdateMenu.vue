<script setup lang="ts">
import { Download, ExternalLink, RefreshCw } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import type { AppUpdateState } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api";
import { translate, translateFormat } from "../i18n/locale";
import { RELEASES_URL } from "../updates/release-page";
import { nextUpdateStep, updateNote } from "../updates/update-presentation";

const props = defineProps<{ state: AppUpdateState }>();
const emit = defineEmits<{ check: []; download: []; install: [] }>();

const step = computed(() => nextUpdateStep(props.state));
const label = computed(() => translateFormat(step.value.label, step.value.values));

// The answer "no newer version" belongs to the check just made, not to a later visit.
const upToDate = ref(false);
watch(() => props.state.phase, (phase, before) => {
  upToDate.value = before === "checking" && phase === "idle";
});
const note = computed(() => {
  if (upToDate.value) return translate("已是最新版本");
  const text = updateNote(props.state);
  return text ? translateFormat(text.label, text.values) : "";
});

function proceed(): void {
  if (step.value.action === "check") emit("check");
  if (step.value.action === "download") emit("download");
  if (step.value.action === "install") emit("install");
}
</script>

<template>
  <button
    class="menu-row icon-label update-menu-row"
    type="button"
    :aria-disabled="!step.action"
    :title="label"
    @click="proceed"
  >
    <Download v-if="step.action === 'download'" :size="16" :stroke-width="1.8" aria-hidden="true" />
    <RefreshCw
      v-else
      :size="16"
      :stroke-width="1.8"
      :class="{ spin: !step.action }"
      aria-hidden="true"
    />
    <span>{{ label }}</span>
  </button>
  <p class="update-menu-note" role="status">{{ note }}</p>
  <button
    v-if="note"
    class="menu-row icon-label"
    type="button"
    @click="desktopApi.shell.openExternal(RELEASES_URL)"
  >
    <ExternalLink :size="16" :stroke-width="1.8" aria-hidden="true" />
    <span>{{ $t('打开发布页') }}</span>
  </button>
</template>
