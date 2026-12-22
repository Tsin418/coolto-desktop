import { computed, onBeforeUnmount, watch } from "vue";

import type { MaterialView } from "@desktop/types/material";

const INTERVAL_MS = 1_500;

/** Recognition runs in the background; the page follows it until nothing is waiting any more. */
export function useMaterialProgress(
  materials: () => readonly MaterialView[],
  recognizing: () => readonly string[],
  refresh: () => Promise<void>,
): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waiting = computed(() => recognizing().length > 0
    || materials().some((item) => item.status === "queued" || item.status === "processing"));

  function next(): void {
    clearTimeout(timer);
    timer = setTimeout(() => {
      void refresh().finally(() => { if (waiting.value && timer) next(); });
    }, INTERVAL_MS);
  }
  function stop(): void {
    clearTimeout(timer);
    timer = undefined;
  }
  watch(waiting, (value) => { if (value) next(); else stop(); }, { immediate: true });
  onBeforeUnmount(stop);
}
