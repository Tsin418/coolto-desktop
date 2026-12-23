<script setup lang="ts">
import { ChevronDown } from "@lucide/vue";
import { computed } from "vue";

import type { ApplicationStatus } from "@desktop/types";
import { useMenuPopover } from "../composables/use-menu-popover";
import { allowedApplicationTransitions } from "../../../../tracker/application-status";
import { transitionLabel } from "../tracker/application-labels";

const props = defineProps<{
  status: ApplicationStatus;
  compact?: boolean;
  /** Whose status it is, where the button stands on one of many cards. */
  company?: string;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  select: [status: ApplicationStatus];
  /** The status was set by mistake or steps were skipped. */
  correct: [];
}>();

const { root, trigger, panel, open } = useMenuPopover();
const transitions = computed(() => allowedApplicationTransitions(props.status));

function select(status: ApplicationStatus): void {
  open.value = false;
  emit("select", status);
}
function correct(): void {
  open.value = false;
  emit("correct");
}
</script>

<template>
  <div ref="root" class="tracker-status-menu" @click.stop>
    <button
      v-if="!transitions.length"
      class="tracker-status-trigger"
      :class="{ compact }"
      type="button"
      :disabled="disabled"
      @click="correct"
    >{{ $t('更正状态') }}</button>
    <button
      v-else
      ref="trigger"
      class="tracker-status-trigger"
      :class="{ compact }"
      type="button"
      :disabled="disabled"
      :aria-expanded="open"
      :aria-label="company ? $tf('推进“{company}”的状态', { company }) : undefined"
      @click="open = !open"
    >
      <span>{{ $t('推进状态') }}</span>
      <ChevronDown :size="13" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <div v-if="open" ref="panel" class="tracker-status-popover popover">
      <button
        v-for="target in transitions"
        :key="target"
        type="button"
        @click="select(target)"
      >
        {{ transitionLabel(status, target) }}
      </button>
      <button class="tracker-status-correct" type="button" @click="correct">{{ $t('更正状态…') }}</button>
    </div>
  </div>
</template>
