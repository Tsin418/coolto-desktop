import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";

import { desktopApi } from "../lib/desktop-api";
import { leavingAsks } from "./leave-dialogs";
import { openForms as forms, type FormNode } from "./open-forms";
import { runningWork, stopRunningWork } from "./running-work";

/** What the question on screen is about. */
export interface OpenFormsQuestion {
  /** Another page is about to open, or the app is about to quit. */
  before: "leave" | "quit";
  forms: string[];
  /** Work that would stop halfway, with how far it has come. */
  work?: string | undefined;
}

/** Holds a quit, or another page, back while a dialog with typed text is open, and asks what to do with it. */
export function useOpenForms() {
  /** The question is on screen while this is set. */
  const asking = ref<OpenFormsQuestion>();
  let answerLeave: ((mayLeave: boolean) => void) | undefined;
  let unsubscribe: (() => void) | undefined;

  function typed(event: Event): void {
    if (event.target instanceof Element) forms.note(event.target as unknown as FormNode);
  }

  function beforeUnload(event: BeforeUnloadEvent): void {
    if (forms.titles().length === 0 && !runningWork()) return;
    event.preventDefault();
    event.returnValue = "";
  }

  function settle(mayLeave: boolean): void {
    asking.value = undefined;
    answerLeave?.(mayLeave);
    answerLeave = undefined;
  }

  const stay = (): void => settle(false);

  /** The user goes on without the text. */
  async function goOn(): Promise<void> {
    if (asking.value?.before === "leave") {
      forms.leavePage();
      settle(true);
      return;
    }
    settle(false);
    forms.forget();
    await stopRunningWork();
    await desktopApi.window.quit();
  }

  /** False when the user stays with the dialog they have typed into. */
  async function mayLeave(): Promise<boolean> {
    // A form that was given up a moment ago is still on the page until it is drawn again.
    await nextTick();
    const titles = forms.onPage();
    if (!titles.length) return true;
    settle(false);
    asking.value = { before: "leave", forms: titles };
    return new Promise((resolve) => { answerLeave = resolve; });
  }

  onMounted(() => {
    document.addEventListener("input", typed, { capture: true });
    window.addEventListener("beforeunload", beforeUnload);
    leavingAsks(mayLeave);
    unsubscribe = desktopApi.window.onQuitBlocked(() => {
      const titles = forms.titles();
      const work = runningWork();
      if (!titles.length && !work) return;
      settle(false);
      asking.value = { before: "quit", forms: titles, work };
    });
  });
  onBeforeUnmount(() => {
    document.removeEventListener("input", typed, { capture: true });
    window.removeEventListener("beforeunload", beforeUnload);
    leavingAsks(undefined);
    settle(false);
    unsubscribe?.();
  });

  return { asking, goOn, stay };
}
