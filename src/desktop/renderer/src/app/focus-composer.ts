import { nextTick } from "vue";

/** Puts the cursor into the message field, once the chat is on screen. */
export async function focusComposer(): Promise<void> {
  await nextTick();
  document.querySelector<HTMLElement>("[data-testid='chat-composer-input']")?.focus();
}
