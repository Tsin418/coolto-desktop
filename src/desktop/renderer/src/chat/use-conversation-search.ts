import { computed, onBeforeUnmount, shallowRef, watch } from "vue";

import type { ConversationSearchHit, ConversationSummary } from "@desktop/types";
import { desktopApi } from "../lib/desktop-api.js";

/** Long enough to skip the letters of a word that is still being typed. */
const TYPING_PAUSE_MS = 160;

export interface ListedConversation {
  conversation: ConversationSummary;
  snippet?: string | undefined;
}

/** Narrows the conversation list to those whose title or messages hold the words searched for. */
export function useConversationSearch(conversations: () => ConversationSummary[]) {
  const query = shallowRef("");
  const hits = shallowRef<ConversationSearchHit[]>();
  const failed = shallowRef(false);
  let request = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function search(): Promise<void> {
    const mine = ++request;
    try {
      const found = await desktopApi.conversations.search(query.value);
      if (mine !== request) return;
      hits.value = found;
      failed.value = false;
    } catch {
      if (mine !== request) return;
      hits.value = [];
      failed.value = true;
    }
  }

  watch(query, (value) => {
    clearTimeout(timer);
    // An answer still under way belongs to the text before this one.
    request += 1;
    if (value.trim()) { timer = setTimeout(() => void search(), TYPING_PAUSE_MS); return; }
    hits.value = undefined;
    failed.value = false;
  }, { flush: "sync" });
  // A new title or answer may match now, or no longer.
  watch(conversations, () => { if (hits.value) void search(); });
  onBeforeUnmount(() => { clearTimeout(timer); request += 1; });

  const listed = computed<ListedConversation[]>(() => {
    const all = conversations();
    if (!hits.value) return all.map((conversation) => ({ conversation }));
    return hits.value.flatMap(({ id, snippet }) => {
      const conversation = all.find((item) => item.id === id);
      return conversation ? [{ conversation, snippet }] : [];
    });
  });
  return { query, listed, failed, answered: computed(() => hits.value !== undefined) };
}
