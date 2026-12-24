import { nextTick, ref, watch, type WatchSource } from "vue";

import type { ConversationDetail } from "@desktop/types";

/** Close enough to the end to count as reading along. */
const NEAR_END = 48;

/**
 * Keeps the end of the conversation in view while it grows, unless the user scrolled up to
 * read something. `grows` follows along; `needsUser` is brought into view in any case.
 */
export function useChatScroll(
  current: () => ConversationDetail | undefined,
  grows: WatchSource[],
  needsUser: WatchSource[],
) {
  const scroller = ref<HTMLElement>();
  let following = true;
  let lastTop = 0;

  function onScroll(event: Event): void {
    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget as HTMLElement;
    if (scrollHeight - scrollTop - clientHeight <= NEAR_END) following = true;
    else if (scrollTop < lastTop) following = false;
    lastTop = scrollTop;
  }

  function showEnd(behavior: ScrollBehavior): void {
    following = true;
    void nextTick(() => scroller.value?.scrollTo({ top: scroller.value.scrollHeight, behavior }));
  }

  watch(scroller, (element, previous) => {
    previous?.removeEventListener("scroll", onScroll);
    element?.addEventListener("scroll", onScroll, { passive: true });
    // Another page was open: the chat is there again as it was left, or at its new end.
    if (element) void nextTick(() => { element.scrollTop = following ? element.scrollHeight : lastTop; });
  });
  watch(() => current()?.id, () => showEnd("auto"));
  watch(() => current()?.messages.length, () => {
    if (following || current()?.messages.at(-1)?.role === "user") showEnd("smooth");
  });
  watch(grows, () => { if (following) showEnd("smooth"); });
  watch(needsUser, () => showEnd("smooth"));
  return scroller;
}
