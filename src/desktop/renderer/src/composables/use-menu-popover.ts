import { nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";

import { useEscapeLayer } from "./use-escape-layer";

/** A small menu under its button: Escape or a click elsewhere closes it, and it opens in view. */
export function useMenuPopover() {
  const root = shallowRef<HTMLElement>();
  const trigger = shallowRef<HTMLButtonElement>();
  const panel = shallowRef<HTMLElement>();
  const open = ref(false);

  function closeOutside(event: MouseEvent): void {
    if (!root.value?.contains(event.target as Node)) open.value = false;
  }
  useEscapeLayer(() => open.value, () => {
    open.value = false;
    trigger.value?.focus();
  });
  // Inside a scrolling list the menu of the last entry lies below the visible part.
  watch(open, async (shown) => {
    if (!shown) return;
    await nextTick();
    panel.value?.scrollIntoView({ block: "nearest" });
  });
  // Capturing: cards and panels stop their own clicks.
  onMounted(() => window.addEventListener("click", closeOutside, true));
  onBeforeUnmount(() => window.removeEventListener("click", closeOutside, true));

  return { root, trigger, panel, open };
}
