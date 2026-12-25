/** Which links are being opened in the background, and the way to stop reading them. */
import { onScopeDispose, ref } from "vue";

import { desktopApi } from "../lib/desktop-api";

export const OPENING_IN_BACKGROUND = "这个页面要在浏览器里才显示，正在后台打开…";

export function useJobPageOpening() {
  const opening = ref<ReadonlySet<string>>(new Set());
  const stopListening = desktopApi.jobAssets?.onJobPageOpening?.((url) => { opening.value = new Set(opening.value).add(url); });
  const done = (url: string): void => {
    if (!opening.value.has(url)) return;
    const next = new Set(opening.value);
    next.delete(url);
    opening.value = next;
  };
  const stop = (): void => { void desktopApi.jobAssets?.stopReadingJobPages?.(); };
  onScopeDispose(() => stopListening?.());
  return { opening, done, stop };
}
