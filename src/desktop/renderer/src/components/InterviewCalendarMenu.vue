<script setup lang="ts">
import { CalendarPlus } from "@lucide/vue";

import { useMenuPopover } from "../composables/use-menu-popover";

defineProps<{
  systemCalendar?: boolean;
  /** Off for an interview that was canceled or is over: a file of it helps nobody. */
  file?: boolean;
  busy?: boolean;
  working?: boolean;
}>();
const emit = defineEmits<{ sync: []; open: []; save: [] }>();

const { root, trigger, panel, open } = useMenuPopover();

function choose(action: "sync" | "open" | "save"): void {
  open.value = false;
  trigger.value?.focus();
  if (action === "sync") emit("sync");
  else if (action === "open") emit("open");
  else emit("save");
}
</script>

<template>
  <div ref="root" class="tracker-status-menu">
    <button ref="trigger" class="interview-calendar-trigger" type="button" :disabled="busy"
      :aria-label="$t('加入日历')" :title="$t('加入日历')" :aria-expanded="open" @click="open = !open">
      <CalendarPlus :size="14" :class="{ spin: working }" aria-hidden="true" />
    </button>
    <div v-if="open" ref="panel" class="tracker-status-popover popover">
      <button v-if="systemCalendar" type="button" @click="choose('sync')">{{ $t('同步到系统日历') }}</button>
      <button v-if="file" type="button" @click="choose('open')">{{ $t('用日历应用打开') }}</button>
      <button v-if="file" type="button" @click="choose('save')">{{ $t('保存日历文件（.ics）') }}</button>
    </div>
  </div>
</template>
