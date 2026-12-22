import { onBeforeUnmount, onMounted, ref } from "vue";

import { desktopApi } from "../lib/desktop-api";

export type LeaveReason = "leave" | "quit";
export type LeaveChoice = "stay" | "discard" | "save";

/**
 * Asks what to do with an open form before its page or the app goes away. Saving takes the
 * usual way through the change review, so the answer is only known once that is confirmed.
 */
export function useUnsavedExperience(options: {
  dirty: () => boolean;
  /** Drops the form, so that nothing is left to ask about. */
  discard: () => void;
}) {
  const asking = ref<LeaveReason>();
  let waiting: Promise<boolean> | undefined;
  let resolveWaiting: ((mayLeave: boolean) => void) | undefined;

  /** Resolves to true once the form may be dropped: it had no changes, was saved or discarded. */
  function confirmLeave(reason: LeaveReason = "leave"): Promise<boolean> {
    if (!options.dirty()) return Promise.resolve(true);
    asking.value = reason;
    waiting ??= new Promise((resolve) => { resolveWaiting = resolve; });
    return waiting;
  }

  /** `submit` sends the form to the change review, or shows what is wrong with it. */
  async function answer(choice: LeaveChoice, submit: () => Promise<boolean>): Promise<void> {
    asking.value = undefined;
    if (choice !== "save") settle(choice === "discard");
    else if (!(await submit())) settle(false);
  }

  function settle(mayLeave: boolean): void {
    resolveWaiting?.(mayLeave);
    resolveWaiting = undefined;
    waiting = undefined;
  }

  // The page refuses to unload while the form has changes, which also cancels quitting.
  // The main process then reports back, because only it can tell quitting from a reload.
  function beforeUnload(event: BeforeUnloadEvent): void {
    if (!options.dirty()) return;
    event.preventDefault();
    event.returnValue = "";
  }

  async function askBeforeQuit(): Promise<void> {
    if (!options.dirty() || !(await confirmLeave("quit"))) return;
    options.discard();
    await desktopApi.window.quit();
  }

  let unsubscribe: (() => void) | undefined;
  onMounted(() => {
    window.addEventListener("beforeunload", beforeUnload);
    unsubscribe = desktopApi.window.onQuitBlocked(() => void askBeforeQuit());
  });
  onBeforeUnmount(() => {
    window.removeEventListener("beforeunload", beforeUnload);
    unsubscribe?.();
    asking.value = undefined;
    settle(false);
  });

  return { answer, asking, confirmLeave, settle };
}
