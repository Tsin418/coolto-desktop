import { ref, watch, type Ref } from "vue";

import type { AppView } from "./use-pages";

/**
 * One chat is on screen, and its answer belongs to it: while it is being written no other chat
 * opens. Every other page stays open, so a button there has to say why nothing happened.
 */
export function useChatGate(running: Ref<boolean>, runError: Ref<string | undefined>, activeView: Ref<AppView>) {
  /** The notice about it is on screen. */
  const chatBusy = ref(false);
  /** What went wrong with a button of another page than the chat, which has its own place for it. */
  const pageError = ref<string>();

  /** True when another chat may open now. Otherwise the user is told what to wait for. */
  function chatFree(): boolean {
    if (running.value) chatBusy.value = true;
    return !running.value;
  }

  function reportError(message: string): void {
    if (activeView.value === "chat") runError.value = message;
    else pageError.value = message;
  }

  watch(running, (now) => { if (!now) chatBusy.value = false; });
  watch(activeView, () => { chatBusy.value = false; pageError.value = undefined; });
  return { chatBusy, chatFree, pageError, reportError };
}
