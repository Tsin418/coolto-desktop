import { onBeforeUnmount, onMounted, ref } from "vue";

import { useSidebarFocus } from "./use-sidebar-focus.js";

/** The sidebar gives way in a narrow window, and is back once there is room for it again. */
export function useSidebar() {
  const sidebarOpen = ref(true);
  const narrowScreen = window.matchMedia("(max-width: 820px)");
  let openWhenWide = true;

  function resize(): void {
    if (narrowScreen.matches) {
      openWhenWide = sidebarOpen.value;
      sidebarOpen.value = false;
    } else if (openWhenWide) sidebarOpen.value = true;
  }
  function showSidebar(): void { sidebarOpen.value = true; }
  function closeNarrowSidebar(): void { if (narrowScreen.matches) sidebarOpen.value = false; }

  useSidebarFocus(sidebarOpen, () => narrowScreen.matches);
  onMounted(() => {
    closeNarrowSidebar();
    narrowScreen.addEventListener("change", resize);
  });
  onBeforeUnmount(() => narrowScreen.removeEventListener("change", resize));

  return { closeNarrowSidebar, narrowScreen, showSidebar, sidebarOpen };
}
