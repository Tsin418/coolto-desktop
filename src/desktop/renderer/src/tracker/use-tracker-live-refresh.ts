import { onBeforeUnmount, onMounted } from "vue";

import { desktopApi } from "../lib/desktop-api";

const QUIET_MS = 300;

/**
 * Reloads once after a burst of local writes: a delivered reminder, a task, mail or the chat
 * may change what the open tracker shows.
 */
export function useTrackerLiveRefresh(reload: () => Promise<unknown>): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe = (): void => undefined;

  onMounted(() => {
    unsubscribe = desktopApi.auth.onSyncCompleted(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void reload(), QUIET_MS);
    });
  });
  onBeforeUnmount(() => { unsubscribe(); clearTimeout(timer); });
}
