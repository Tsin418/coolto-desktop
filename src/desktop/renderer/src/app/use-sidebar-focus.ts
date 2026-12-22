import { nextTick, onBeforeUnmount, onMounted, watch, type Ref } from "vue";

import { useEscapeLayer } from "../composables/use-escape-layer";

/**
 * In a narrow window the sidebar lies over the page. The focus goes into it when it opens and
 * back to the page when it closes. Moving on to the page closes it, as the page is covered.
 */
export function useSidebarFocus(open: Ref<boolean>, narrow: () => boolean): void {
  const covers = () => open.value && narrow();
  const close = () => { if (covers()) open.value = false; };
  const leave = (event: FocusEvent) => {
    if ((event.target as Element).closest("main")) close();
  };
  useEscapeLayer(covers, close);
  watch(open, async (isOpen) => {
    if (!narrow()) return;
    const inside = document.activeElement?.closest(".sidebar, .sidebar-scrim");
    await nextTick();
    if (isOpen) return document.querySelector<HTMLElement>(".sidebar button")?.focus();
    const page = document.querySelector<HTMLElement>("main");
    if (!inside || !page) return;
    page.tabIndex = -1;
    // A page that is still loading has no button yet.
    (page.querySelector<HTMLElement>("button:not(:disabled)") ?? page).focus({ preventScroll: true });
  });
  onMounted(() => document.addEventListener("focusin", leave));
  onBeforeUnmount(() => document.removeEventListener("focusin", leave));
}
