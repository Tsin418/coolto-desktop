import { onBeforeUnmount, onMounted, ref } from "vue";

import { desktopApi } from "../lib/desktop-api";
import { OpenForms, type FormNode } from "./open-forms";

/** Holds a quit back while a dialog with typed text is open, and asks what to do with it. */
export function useOpenForms() {
  const forms = new OpenForms();
  /** The headings to ask about; the question is on screen while this is set. */
  const asking = ref<string[]>();
  let unsubscribe: (() => void) | undefined;

  function typed(event: Event): void {
    if (event.target instanceof Element) forms.note(event.target as unknown as FormNode);
  }

  function beforeUnload(event: BeforeUnloadEvent): void {
    if (forms.titles().length === 0) return;
    event.preventDefault();
    event.returnValue = "";
  }

  function stay(): void {
    asking.value = undefined;
  }

  async function quit(): Promise<void> {
    asking.value = undefined;
    forms.forget();
    await desktopApi.window.quit();
  }

  onMounted(() => {
    document.addEventListener("input", typed, { capture: true });
    window.addEventListener("beforeunload", beforeUnload);
    unsubscribe = desktopApi.window.onQuitBlocked(() => {
      const titles = forms.titles();
      if (titles.length > 0) asking.value = titles;
    });
  });
  onBeforeUnmount(() => {
    document.removeEventListener("input", typed, { capture: true });
    window.removeEventListener("beforeunload", beforeUnload);
    unsubscribe?.();
  });

  return { asking, quit, stay };
}
