<script setup lang="ts">
import { Ellipsis } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";

import { useEscapeLayer } from "../composables/use-escape-layer";

defineProps<{ label: string }>();

/** Space the longest entry needs next to the trigger. */
const MENU_ROOM = 200;
const root = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();
const open = ref(false);
const alignEnd = ref(false);

function toggle(): void {
  const left = trigger.value?.getBoundingClientRect().left ?? 0;
  alignEnd.value = left + MENU_ROOM > window.innerWidth;
  open.value = !open.value;
}
function close(): void { open.value = false; }
function closeOutside(event: MouseEvent): void {
  if (!root.value?.contains(event.target as Node)) close();
}

useEscapeLayer(() => open.value, () => { close(); trigger.value?.focus(); });
onMounted(() => window.addEventListener("click", closeOutside));
onBeforeUnmount(() => window.removeEventListener("click", closeOutside));
</script>

<template>
  <div ref="root" class="repository-more-actions">
    <button
      ref="trigger"
      class="repository-more-trigger"
      type="button"
      :aria-label="label"
      :title="label"
      :aria-expanded="open"
      @click="toggle"
    >
      <Ellipsis :size="17" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <!-- Focus goes back first, so a dialog opened from here returns to a control that still exists. -->
    <div v-if="open" class="repository-action-menu" :class="{ 'align-end': alignEnd }" @click.capture="trigger?.focus()" @click="close">
      <slot />
    </div>
  </div>
</template>
