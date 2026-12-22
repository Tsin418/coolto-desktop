import { nextTick, watch, type Ref } from "vue";

/**
 * In a narrow window the open panel takes the place of the chat, and the card it was opened
 * from disappears. The focus moves to the button that closes the panel, and back to the card.
 */
export function useSidePanelFocus(open: Ref<boolean>, replacesChat: () => boolean): void {
  let opener: HTMLElement | undefined;
  const toggle = () => document.querySelector<HTMLElement>(".preview-toggle");
  watch(open, async (isOpen) => {
    const active = document.activeElement as HTMLElement | null;
    if (isOpen) {
      if (!replacesChat() || !active?.closest(".chat-pane")) return;
      opener = active;
      await nextTick();
      toggle()?.focus();
      return;
    }
    const card = opener;
    opener = undefined;
    await nextTick();
    // Only when the user has not gone on to something else.
    const now = document.activeElement;
    if (card?.isConnected && (now === toggle() || now === document.body)) card.focus({ preventScroll: true });
  });
}
