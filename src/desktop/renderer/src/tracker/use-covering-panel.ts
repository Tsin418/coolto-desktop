import { onBeforeUnmount, onMounted, shallowRef, watch } from "vue";

/**
 * For a panel that lies over a part of the page. The keyboard goes on inside it when it opens
 * for a subject. When it moves on to a control under the panel, the panel closes to show it.
 */
export function useCoveringPanel(subject: () => string, close: () => void) {
  const panel = shallowRef<HTMLElement>();
  const enter = (): void => panel.value?.focus({ preventScroll: true });

  function onFocus({ target }: FocusEvent): void {
    const control = target as HTMLElement;
    if (!panel.value || panel.value.contains(control)) return;
    const { left, top, width, height } = control.getBoundingClientRect();
    if (panel.value.contains(document.elementFromPoint(left + width / 2, top + height / 2))) close();
  }

  onMounted(() => {
    enter();
    window.addEventListener("focusin", onFocus);
  });
  onBeforeUnmount(() => window.removeEventListener("focusin", onFocus));
  watch(subject, enter);
  return panel;
}
