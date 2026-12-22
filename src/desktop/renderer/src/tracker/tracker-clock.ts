import { onMounted, onUnmounted, shallowRef } from "vue";

const REFRESH_MS = 60_000;

/** The current time for "next" labels, so an open board does not keep showing past items. */
export const trackerNow = shallowRef(Date.now());

export function useTrackerClock(): void {
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    trackerNow.value = Date.now();
    timer = setInterval(() => { trackerNow.value = Date.now(); }, REFRESH_MS);
    // Under Node (tests) an interval would keep the process alive; browsers have no unref.
    (timer as unknown as { unref?(): void }).unref?.();
  });
  onUnmounted(() => clearInterval(timer));
}
